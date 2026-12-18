import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import rates from './rates.json' with { type: 'json' }

const runs = fileURLToPath(new URL('../runs/', import.meta.url))
const schema = readFileSync(new URL('./budget.sql', import.meta.url), 'utf8')
export const settingsPath =
  process.env.OAW_ADMIN_SETTINGS || runs + 'admin-settings.json'
export class BudgetExceededError extends Error {
  code = 'BUDGET_EXCEEDED'
  status = 402
  constructor(scope = 'total') {
    super(
      scope === 'job' ? 'Job spending ceiling exceeded' : 'Spend cap exceeded',
    )
    this.name = 'BudgetExceededError'
    this.scope = scope
  }
}
const DAY = 86400000
// The seal stays $10 unless the owner raises OAW_BUDGET_SEAL_USD in the server
// environment. budget.py still clamps to $10, so it is never looser than this.
export function seal() {
  const value = Number(process.env.OAW_BUDGET_SEAL_USD ?? 10)
  if (!Number.isFinite(value) || value < 0) throw Error('Invalid cap')
  return value
}
function cap() {
  let value
  try {
    value = JSON.parse(readFileSync(settingsPath)).budgetCapUsd
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    value = Number(process.env.OAW_BUDGET_CAP_USD ?? 8)
  }
  if (!Number.isFinite(value) || value < 0) throw Error('Invalid cap')
  const env = Number(process.env.OAW_BUDGET_CAP_USD ?? 10)
  if (!Number.isFinite(env) || env < 0) throw Error('Invalid cap')
  return Math.min(value, env, seal())
}
function transaction(fn) {
  const file = process.env.OAW_BUDGET_DB || runs + 'budget.sqlite'
  mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  try {
    db.exec('PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;' + schema)
    db.prepare(
      "UPDATE reservations SET state='expired' WHERE state='active' AND createdAt<?",
    ).run(Date.now() - 1800000)
    db.prepare(
      "UPDATE jobs SET state='expired' WHERE state='open' AND expiresAt<=?",
    ).run(Date.now())
    const result = fn(db)
    db.exec('COMMIT')
    return result
  } finally {
    db.close()
  }
}
function price(model, input, cached, output) {
  if (
    ![input, cached, output].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    cached > input
  )
    throw Error('Invalid usage')
  const [i, c, o] = Object.hasOwn(rates, model) ? rates[model] : rates.fallback
  const cost = (input - cached) * i + cached * c + output * o
  if (!Number.isSafeInteger(cost)) throw Error('Invalid cost')
  return cost
}
// A job's own requests count as spent or held; an open job also holds the
// unused rest of its ceiling, so other jobs cannot spend into it.
const USED =
  "coalesce(sum(r.cost+CASE WHEN r.state='active' THEN r.reserved ELSE 0 END),0)"
const jobUsed = (db, job) =>
  db
    .prepare(
      `SELECT ${USED} AS used FROM job_reservations l JOIN reservations r ON r.id=l.reservation WHERE l.job=?`,
    )
    .get(job).used
