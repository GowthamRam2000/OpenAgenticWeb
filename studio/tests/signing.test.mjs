import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { connect } from 'node:net'
import {
  canonical,
  opened,
  peerReceipt,
  publicKey,
  seal,
  signer,
  thumbprint,
} from '../server/signing.mjs'
import { charters } from '../challenge/charters.mjs'

const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
const keys = mkdtempSync(join(tmpdir(), 'oaw-keys-'))
process.env.OAW_KEY_DIR = keys
test.after(() => rmSync(keys, { recursive: true, force: true }))

test('Keys are Ed25519 JWK files, mode 0600, stable and thumbprint-named', () => {
  const a = signer('hub')
  const file = join(keys, 'hub.jwk.json')
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(statSync(keys).mode & 0o077, 0)
  const stored = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(stored.kty, 'OKP')
  assert.equal(stored.crv, 'Ed25519')
  assert.ok(stored.d && !readFileSync(file, 'utf8').includes('BEGIN'))
  assert.equal(a.keyId, thumbprint(stored))
  assert.equal(signer('hub').keyId, a.keyId)
  assert.equal(publicKey('hub').kid, a.keyId)
  assert.equal(publicKey('hub').d, undefined)
  assert.equal(publicKey('missing_peer'), null)
  assert.throws(() => signer('../escape'))
})

test('Envelopes fail on any byte change or a different key', () => {
  const a = signer('peer_a'),
    b = signer('peer_b')
  const env = seal(a, { network: 'peer_a', n: 1, nested: { x: [1, 2] } })
  assert.ok(opened(env, [a.jwk]))
  assert.ok(!opened({ ...env, n: 2 }, [a.jwk]))
  assert.ok(!opened({ ...env, nested: { x: [2, 1] } }, [a.jwk]))
  assert.ok(!opened({ ...env, extra: true }, [a.jwk]))
  const flipped = Buffer.from(env.signature, 'base64url')
  flipped[0] ^= 1
  assert.ok(
    !opened({ ...env, signature: flipped.toString('base64url') }, [a.jwk]),
  )
  assert.ok(!opened(env, [b.jwk]))
  assert.ok(!opened({ ...env, keyId: b.keyId }, [b.jwk]))
  // A forged kid pointing at an attacker key fails the thumbprint check.
  assert.ok(!opened(env, [{ ...b.jwk, kid: a.keyId }]))
  assert.equal(
    canonical({ b: 1, a: [{ d: 1, c: 2 }] }),
    '{"a":[{"c":2,"d":1}],"b":1}',
  )
})

test('Peer receipts bind evidence bytes and the previous link', () => {
  const key = signer('governance_verifier')
  const evidence = JSON.stringify([
    { title: 'Kanboard', digest: 'a'.repeat(64) },
  ])
  const r = peerReceipt(key, {
    network: 'governance_verifier',
    peerOrigin: 'http://127.0.0.1:5401',
    evidence,
    previousHash: 'b'.repeat(64),
  })
  assert.ok(opened(r, [key.jwk]))
  assert.equal(
    r.evidenceSha256,
    createHash('sha256').update(evidence).digest('hex'),
  )
  assert.ok(!opened({ ...r, previousHash: 'c'.repeat(64) }, [key.jwk]))
  assert.ok(!opened({ ...r, previousHash: null }, [key.jwk]))
  assert.throws(() =>
    peerReceipt(key, {
      network: 'x',
      peerOrigin: 'y',
      evidence,
      previousHash: 'bad',
    }),
  )
})

function ledger(t) {
  const root = mkdtempSync('runs/signing-')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const { digest } = JSON.parse(readFileSync('releases/kanboard/state.json'))
  writeFileSync(
    root + '/evidence.json',
    JSON.stringify([{ title: 'Kanboard', digest }]),
  )
  process.env.OAW_CHARTER_LEDGER = root + '/charters.jsonl'
  t.after(() => delete process.env.OAW_CHARTER_LEDGER)
  const origin = 'http://127.0.0.1:5490'
  for (const note of ['one', 'two', 'three'])
    charters(root, origin, {
      application: 'Kanboard',
      scope: 'read_only',
      reviewerNote: note,
    })
  const file = process.env.OAW_CHARTER_LEDGER
  const rows = () =>
    readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l))
  const write = (list) =>
    writeFileSync(file, list.map((r) => JSON.stringify(r)).join('\n') + '\n')
  // Rebuild the digest chain so only the signature can catch the change.
  const rechain = (list) => {
    let previousHash = null
    return list.map(({ receiptHash, ...record }) => {
      record.previousHash = previousHash
      previousHash = hash(record)
      return { ...record, receiptHash: previousHash }
    })
  }
  return {
    root,
    origin,
    rows,
    write,
    rechain,
    read: () => charters(root, origin),
  }
}

test('Charters are signed by the hub and keep the hash chain', (t) => {
  const { rows, read } = ledger(t)
  const list = read()
  assert.equal(list.length, 3)
  for (const { receiptHash, ...record } of list) {
    assert.equal(receiptHash, hash(record))
    assert.equal(record.keyId, signer('hub').keyId)
    const { signature, ...body } = record
    assert.ok(opened({ ...body, signature }, [publicKey('hub')]))
  }
  assert.deepEqual(rows(), list)
})

