import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from 'node:crypto'
import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Ed25519 keys live outside every served or committed tree. The default is
// resolved from this file, not the cwd, so hub, peers and Studio share one dir.
export const keyDir = () =>
  process.env.OAW_KEY_DIR ||
  fileURLToPath(new URL('../runs/keys', import.meta.url))

const named = (name) => {
  if (!/^[a-z0-9_-]{1,64}$/.test(name)) throw Error('Invalid key name')
  return join(keyDir(), name + '.jwk.json')
}
const b64url = (bytes) => Buffer.from(bytes).toString('base64url')
export const sha256 = (bytes) =>
  createHash('sha256').update(bytes).digest('hex')

// Sorted-key JSON so any verifier can rebuild the exact signed bytes.
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .filter((k) => value[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(value[k]))
        .join(',') +
      '}'
    )
  return JSON.stringify(value)
}

// RFC 7638 thumbprint: the verifier recomputes it from x alone.
export const thumbprint = ({ x }) =>
  b64url(
    createHash('sha256')
      .update('{"crv":"Ed25519","kty":"OKP","x":"' + x + '"}')
      .digest(),
  )

const publicJwk = ({ x }, name) => ({
  kty: 'OKP',
  crv: 'Ed25519',
  x,
  kid: thumbprint({ x }),
  alg: 'EdDSA',
  use: 'sig',
  name,
})

function load(file, name) {
  if (statSync(file).mode & 0o077) throw Error('Key file must be mode 0600')
  const stored = JSON.parse(readFileSync(file, 'utf8'))
  const key = createPrivateKey({ key: stored, format: 'jwk' })
  if (createPublicKey(key).export({ format: 'jwk' }).x !== stored.x)
    throw Error('Key pair mismatch')
  return { key, jwk: publicJwk(stored, name) }
}

export function publicKey(name) {
  const file = named(name)
  return existsSync(file) ? load(file, name).jwk : null
}

export function signer(name) {
  const file = named(name)
  if (!existsSync(file)) {
    mkdirSync(keyDir(), { recursive: true, mode: 0o700 })
    const { privateKey } = generateKeyPairSync('ed25519')
    const { kty, crv, x, d } = privateKey.export({ format: 'jwk' })
    // Write privately, then link: concurrent first starts keep one key.
    const tmp = file + '.' + process.pid + '.' + Date.now()
    writeFileSync(
      tmp,
      JSON.stringify({ kty, crv, x, d, kid: thumbprint({ x }), name }),
      { mode: 0o600, flag: 'wx', flush: true },
    )
    try {
      linkSync(tmp, file)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    } finally {
      unlinkSync(tmp)
    }
  }
  const { key, jwk } = load(file, name)
  return {
    keyId: jwk.kid,
    jwk,
    sign: (bytes) => b64url(sign(null, Buffer.from(bytes), key)),
  }
}

export function verifySignature(bytes, signature, jwk) {
  if (
    typeof signature !== 'string' ||
    jwk?.kty !== 'OKP' ||
    jwk.crv !== 'Ed25519' ||
    thumbprint(jwk) !== jwk.kid
  )
    return false
  try {
    return verify(
      null,
      Buffer.from(bytes),
      createPublicKey({
        key: { kty: 'OKP', crv: 'Ed25519', x: jwk.x },
        format: 'jwk',
      }),
      Buffer.from(signature, 'base64url'),
    )
  } catch {
    return false
  }
}

export const jwks = (...keys) => ({ keys: keys.filter(Boolean) })

// Envelope = body + keyId, signed over its canonical form.
export function seal(key, body) {
  const record = { ...body, keyId: key.keyId }
  return { ...record, signature: key.sign(canonical(record)) }
}
export function opened(envelope, keys) {
  const { signature, ...record } = envelope ?? {}
  const jwk = keys.find((k) => k.kid === record.keyId)
  return !!jwk && verifySignature(canonical(record), signature, jwk)
}

// A peer attests the exact evidence bytes it serves, bound to the previous
// link so a reordered chain breaks the peer's own signature.
export function peerReceipt(
  key,
  { network, peerOrigin, evidence, previousHash },
) {
  if (previousHash !== null && !/^[a-f0-9]{64}$/.test(previousHash))
    throw Error('Invalid previous hash')
  return seal(key, {
    type: 'oaw.peer-receipt/v1',
    network,
    peerOrigin,
    action: peerOrigin + '/' + network + '#attest_release_evidence',
    evidenceSha256: sha256(evidence),
    releases: JSON.parse(evidence).map(({ title, digest }) => ({
      title,
      digest,
    })),
    previousHash,
    issuedAt: new Date().toISOString(),
  })
}
