import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { releases } from './project.mjs'
import {
  canonical,
  publicKey,
  signer,
  verifySignature,
} from '../server/signing.mjs'
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
export function charters(site, origin, input) {
  const file =
    process.env.OAW_CHARTER_LEDGER || 'runs/charters-' + hash(origin) + '.jsonl'
  const rows = existsSync(file)
    ? readFileSync(file, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : []
  // The signature covers keyId and previousHash, so reordering or rewriting
  // the chain needs the hub's private key, not just recomputed digests.
  const hub = rows.length ? publicKey('hub') : null
  let previousHash = null
  for (const { receiptHash, ...record } of rows) {
    const { signature, ...signed } = record
    if (
      hash(record) !== receiptHash ||
      record.previousHash !== previousHash ||
      record.origin !== origin ||
      record.keyId !== hub?.kid ||
      !verifySignature(canonical(signed), signature, hub)
    )
      throw Error('Invalid ledger')
    previousHash = receiptHash
  }
  if (input === undefined) return rows
  const {
    application,
    scope,
    reviewerNote = '',
    requestId = randomUUID(),
  } = input
  const digest = JSON.parse(readFileSync(site + '/evidence.json')).find(
    (r) => r.title === application,
  )?.digest
  if (
    !digest ||
    !releases().some((r) => r.title === application && r.digest === digest) ||
    Object.keys(input).some(
      (k) =>
        ![
          'application',
          'scope',
          'reviewerNote',
          'requestId',
          'digest',
        ].includes(k),
    ) ||
    (input.digest !== undefined && input.digest !== digest) ||
    !['read_only', 'read_and_draft'].includes(scope) ||
    typeof reviewerNote !== 'string' ||
    reviewerNote.length > 2000 ||
    typeof requestId !== 'string' ||
    !requestId ||
    rows.some((r) => r.requestId === requestId)
  )
    throw Error('Invalid charter')
  const record = {
    charterId: randomUUID(),
    requestId,
    origin,
    action: 'issue_pilot_charter',
    application,
    scope,
    reviewerNote,
    digest,
    status: 'committed',
    timestamp: new Date().toISOString(),
    previousHash,
  }
  const key = signer('hub')
  record.keyId = key.keyId
  record.signature = key.sign(canonical(record))
  const receiptHash = hash(record)
  appendFileSync(file, JSON.stringify({ ...record, receiptHash }) + '\n', {
    mode: 0o600,
    flush: true,
  })
  return {
    ok: true,
    status: record.status,
    charterId: record.charterId,
    digest,
    receiptHash,
    keyId: record.keyId,
    signature: record.signature,
  }
}