test('Charter ledger rejects byte changes, reordering, unsigned rows and a wrong key', (t) => {
  const { rows, write, rechain, read } = ledger(t)
  const original = rows()
  write(
    rechain(
      original.map((r, i) => (i === 1 ? { ...r, scope: 'read_and_draft' } : r)),
    ),
  )
  assert.throws(read, /Invalid ledger/)
  write(rechain([original[1], original[0], original[2]]))
  assert.throws(read, /Invalid ledger/)
  write(rechain(original.map(({ signature, keyId, ...r }) => r)))
  assert.throws(read, /Invalid ledger/)
  write(original)
  assert.equal(read().length, 3)
  const other = mkdtempSync(join(tmpdir(), 'oaw-other-'))
  t.after(() => rmSync(other, { recursive: true, force: true }))
  process.env.OAW_KEY_DIR = other
  try {
    signer('hub')
    assert.throws(read, /Invalid ledger/)
  } finally {
    process.env.OAW_KEY_DIR = keys
  }
  assert.equal(read().length, 3)
})

test('Peer server publishes its key and signs receipts on 5400-range ports', async (t) => {
  const peers = {
    governance_verifier: 'http://127.0.0.1:5401',
    kanboard_peer: 'http://127.0.0.1:5402',
    datasette_peer: 'http://127.0.0.1:5403',
    retailcheck_peer: 'http://127.0.0.1:5404',
  }
  const env = {
    ...process.env,
    PILOT_PORT: '5400',
    FEDERATION_PEERS: JSON.stringify(peers),
    PEER_NAME: 'governance_verifier',
  }
  delete env.PORT
  delete env.PUBLIC_ORIGIN
  delete env.PEER_ORIGIN
  const dir = execFileSync(process.execPath, ['challenge/peer-build.mjs'], {
    env,
    encoding: 'utf8',
  }).trim()
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.ok(
    !readdirSync(dir, { recursive: true }).some((f) => /jwk|keys/.test(f)),
  )
  const child = spawn(process.execPath, ['challenge/peer-server.mjs', dir], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const [line] = await once(child.stdout, 'data')
  assert.equal(String(line).trim(), peers.governance_verifier + ' 5401')
  const base = peers.governance_verifier
  const { keys: published } = await (
    await fetch(base + '/.well-known/oaw-keys.json')
  ).json()
  assert.deepEqual(published, [publicKey('governance_verifier')])
  assert.equal(published[0].d, undefined)
  const previousHash = 'd'.repeat(64)
  const receipt = await (
    await fetch(base + '/evidence-receipt.json?previousHash=' + previousHash)
  ).json()
  const evidence = await (await fetch(base + '/evidence-digests.json')).text()
  assert.ok(opened(receipt, published))
  assert.equal(receipt.previousHash, previousHash)
  assert.equal(receipt.peerOrigin, base)
  assert.equal(
    receipt.evidenceSha256,
    createHash('sha256').update(evidence).digest('hex'),
  )
  assert.equal(
    (await fetch(base + '/evidence-receipt.json?previousHash=x')).status,
    400,
  )
  assert.equal((await fetch(base + '/.well-known/missing.json')).status, 404)
  // A request target that is not a valid URL must not stop the peer.
  const socket = connect(5401, '127.0.0.1')
  socket.end('GET //[ HTTP/1.1\r\nHost: 127.0.0.1:5401\r\n\r\n')
  const [reply] = await once(socket, 'data')
  assert.match(String(reply), /^HTTP\/1\.1 400/)
  assert.equal(child.exitCode, null)
  assert.equal((await fetch(base + '/.well-known/oaw-keys.json')).status, 200)
})

for (const published of [false, true])
  test(
    'Hub serves only its public key at the well-known path' +
      (published ? ' when published' : ''),
    async (t) => {
      const root = mkdtempSync(join(tmpdir(), 'oaw-hub-'))
      t.after(() => rmSync(root, { recursive: true, force: true }))
      const port = published ? '5431' : '5430'
      const env = {
        ...process.env,
        PILOT_PORT: port,
        OAW_ADMIN_SETTINGS: root + '/settings.json',
        OAW_BUDGET_DB: root + '/budget.sqlite',
        OAW_LEDGER: root + '/events.sqlite',
        OAW_POLICY_DIR: root + '/policies',
        OAW_CHARTER_LEDGER: root + '/charters.jsonl',
      }
      delete env.PORT
      delete env.PUBLIC_ORIGIN
      delete env.PEER_ORIGIN
      delete env.FEDERATION_PEERS
      if (published)
        Object.assign(env, {
          PUBLIC_ORIGIN: 'https://hub.example.com',
          PEER_ORIGIN: 'https://verifier.example.com',
          PORT: port,
        })
      else
        env.FEDERATION_PEERS = JSON.stringify({
          governance_verifier: 'http://127.0.0.1:5432',
          kanboard_peer: 'http://127.0.0.1:5433',
          datasette_peer: 'http://127.0.0.1:5434',
          retailcheck_peer: 'http://127.0.0.1:5435',
        })
      const site = execFileSync(process.execPath, ['challenge/build.mjs'], {
        env,
        encoding: 'utf8',
      }).trim()
      t.after(() => rmSync(site, { recursive: true, force: true }))
      const child = spawn(process.execPath, ['challenge/server.mjs', site], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      t.after(() => child.kill())
      await once(child.stdout, 'data')
      const res = await fetch(
        'http://127.0.0.1:' + port + '/.well-known/oaw-keys.json',
        published ? { headers: { host: 'hub.example.com' } } : {},
      )
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('access-control-allow-origin'), '*')
      const body = await res.json()
      assert.deepEqual(body, { keys: [publicKey('hub')] })
      assert.ok(!JSON.stringify(body).includes('"d"'))
      assert.ok(
        !readdirSync(site, { recursive: true }).some((f) => /jwk/.test(f)),
      )
    },
  )

test('Key directory defaults to an ignored path', () => {
  assert.match(
    execFileSync('git', ['check-ignore', '-v', 'runs/keys/hub.jwk.json'], {
      encoding: 'utf8',
    }),
    /runs\//,
  )
})
