import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { zipSync } from 'fflate'
import { jwks, peerReceipt, sha256, signer } from './signing.mjs'
import { verifyPack } from '../tools/verify-assurance.mjs'

const studio = fileURLToPath(new URL('..', import.meta.url))
const verifier = fileURLToPath(
  new URL('../tools/verify-assurance.mjs', import.meta.url),
)
export const sampleControls = fileURLToPath(
  new URL('./assurance-controls.sample.json', import.meta.url),
)
const HEX = /^[a-f0-9]{64}$/
export const ITEMS = [
  'release.digest',
  'release.patch',
  'tests.results',
  'safety.results',
  'policy.changelog',
  'rollback.proof',
  'peer.receipts',
  'pilot.charters',
  'keys.public',
]

// Schema oaw.controls/v1: { schema, owner, framework, controls: [{ id, title,
// evidence: [item id from ITEMS] }] }. Ids are unique; unknown items reject.
export function controlList(bytes) {
  const list = JSON.parse(bytes)
  const ids = new Set()
  if (list?.schema !== 'oaw.controls/v1' || !Array.isArray(list.controls))
    throw Error('Expected an oaw.controls/v1 control list')
  for (const c of list.controls) {
    if (
      typeof c?.id !== 'string' ||
      !/^[\w.:-]{1,64}$/.test(c.id) ||
      ids.has(c.id) ||
      typeof c.title !== 'string' ||
      !Array.isArray(c.evidence) ||
      !c.evidence.length ||
      !c.evidence.every((e) => ITEMS.includes(e))
    )
      throw Error('Invalid control ' + c?.id)
    ids.add(c.id)
  }
  return list
}

async function receipts(state, peers, origins) {
  const { directory } = await import('../challenge/directory.mjs')
  const networks = Object.keys(origins).filter(
    (n) =>
      n === 'governance_verifier' || n === state.title.toLowerCase() + '_peer',
  )
  const chain = [],
    evidence = {}
  let previousHash = null
  for (const network of networks) {
    let receipt, bytes, key
    if (peers) {
      const origin = peers[network]
      const get = async (path) => {
        const r = await fetch(origin + path, {
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        })
        if (!r.ok) throw Error(network + ' answered ' + r.status)
        return Buffer.from(await r.arrayBuffer())
      }
      bytes = await get('/evidence-digests.json')
      receipt = JSON.parse(
        await get(
          '/evidence-receipt.json' +
            (previousHash ? '?previousHash=' + previousHash : ''),
        ),
      )
      key = JSON.parse(await get('/.well-known/oaw-keys.json')).keys.find(
        (k) => k.kid === receipt.keyId,
      )
      if (!key) throw Error(network + ' did not publish its signing key')
      key = { ...key, name: network }
    } else {
      // Without live peers, sign with each peer's own key from the key dir.
      bytes = Buffer.from(JSON.stringify(directory(network)))
      const local = signer(network)
      receipt = peerReceipt(local, {
        network,
        peerOrigin: origins[network],
        evidence: bytes,
        previousHash,
      })
      key = local.jwk
    }
    const entry = {
      network,
      peerOrigin: receipt.peerOrigin,
      previousHash,
      receipt,
    }
    previousHash = sha256(JSON.stringify(entry))
    chain.push({ ...entry, receiptHash: previousHash })
    evidence[network] = { bytes, key }
  }
  return { chain, evidence, head: previousHash }
}

const verifyText = (release, hubKid) => `# Verify this assurance pack

Release: ${release.title}, digest \`${release.digest}\`.
Hub signing key id: \`${hubKid}\`. Confirm this id through a channel you
trust (for example the hub's \`/.well-known/oaw-keys.json\` over HTTPS, or a
call with the vendor) before relying on the result.

## Steps

1. Use your own copy of the verifier. Compare it with the copy in this pack:
   \`shasum -a 256 verify-assurance.mjs\` must equal \`manifest.json\`
   \`files["verify-assurance.mjs"]\`. It was tested on Node.js 24 and needs no
   packages or network.
2. If you received a ZIP, unzip it into an empty directory.
3. Run:

   \`\`\`
   node verify-assurance.mjs <pack-dir> --pin ${hubKid} --controls <your-control-list.json>
   \`\`\`

4. Each line prints \`PASS\`, \`FAIL\`, \`ABSENT\` or \`NOTE\`. The exit code is
   non-zero on any \`FAIL\`. Add \`--strict\` to also fail on \`ABSENT\` evidence.

## What is checked

- \`manifest.json\` lists every file with its SHA-256 and is signed (Ed25519)
  by the hub key; \`manifest.sig.json\` holds the signature. Unlisted, missing or
  changed files fail.
- \`keys.json\` key ids are RFC 7638 thumbprints, recomputed from each key.
- \`release/\`: \`conversion.patch\` hashes to the release digest; test, benchmark
  and readiness evidence name the same digest.
- \`safety.json\`: safety checks for this digest (platform checks carry no digest).
- \`policy/changes.jsonl\`: permission and policy changes, hash-chained.
- \`rollback/\`: sealed earlier versions; each patch must hash to its folder name.
- \`peer-receipts.json\`: one receipt per peer, each signed by that peer's own key
  over its evidence digest and the previous receipt hash, so editing, dropping
  or reordering a receipt fails. The chain head is pinned in the manifest.
- \`charters.jsonl\`: pilot charters, hash-chained and signed by the hub key.
- \`controls.json\`: your control list (\`controls-source.json\`) mapped to items.

## Control list schema (oaw.controls/v1)

\`\`\`json
{ "schema": "oaw.controls/v1", "owner": "Example Bank risk office",
  "framework": "Internal AI change controls",
  "controls": [ { "id": "CHG-01", "title": "Changes are identified",
                  "evidence": ["release.digest", "release.patch"] } ] }
\`\`\`

Evidence ids: ${ITEMS.map((i) => '`' + i + '`').join(', ')}.

## Limits

A pack proves integrity and origin of the evidence, not that the tests were
sufficient. Keys are held on the operator's host; a compromised host can sign
false evidence. Peer receipts from \`local-keys\` (see \`peerReceiptSource\` in
\`manifest.json\`) were signed on the hub's host, not by an independently
operated peer: the verifier prints a \`NOTE peer.independence\` line and leaves
every control that relies on \`peer.receipts\` unmet. A control passes only when
all of its evidence items pass. Recorded test or safety failures are \`FAIL\`.
`