function committed(db) {
  const { used } = db
    .prepare('SELECT coalesce(sum(spent+held),0) used FROM totals')
    .get()
  const { headroom } = db
    .prepare(
      `SELECT coalesce(sum(max(0,j.ceiling-coalesce(u.used,0))),0) AS headroom FROM jobs j
       LEFT JOIN (SELECT l.job, ${USED} AS used FROM job_reservations l JOIN reservations r ON r.id=l.reservation GROUP BY l.job) u
       ON u.job=j.id WHERE j.state='open'`,
    )
    .get()
  return { used, headroom }
}
const limit = () => Math.round(cap() * 1e8)
export function openJob({ source, maxUsd, ttlMs = 2 * 3600000, meta = null }) {
  if (
    typeof source !== 'string' ||
    !source ||
    !Number.isFinite(maxUsd) ||
    maxUsd <= 0 ||
    !Number.isSafeInteger(ttlMs) ||
    ttlMs <= 0 ||
    ttlMs > DAY
  )
    throw Error('Invalid job')
  const ceiling = Math.round(maxUsd * 1e8)
  if (ceiling <= 0) throw Error('Invalid job')
  const id = randomUUID()
  const accepted = transaction((db) => {
    const { used, headroom } = committed(db)
    if (used + headroom + ceiling > limit()) return false
    const now = Date.now()
    db.prepare(
      'INSERT INTO jobs(id,source,createdAt,expiresAt,ceiling,meta) VALUES(?,?,?,?,?,?)',
    ).run(id, source, now, now + ttlMs, ceiling, JSON.stringify(meta))
    return true
  })
  if (!accepted) throw new BudgetExceededError()
  return id
}
export function reserve({
  source,
  deployment,
  estimatedInputTokens,
  maxOutputTokens,
  meta = null,
  jobId = null,
}) {
  const amount = price(deployment, estimatedInputTokens, 0, maxOutputTokens)
  const id = randomUUID()
  const denied = transaction((db) => {
    const { used, headroom } = committed(db)
    if (jobId !== null) {
      const job = db
        .prepare("SELECT ceiling FROM jobs WHERE id=? AND state='open'")
        .get(jobId)
      if (!job) throw Error('Unknown or closed job')
      if (jobUsed(db, jobId) + amount > job.ceiling) return 'job'
      // Drawn from the job's own headroom, so the committed sum is unchanged;
      // still refuse if the total was already overrun (owner lowered the cap).
      if (used + headroom > limit()) return 'total'
    } else if (used + headroom + amount > limit()) return 'total'
    db.prepare(
      'INSERT INTO reservations(id,source,deployment,createdAt,reserved,meta) VALUES(?,?,?,?,?,?)',
    ).run(id, source, deployment, Date.now(), amount, JSON.stringify(meta))
    if (jobId !== null)
      db.prepare(
        'INSERT INTO job_reservations(reservation,job) VALUES(?,?)',
      ).run(id, jobId)
    return null
  })
  if (denied) throw new BudgetExceededError(denied)
  return id
}
export function settle(
  id,
  {
    inputTokens,
    cachedInputTokens = 0,
    outputTokens,
    status = 'completed',
    meta,
  },
) {
  return transaction((db) => {
    const row = db
      .prepare(
        "SELECT deployment FROM reservations WHERE id=? AND state IN ('active','expired')",
      )
      .get(id)
    if (!row) throw Error('Unknown or closed reservation')
    const cost = price(
      row.deployment,
      inputTokens,
      cachedInputTokens,
      outputTokens,
    )
    db.prepare(
      "UPDATE reservations SET state='settled',cost=?,inputTokens=?,cachedInputTokens=?,outputTokens=?,status=?,meta=coalesce(?,meta) WHERE id=?",
    ).run(
      cost,
      inputTokens,
      cachedInputTokens,
      outputTokens,
      status,
      JSON.stringify(meta) ?? null,
      id,
    )
    return cost / 1e8
  })
}
export function release(id, reason = 'failed') {
  return transaction(
    (db) =>
      db
        .prepare(
          "UPDATE reservations SET state='released',status=? WHERE id=? AND state='active'",
        )
        .run(reason, id).changes,
  )
}
// Completion or failure both end the job: its unused headroom returns to the
// total. Requests still in flight stay held as ordinary reservations.
export function closeJob(id, status = 'completed') {
  if (typeof status !== 'string' || !status) throw Error('Invalid status')
  return transaction(
    (db) =>
      db
        .prepare(
          "UPDATE jobs SET state='closed',status=? WHERE id=? AND state='open'",
        )
        .run(status, id).changes,
  )
}
export function getJobs({ limit: count = 30 } = {}) {
  return transaction((db) =>
    db
      .prepare('SELECT * FROM jobs ORDER BY createdAt DESC,rowid DESC LIMIT ?')
      .all(count)
      .map(({ id, source, createdAt, expiresAt, state, ceiling, status }) => {
        const used = jobUsed(db, id)
        return {
          id,
          source,
          createdAt,
          expiresAt,
          state,
          status,
          maxUsd: ceiling / 1e8,
          usedUsd: used / 1e8,
          headroomUsd: state === 'open' ? Math.max(0, ceiling - used) / 1e8 : 0,
        }
      }),
  )
}
export function getSummary({ includeFailures = false } = {}) {
  return transaction((db) => {
    const capUsd = cap(),
      bySource = Object.create(null)
    const totals = {
      totalRequests: 0,
      totalInputTokens: 0,
      totalCachedTokens: 0,
      totalOutputTokens: 0,
    }
    let paid = 0,
      heldTotal = 0
    const { headroom } = committed(db)
    for (const { source, spent, held, ...counts } of db
      .prepare('SELECT * FROM totals')
      .all()) {
      paid += spent
      heldTotal += held
      for (const key in totals) totals[key] += counts[key]
      bySource[source] = {
        ...counts,
        spentUsd: spent / 1e8,
        reservedUsd: held / 1e8,
      }
    }
    return {
      capUsd,
      sealedMaxUsd: seal(),
      spentUsd: paid / 1e8,
      reservedUsd: heldTotal / 1e8,
      remainingUsd:
        Math.max(0, Math.round(capUsd * 1e8) - paid - heldTotal - headroom) /
        1e8,
      ...totals,
      bySource,
      ...(includeFailures && {
        failedRequests: db
          .prepare(
            "SELECT count(*) AS n FROM reservations WHERE state='released' AND status='failed'",
          )
          .get().n,
      }),
      recentEntries: db.prepare('SELECT * FROM recent').all(),
    }
  })
}
