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
  constructor() {
    super('Spend cap exceeded')
    this.name = 'BudgetExceededError'
  }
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
  return Math.min(value, env, 10)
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
export function reserve({
  source,
  deployment,
  estimatedInputTokens,
  maxOutputTokens,
  meta = null,
}) {
  const amount = price(deployment, estimatedInputTokens, 0, maxOutputTokens)
  const id = randomUUID()
  const accepted = transaction((db) => {
    const { used } = db
      .prepare('SELECT coalesce(sum(spent+held),0) used FROM totals')
      .get()
    if (used + amount > Math.round(cap() * 1e8)) return false
    db.prepare(
      'INSERT INTO reservations(id,source,deployment,createdAt,reserved,meta) VALUES(?,?,?,?,?,?)',
    ).run(id, source, deployment, Date.now(), amount, JSON.stringify(meta))
    return true
  })
  if (!accepted) throw new BudgetExceededError()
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
      sealedMaxUsd: 10,
      spentUsd: paid / 1e8,
      reservedUsd: heldTotal / 1e8,
      remainingUsd:
        Math.max(0, Math.round(capUsd * 1e8) - paid - heldTotal) / 1e8,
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