// Build a pack directory. releaseDir is a Studio release, e.g.
// 'releases/kanboard'. Paths are resolved against the Studio root.
export async function assurancePack(releaseDir, out, options = {}) {
  if (resolve(process.cwd()) !== resolve(studio))
    throw Error('Run from the Studio root')
  const {
    controls = sampleControls,
    peers = null,
    charterLedger,
    policyDir = process.env.OAW_POLICY_DIR || 'runs/policies',
    safetyReport = 'reports/safety-eval.json',
    digest,
  } = options
  const src = resolve(releaseDir)
  const controlBytes = readFileSync(controls)
  const list = controlList(controlBytes)
  const state = JSON.parse(readFileSync(join(src, 'state.json')))
  const patch = readFileSync(join(src, 'conversion.patch'))
  if (!HEX.test(state.digest) || sha256(patch) !== state.digest)
    throw Error('Unverified or altered release')
  // After a rollback the served digest differs from the sealed release dir.
  if (digest !== undefined && digest !== state.digest)
    throw Error('Release directory does not hold the requested digest')
  if (existsSync(out) && readdirSync(out).length)
    throw Error('Output directory is not empty')
  const files = {}
  const put = (path, bytes) => {
    mkdirSync(dirname(join(out, path)), { recursive: true })
    writeFileSync(join(out, path), bytes)
    files[path] = sha256(bytes)
  }
  const copy = (from, path) => put(path, readFileSync(from))
  const statuses = {}

  for (const f of [
    'state.json',
    'manifest.json',
    'conversion.patch',
    'trial-report.json',
    'benchmarks.json',
    'readiness.json',
  ])
    copy(join(src, f), 'release/' + f)
  statuses['release.digest'] = statuses['release.patch'] = 'present'
  statuses['tests.results'] = 'present'

  const safety = JSON.parse(readFileSync(safetyReport))
  const checks = safety.checks.filter(
    (c) => !c.digest || c.digest === state.digest,
  )
  put(
    'safety.json',
    JSON.stringify({ at: safety.at, source: safetyReport, checks }, null, 2),
  )
  statuses['safety.results'] = checks.some((c) => c.digest)
    ? 'present'
    : 'absent'

  const app = state.title.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
  const journal = join(policyDir, app + '.jsonl')
  put(
    'policy/changes.jsonl',
    existsSync(journal) ? readFileSync(journal) : Buffer.alloc(0),
  )
  statuses['policy.changelog'] = existsSync(journal) ? 'present' : 'absent'

  const history = join(src, 'history')
  const versions = existsSync(history)
    ? readdirSync(history).filter((d) => HEX.test(d))
    : []
  for (const v of versions)
    for (const f of ['seal.json', 'state.json', 'conversion.patch'])
      copy(join(history, v, f), 'rollback/' + v + '/' + f)
  const base = join(dirname(src) + '-baseline', basename(src))
  let baseline = null
  if (existsSync(join(base, 'state.json'))) {
    baseline = JSON.parse(readFileSync(join(base, 'state.json'))).digest
    for (const f of ['state.json', 'conversion.patch'])
      copy(join(base, f), 'rollback/baseline/' + f)
  }
  statuses['rollback.proof'] = versions.some(
    (v) => v !== state.digest && (!baseline || v === baseline),
  )
    ? 'present'
    : 'absent'

  const network = await import('../challenge/network.mjs')
  const { chain, evidence, head } = await receipts(
    state,
    peers,
    peers ?? network.peers,
  )
  for (const [name, { bytes }] of Object.entries(evidence))
    put('peers/' + name + '.evidence.json', bytes)
  put('peer-receipts.json', JSON.stringify(chain, null, 2))
  statuses['peer.receipts'] = chain.length ? 'present' : 'absent'

  // Same default path as challenge/charters.mjs for the configured hub.
  const ledger =
    charterLedger === undefined
      ? process.env.OAW_CHARTER_LEDGER ||
        'runs/charters-' + sha256(JSON.stringify(network.origin)) + '.jsonl'
      : charterLedger
  if (ledger && existsSync(ledger)) {
    copy(ledger, 'charters.jsonl')
    statuses['pilot.charters'] = 'present'
  } else statuses['pilot.charters'] = 'absent'

  const hub = signer('hub')
  const peerKeys = Object.values(evidence).map((e) => e.key)
  put('keys.json', JSON.stringify(jwks(hub.jwk, ...peerKeys), null, 2))
  statuses['keys.public'] = 'present'

  put('controls-source.json', controlBytes)
  put(
    'controls.json',
    JSON.stringify(
      {
        schema: 'oaw.control-map/v1',
        sourceSha256: sha256(controlBytes),
        owner: list.owner ?? null,
        framework: list.framework ?? null,
        controls: list.controls.map((c) => ({
          id: c.id,
          title: c.title,
          items: c.evidence,
        })),
        items: Object.fromEntries(
          ITEMS.map((id) => [
            id,
            list.controls
              .filter((c) => c.evidence.includes(id))
              .map((c) => c.id),
          ]),
        ),
      },
      null,
      2,
    ),
  )
  const release = {
    title: state.title,
    revision: state.revision,
    digest: state.digest,
    patchSha256: sha256(patch),
  }
  put('VERIFY.md', verifyText(release, hub.keyId))
  copy(verifier, 'verify-assurance.mjs')

  const manifest = Buffer.from(
    JSON.stringify(
      {
        schema: 'oaw.assurance-pack/v1',
        createdAt: new Date().toISOString(),
        release,
        keys: {
          hub: hub.keyId,
          peers: Object.fromEntries(
            Object.entries(evidence).map(([n, { key }]) => [n, key.kid]),
          ),
        },
        peerReceiptSource: peers ? 'live' : 'local-keys',
        peerChainHead: head,
        items: ITEMS.map((id) => ({ id, status: statuses[id] })),
        files,
      },
      null,
      2,
    ) + '\n',
  )
  writeFileSync(join(out, 'manifest.json'), manifest)
  writeFileSync(
    join(out, 'manifest.sig.json'),
    JSON.stringify({ keyId: hub.keyId, signature: hub.sign(manifest) }) + '\n',
  )
  // Never hand out a pack its own verifier rejects.
  const result = verifyPack(out, { pins: [hub.keyId] })
  if (!result.ok)
    throw Error(
      'Pack failed verification: ' +
        result.results
          .filter((r) => r.status === 'FAIL')
          .map((r) => r.item + ' ' + r.detail)
          .join('; '),
    )
  return { out, hubKeyId: hub.keyId, results: result.results }
}

