import test from 'node:test'
import assert from 'node:assert/strict'
import {
  copyFileSync,
  cpSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { signer, jwks } from '../server/signing.mjs'
import { charters } from '../challenge/charters.mjs'
import {
  assurancePack,
  assuranceRequest,
  sampleControls,
} from '../server/assurance.mjs'

const sha256 = (b) => createHash('sha256').update(b).digest('hex')
const scratch = mkdtempSync(join(tmpdir(), 'oaw-assurance-'))
process.env.OAW_KEY_DIR = join(scratch, 'keys')
// Never read the operator's real charter ledger or policy journal.
process.env.OAW_CHARTER_LEDGER = join(scratch, 'none.jsonl')
process.env.OAW_POLICY_DIR = join(scratch, 'policies')
test.after(() => rmSync(scratch, { recursive: true, force: true }))
// The verifier runs from a copy outside the repository: no imports, no install.
const verifier = join(scratch, 'verify-assurance.mjs')
copyFileSync('tools/verify-assurance.mjs', verifier)
function run(dir, ...args) {
  const r = spawnSync(process.execPath, [verifier, dir, ...args], {
    cwd: scratch,
    encoding: 'utf8',
  })
  return { code: r.status, out: r.stdout, lines: r.stdout.trim().split('\n') }
}
const line = (out, status, item) =>
  new RegExp(
    '^' + status + ' +' + item.replace(/[[\]]/g, '\\$&') + ' ',
    'm',
  ).test(out)

let counter = 0
const fresh = () => join(scratch, 'pack-' + ++counter)
function ledger() {
  const root = mkdtempSync('runs/assurance-site-')
  const { digest } = JSON.parse(readFileSync('releases/kanboard/state.json'))
  writeFileSync(
    root + '/evidence.json',
    JSON.stringify([{ title: 'Kanboard', digest }]),
  )
  process.env.OAW_CHARTER_LEDGER = root + '/charters.jsonl'
  charters(root, 'http://127.0.0.1:5491', {
    application: 'Kanboard',
    scope: 'read_only',
    reviewerNote: 'Assurance fixture',
  })
  process.env.OAW_CHARTER_LEDGER = join(scratch, 'none.jsonl')
  return root
}
const site = ledger()
test.after(() => rmSync(site, { recursive: true, force: true }))
const options = { charterLedger: site + '/charters.jsonl' }
const kanboard = fresh()
const built = await assurancePack('releases/kanboard', kanboard, options)
const hubKid = built.hubKeyId

function walk(dir) {
  return readdirSync(dir, { recursive: true })
    .map((p) => join(dir, p))
    .filter((p) => statSync(p).isFile())
}
function tamper(edit, { resign = true, key = signer('hub') } = {}) {
  const dir = fresh()
  cpSync(kanboard, dir, { recursive: true })
  const read = (p) => JSON.parse(readFileSync(join(dir, p), 'utf8'))
  const write = (p, v) =>
    writeFileSync(
      join(dir, p),
      typeof v === 'string' ? v : JSON.stringify(v, null, 2),
    )
  const manifest = read('manifest.json')
  edit({ dir, read, write, manifest })
  if (resign) {
    // Recompute every digest so only signatures and pins can fail.
    manifest.files = Object.fromEntries(
      walk(dir)
        .map((p) => relative(dir, p))
        .filter((p) => !p.startsWith('manifest.'))
        .map((p) => [p, sha256(readFileSync(join(dir, p)))]),
    )
    const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n')
    writeFileSync(join(dir, 'manifest.json'), bytes)
    write('manifest.sig.json', { keyId: key.keyId, signature: key.sign(bytes) })
  }
  return dir
}
const rechain = (chain) => {
  let previousHash = null
  return chain.map(({ receiptHash, ...e }) => {
    const entry = {
      network: e.network,
      peerOrigin: e.peerOrigin,
      previousHash,
      receipt: e.receipt,
    }
    previousHash = sha256(JSON.stringify(entry))
    return { ...entry, receiptHash: previousHash }
  })
}

test('Generated pack verifies offline with a pinned hub key', () => {
  const { code, out, lines } = run(
    kanboard,
    '--pin',
    hubKid,
    '--controls',
    sampleControls,
  )
  assert.equal(code, 0, out)
  for (const l of lines.slice(0, -1)) assert.match(l, /^(PASS|ABSENT|NOTE) /)
  for (const item of [
    'trust.anchor',
    'manifest.signature',
    'files.digests',
    'release.digest',
    'release.patch',
    'tests.results',
    'safety.results',
    'rollback.proof',
    'peer.receipt[0]',
    'peer.receipt[1]',
    'peer.receipts',
    'pilot.charters',
    'controls.source',
    'control CHG-01',
  ])
    assert.ok(line(out, 'PASS', item), item + '\n' + out)
  assert.ok(line(out, 'ABSENT', 'policy.changelog'))
  // Locally signed peer receipts verify but do not meet independence.
  assert.ok(line(out, 'NOTE', 'peer.independence'))
  assert.ok(line(out, 'ABSENT', 'control IND-01'))
  assert.match(lines.at(-1), /^RESULT PASS /)
  const files = readdirSync(kanboard, { recursive: true })
  for (const f of [
    'VERIFY.md',
    'controls.json',
    'keys.json',
    'manifest.sig.json',
  ])
    assert.ok(files.includes(f), f)
  assert.ok(!files.some((f) => /jwk/.test(f)))
  assert.ok(!readFileSync(join(kanboard, 'keys.json'), 'utf8').includes('"d"'))
  assert.ok(
    readFileSync(join(kanboard, 'VERIFY.md'), 'utf8').includes(
      '--pin ' + hubKid,
    ),
  )
})

test('Changed bytes fail on digest even when the signature is left alone', () => {
  const dir = tamper(
    ({ dir }) => {
      const p = join(dir, 'release/conversion.patch')
      const b = readFileSync(p)
      b[10] ^= 1
      writeFileSync(p, b)
    },
    { resign: false },
  )
  const { code, out } = run(dir, '--pin', hubKid)
  assert.equal(code, 1)
  assert.ok(line(out, 'FAIL', 'files.digests'))
  assert.ok(line(out, 'FAIL', 'release.patch'))
  const extra = tamper(({ write }) => write('note.txt', 'x'), { resign: false })
  assert.ok(line(run(extra, '--pin', hubKid).out, 'FAIL', 'files.digests'))
  const manifest = tamper(
    ({ manifest, write }) => {
      manifest.release.title = 'Other'
      write('manifest.json', manifest)
    },
    { resign: false },
  )
  assert.ok(
    line(run(manifest, '--pin', hubKid).out, 'FAIL', 'manifest.signature'),
  )
})

test('Edited peer receipt fails its peer signature after digests are rebuilt', () => {
  const dir = tamper(({ read, write, manifest }) => {
    const chain = read('peer-receipts.json')
    chain[1].receipt.issuedAt = '2020-01-01T00:00:00.000Z'
    const next = rechain(chain)
    manifest.peerChainHead = next.at(-1).receiptHash
    write('peer-receipts.json', next)
  })
  const { code, out } = run(dir, '--pin', hubKid)
  assert.equal(code, 1)
  assert.ok(line(out, 'PASS', 'manifest.signature'))
  assert.ok(line(out, 'PASS', 'files.digests'))
  assert.ok(line(out, 'PASS', 'peer.receipt[0]'))
  assert.match(
    out,
    /^FAIL +peer\.receipt\[1\] +kanboard_peer failed: signature$/m,
  )
  assert.ok(line(out, 'FAIL', 'control IND-01'))
})

test('Reordered or truncated receipt chain fails', () => {
  const reordered = tamper(({ read, write, manifest }) => {
    const chain = read('peer-receipts.json').reverse()
    const next = rechain(chain)
    manifest.peerChainHead = next.at(-1).receiptHash
    write('peer-receipts.json', next)
  })
  let { code, out } = run(reordered, '--pin', hubKid)
  assert.equal(code, 1)
  assert.match(
    out,
    /^FAIL +peer\.receipt\[0\] +kanboard_peer failed: binding$/m,
  )
  assert.ok(line(out, 'FAIL', 'peer.receipts'))
  // Rewriting each receipt's previousHash to fit the new order breaks the
  // peer signatures, which cover that field.
  const relinked = tamper(({ read, write, manifest }) => {
    const chain = read('peer-receipts.json').reverse()
    let previousHash = null
    const next = chain.map(({ receiptHash, ...e }) => {
      e.previousHash = previousHash
      e.receipt.previousHash = previousHash
      const entry = {
        network: e.network,
        peerOrigin: e.peerOrigin,
        previousHash,
        receipt: e.receipt,
      }
      previousHash = sha256(JSON.stringify(entry))
      return { ...entry, receiptHash: previousHash }
    })
    manifest.peerChainHead = previousHash
    write('peer-receipts.json', next)
  })
  ;({ code, out } = run(relinked, '--pin', hubKid))
  assert.equal(code, 1)
  assert.match(
    out,
    /^FAIL +peer\.receipt\[0\] +kanboard_peer failed: signature$/m,
  )
  assert.match(
    out,
    /^FAIL +peer\.receipt\[1\] +governance_verifier failed: signature$/m,
  )
  const truncated = tamper(({ read, write }) =>
    write('peer-receipts.json', read('peer-receipts.json').slice(0, 1)),
  )
  ;({ code, out } = run(truncated, '--pin', hubKid))
  assert.equal(code, 1)
  assert.ok(line(out, 'PASS', 'peer.receipt[0]'))
  assert.ok(line(out, 'FAIL', 'peer.receipts'))
})

test('Recorded test or safety failures are reported as FAIL', () => {
  const safety = tamper(({ read, write }) => {
    const report = read('safety.json')
    report.checks.at(-1).passed = false
    write('safety.json', report)
  })
  let { code, out } = run(safety, '--pin', hubKid)
  assert.equal(code, 1)
  assert.ok(line(out, 'PASS', 'manifest.signature'))
  assert.ok(line(out, 'FAIL', 'safety.results'))
  assert.ok(line(out, 'FAIL', 'control SEC-01'))
  const trial = tamper(({ read, write }) => {
    const report = read('release/trial-report.json')
    report.tasks[0].status = 'failed'
    report.verified -= 1
    report.failed += 1
    write('release/trial-report.json', report)
  })
  ;({ code, out } = run(trial, '--pin', hubKid))
  assert.equal(code, 1)
  assert.ok(line(out, 'FAIL', 'tests.results'))
})

test('Edited charter fails the hub signature', () => {
  const dir = tamper(({ dir, write }) => {
    const rows = readFileSync(join(dir, 'charters.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
    rows[0].scope = 'read_and_draft'
    const { receiptHash, ...record } = rows[0]
    rows[0].receiptHash = sha256(JSON.stringify(record))
    write(
      'charters.jsonl',
      rows.map((r) => JSON.stringify(r)).join('\n') + '\n',
    )
  })
  const { code, out } = run(dir, '--pin', hubKid)
  assert.equal(code, 1)
  assert.ok(line(out, 'FAIL', 'pilot.charters'))
})

test('A pack re-signed with another key passes self-checks but fails the pin', () => {
  const other = signer('hub_attacker')
  const dir = tamper(
    ({ read, write, manifest }) => {
      const { keys } = read('keys.json')
      const forged = { ...other.jwk, name: 'hub' }
      write('keys.json', jwks(forged, ...keys.filter((k) => k.name !== 'hub')))
      manifest.keys.hub = other.keyId
    },
    { key: other },
  )
  assert.ok(line(run(dir).out, 'PASS', 'manifest.signature'))
  const { code, out } = run(dir, '--pin', hubKid)
  assert.equal(code, 1)
  assert.ok(line(out, 'FAIL', 'trust.anchor'))
  // Swapping the key but keeping the old kid breaks the thumbprint.
  const kid = tamper(
    ({ read, write }) => {
      const { keys } = read('keys.json')
      keys[0] = { ...keys[0], x: other.jwk.x }
      write('keys.json', { keys })
    },
    { key: other },
  )
  assert.equal(run(kid, '--pin', hubKid).code, 1)
})

test('Control list mismatch and strict mode fail', async () => {
  const list = join(scratch, 'controls.json')
  const sample = JSON.parse(readFileSync(sampleControls))
  sample.controls.pop()
  writeFileSync(list, JSON.stringify(sample))
  assert.ok(
    line(
      run(kanboard, '--pin', hubKid, '--controls', list).out,
      'FAIL',
      'controls.source',
    ),
  )
  assert.equal(run(kanboard, '--pin', hubKid, '--strict').code, 1)
  const retail = fresh()
  await assurancePack('releases/retail-checkout-system-9f3ab916-4203', retail)
  const { code, out } = run(retail, '--pin', hubKid)
  assert.equal(code, 0, out)
  assert.ok(line(out, 'ABSENT', 'rollback.proof'))
  assert.ok(line(out, 'ABSENT', 'pilot.charters'))
  await assert.rejects(
    assurancePack('releases/kanboard', fresh(), { digest: 'f'.repeat(64) }),
    /does not hold the requested digest/,
  )
  await assert.rejects(
    assurancePack('releases/kanboard', fresh(), {
      controls: list.replace('controls', 'missing'),
    }),
  )
  const bad = join(scratch, 'bad-controls.json')
  writeFileSync(
    bad,
    JSON.stringify({
      ...sample,
      controls: [{ id: 'X', title: 'X', evidence: ['nope'] }],
    }),
  )
  await assert.rejects(
    assurancePack('releases/kanboard', fresh(), { digest: 'f'.repeat(64) }),
    /does not hold the requested digest/,
  )
  await assert.rejects(
    assurancePack('releases/kanboard', fresh(), { controls: bad }),
    /Invalid control/,
  )
})

test('HTTP handler returns a verified ZIP and JSON summary', async () => {
  const calls = []
  const headers = {}
  const res = { setHeader: (k, v) => (headers[k] = v) }
  const send = (status, value, type) => calls.push({ status, value, type })
  assert.equal(
    await assuranceRequest('/api/other', res, send, 'releases/kanboard'),
    false,
  )
  assert.equal(
    await assuranceRequest(
      '/api/assurance.zip',
      res,
      send,
      'releases/kanboard',
      options,
    ),
    true,
  )
  assert.equal(calls[0].status, 200)
  assert.equal(calls[0].type, 'application/zip')
  assert.equal(calls[0].value.subarray(0, 2).toString(), 'PK')
  assert.match(headers['Content-Disposition'], /assurance-kanboard\.zip/)
  await assuranceRequest('/api/assurance', res, send, 'releases/kanboard')
  assert.equal(calls[1].value.hubKeyId, hubKid)
  assert.ok(
    !readdirSync('runs').some(
      (d) => d.startsWith('assurance-') && !d.startsWith('assurance-site'),
    ),
  )
})

test('Live peers on 5400-range ports sign receipts into the pack', async (t) => {
  const peers = {
    governance_verifier: 'http://127.0.0.1:5411',
    kanboard_peer: 'http://127.0.0.1:5412',
    datasette_peer: 'http://127.0.0.1:5413',
    retailcheck_peer: 'http://127.0.0.1:5414',
  }
  const env = {
    ...process.env,
    PILOT_PORT: '5410',
    FEDERATION_PEERS: JSON.stringify(peers),
  }
  delete env.PORT
  delete env.PUBLIC_ORIGIN
  delete env.PEER_ORIGIN
  for (const name of ['governance_verifier', 'kanboard_peer']) {
    const dir = execFileSync(process.execPath, ['challenge/peer-build.mjs'], {
      env: { ...env, PEER_NAME: name },
      encoding: 'utf8',
    }).trim()
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const child = spawn(process.execPath, ['challenge/peer-server.mjs', dir], {
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(() => child.kill())
    await once(child.stdout, 'data')
  }
  const dir = fresh()
  await assurancePack('releases/kanboard', dir, {
    peers: {
      governance_verifier: peers.governance_verifier,
      kanboard_peer: peers.kanboard_peer,
    },
  })
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json')))
  assert.equal(manifest.peerReceiptSource, 'live')
  const chain = JSON.parse(readFileSync(join(dir, 'peer-receipts.json')))
  assert.deepEqual(
    chain.map((c) => c.peerOrigin),
    [peers.governance_verifier, peers.kanboard_peer],
  )
  const { code, out } = run(dir, '--pin', hubKid)
  assert.equal(code, 0, out)
  assert.ok(!/peer\.independence/.test(out))
  assert.ok(line(out, 'PASS', 'control IND-01'))
})
