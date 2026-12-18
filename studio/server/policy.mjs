import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
export const commitAction = 'commit_approved_task_draft'
const hash = (data) =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex')
export function policy(
  state,
  change,
  root = process.env.OAW_POLICY_DIR || 'runs/policies',
) {
  const app = state.title.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
  const file = root + '/' + app + '.json'
  const { digest } = state
  if (!app || !/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid release')
  // The append-only journal is authoritative. Replaying it also recovers
  // changes if the process stopped before the snapshot rename.
  const journal = root + '/' + app + '.jsonl'
  const audit = existsSync(journal)
    ? readFileSync(journal, 'utf8')
        .trimEnd()
        .split('\n')
        .map((line) => JSON.parse(line))
    : []
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file))
    if (
      saved.app !== app ||
      saved.auditLength > audit.length ||
      saved.lastHash !== audit[saved.auditLength - 1]?.entryHash
    )
      throw Error('Policy audit truncated')
  }
  const matrix = state.capabilities.map(({ name, effect }) => ({
    name,
    ceiling: effect,
    tier: effect,
  }))
  if (
    app === 'kanboard' &&
    state.verified &&
    matrix.some((c) => c.name === 'draft_task_title' && c.ceiling === 'draft')
  )
    matrix.push({
      name: commitAction,
      ceiling: 'approved_write',
      tier: 'disabled',
      sandbox: true,
    })
  let previousHash = null
  function apply({ name, tier }) {
    const row = matrix.find((c) => c.name === name)
    if (
      !row ||
      row.ceiling === 'manual' ||
      (tier !== 'disabled' && tier !== row.ceiling)
    )
      throw Error('Invalid capability or tier')
    row.tier = tier
  }
  for (const { entryHash, ...entry } of audit) {
    if (
      entry.previousHash !== previousHash ||
      entry.app !== app ||
      hash(entry) !== entryHash
    )
      throw Error('Corrupt policy audit')
    previousHash = entryHash
    if (entry.digest === digest) apply(entry)
  }
  if (change !== undefined) {
    if (change?.digest !== digest || !state.verified)
      throw Error('Stale or unverified release')
    const { name, tier } = change
    apply(change)
    const entry = {
      app,
      digest,
      name,
      tier,
      timestamp: new Date().toISOString(),
      previousHash,
    }
    audit.push({ ...entry, entryHash: hash(entry) })
    mkdirSync(root, { recursive: true, mode: 0o700 })
    const tmp = file + '.' + randomUUID()
    const last = audit.at(-1)
    writeFileSync(
      tmp,
      JSON.stringify(
        {
          app,
          digest,
          matrix,
          auditLength: audit.length,
          lastHash: last.entryHash,
        },
        null,
        2,
      ),
      { mode: 0o600, flush: true },
    )
    appendFileSync(journal, JSON.stringify(last) + '\n', {
      mode: 0o600,
      flush: true,
    })
    renameSync(tmp, file)
  }
  return { app, digest, matrix, audit }
}