export function packZip(dir) {
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
    )
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        walk(dir).map((p) => [
          relative(dir, p).split('\\').join('/'),
          readFileSync(p),
        ]),
      ),
    ),
  )
}

// GET /api/assurance(.zip): pack for a sealed release dir, verified first.
// Pass options.digest to refuse a dir that no longer holds the served digest.
export async function assuranceRequest(path, res, send, releaseDir, options) {
  if (!['/api/assurance', '/api/assurance.zip'].includes(path)) return false
  mkdirSync('runs', { recursive: true })
  const out = mkdtempSync('runs/assurance-')
  try {
    const { results, hubKeyId } = await assurancePack(releaseDir, out, options)
    if (path === '/api/assurance') send(200, { hubKeyId, results })
    else {
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="assurance-' + basename(releaseDir) + '.zip"',
      )
      send(200, packZip(out), 'application/zip')
    }
  } catch {
    send(500, { error: 'Assurance pack failed verification.' })
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
  return true
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href
) {
  const cwd = process.cwd()
  process.chdir(studio)
  const [releaseDir, out, ...rest] = process.argv.slice(2)
  if (!releaseDir || !out) {
    console.error(
      'Usage: node server/assurance.mjs <releases/name> <out-dir> [--controls file] [--charters ledger.jsonl] [--peers \'{"name":"origin"}\']',
    )
    process.exit(2)
  }
  const options = {}
  for (let i = 0; i < rest.length; i += 2) {
    const value = rest[i + 1]
    if (rest[i] === '--controls') options.controls = resolve(cwd, value)
    else if (rest[i] === '--charters')
      options.charterLedger = resolve(cwd, value)
    else if (rest[i] === '--peers') options.peers = JSON.parse(value)
    else throw Error('Unknown option ' + rest[i])
  }
  const { out: dir, hubKeyId } = await assurancePack(
    releaseDir,
    resolve(cwd, out),
    options,
  )
  console.log(dir + ' hub key ' + hubKeyId)
}
