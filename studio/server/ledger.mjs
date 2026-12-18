import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
mkdirSync('runs', { recursive: true })
const db = new DatabaseSync(process.env.OAW_LEDGER || 'runs/outcomes.sqlite')
db.exec(`PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS events(
 id TEXT PRIMARY KEY,release TEXT,at INTEGER,kind TEXT,trial TEXT,name TEXT,status TEXT,ms REAL,units INTEGER,reason TEXT);
CREATE TABLE IF NOT EXISTS trial_usage(id TEXT PRIMARY KEY,usage TEXT,costUsd REAL);
CREATE INDEX IF NOT EXISTS by_release ON events(release,at);
`)
const insert = db.prepare(
  'INSERT OR IGNORE INTO events VALUES(?,?,?,?,?,?,?,?,?,?)',
)
export function record(s, e, kind = 'preview', trial = null) {
  if (
    !e ||
    !s.capabilities.some(
      (c) => c.name === e.name && ['read', 'draft'].includes(c.effect),
    ) ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(e.id) ||
    !Number.isFinite(e.ms) ||
    e.ms < 0 ||
    e.ms > 3600000 ||
    !(
      kind === 'goal'
        ? ['verified', 'failed', 'unavailable']
        : ['succeeded', 'declined', 'error']
    ).includes(e.status)
  )
    throw Error('Invalid interaction')
  const units = kind === 'goal' && e.status === 'verified' ? e.units : null
  if (units !== null && (!Number.isSafeInteger(units) || units < 0))
    throw Error('Invalid count')
  const reason = kind === 'goal' ? e.reason : null
  if (
    reason &&
    ![
      'Missing call',
      'Tool declined',
      'Evidence mismatch',
      'Agent unavailable',
      'Unexpected navigation',
      'Tool failed',
    ].includes(reason)
  )
    throw Error('Invalid reason')
  const changes = insert.run(
    e.id,
    s.digest,
    Date.now(),
    kind,
    trial,
    e.name,
    e.status,
    e.ms,
    units,
    reason || null,
  ).changes
  if (changes && kind === 'goal' && e.usage)
    db.prepare('INSERT INTO trial_usage VALUES(?,?,?)').run(
      e.id,
      JSON.stringify(e.usage),
      e.costUsd,
    )
  return changes
}
export function summarize(events) {
  const goals = events.filter((e) => e.kind === 'goal'),
    verified = goals.filter((e) => e.status === 'verified')
  const calls = events.filter((e) => e.kind !== 'goal')
  const durations = calls.map((e) => e.ms).sort((a, b) => a - b)
  const times = goals.map((e) => e.ms).sort((a, b) => a - b)
  const median = times.length
    ? (times[Math.floor(times.length / 2)] +
        times[Math.floor((times.length - 1) / 2)]) /
      2
    : null
  const trials = new Set(goals.map((e) => e.trial))
  return {
    median,
    trials: trials.size,
    goals: goals.length,
    verified: verified.length,
    unavailable: goals.filter((e) => e.status === 'unavailable').length,
    calls: calls.length,
    ok: calls.filter((e) => e.status === 'succeeded').length,
    declined: calls.filter((e) => e.status === 'declined').length,
    p95: durations[Math.ceil(durations.length * 0.95) - 1] ?? null,
    last: events[0]?.at ?? null,
    units:
      new Set(goals.map((g) => g.name)).size === 1
        ? verified.reduce((n, e) => n + e.units, 0)
        : null,
  }
}
export function report(s, days = 30, trial = null) {
  const events = db
    .prepare(
      'SELECT at,kind,trial,name,status,ms,units,reason,usage,costUsd FROM events LEFT JOIN trial_usage USING(id) WHERE release=? AND at>=? ORDER BY at DESC,events.rowid DESC',
    )
    .all(s.digest, Date.now() - days * 86400000)
    .filter((e) => trial === null || e.trial === trial)
  const workflows = s.capabilities.filter((c) => c.effect !== 'manual')
  const labels = new Map(workflows.map((c) => [c.name, c.label]))
  const preview = events.filter((e) => e.kind === 'preview'),
    agent = events.filter((e) => e.kind !== 'preview')
  return {
    digest: s.digest,
    title: s.title,
    days,
    preview: summarize(preview),
    agent: summarize(agent),
    workflows: workflows.map(({ name, label, effect }) => ({
      name,
      label,
      effect,
      ...summarize(agent.filter((e) => e.name === name)),
      preview: summarize(preview.filter((e) => e.name === name)),
    })),
    events: events.map(({ name, usage, costUsd, ...e }) => ({
      ...e,
      ...(usage ? { usage: JSON.parse(usage), costUsd } : {}),
      label: labels.get(name),
    })),
  }
}
