import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
const dir = mkdtempSync(tmpdir() + '/budget-jobs-')
process.env.OAW_ADMIN_SETTINGS = dir + '/settings'
const {
  reserve,
  settle,
  release,
  openJob,
  closeJob,
  getJobs,
  getSummary,
  BudgetExceededError,
} = await import('../server/budget.mjs')
const module = new URL('../server/budget.mjs', import.meta.url).href
const cwd = fileURLToPath(new URL('../../benchmark/sol/', import.meta.url))
let index = 0
beforeEach(() => {
  process.env.OAW_BUDGET_DB = dir + '/' + index++
  delete process.env.OAW_BUDGET_CAP_USD
  delete process.env.OAW_BUDGET_SEAL_USD
})
after(() => rmSync(dir, { recursive: true }))
// $0.45 worst case at oaw-sol rates.
const small = {
  source: 'node',
  deployment: 'oaw-sol',
  estimatedInputTokens: 100000,
  maxOutputTokens: 10000,
}
const denied = (scope) => (e) =>
  e instanceof BudgetExceededError &&
  e.code === 'BUDGET_EXCEEDED' &&
  e.status === 402 &&
  e.scope === scope
const job = (id) => getJobs().find((j) => j.id === id)

test('A job draws only from its own ceiling and holds the rest from others', () => {
  assert.equal(getSummary().capUsd, 8)
  const a = openJob({ source: 'onboard', maxUsd: 1 })
  reserve({ ...small, jobId: a })
  reserve({ ...small, jobId: a })
  assert.throws(() => reserve({ ...small, jobId: a }), denied('job'))
  let summary = getSummary()
  assert.equal(summary.reservedUsd, 0.9)
  assert.equal(summary.remainingUsd, 7)
  assert.deepEqual(
    [job(a).usedUsd, job(a).headroomUsd, job(a).maxUsd],
    [0.9, 0.1, 1],
  )
  assert.throws(
    () => openJob({ source: 'onboard', maxUsd: 7.01 }),
    denied('total'),
  )
  const b = openJob({ source: 'onboard', maxUsd: 7 })
  assert.equal(getSummary().remainingUsd, 0)
  assert.throws(() => reserve(small), denied('total'))
  assert.throws(
    () => reserve({ ...small, maxOutputTokens: 1e7, jobId: b }),
    denied('job'),
  )
  reserve({ ...small, jobId: b })
  summary = getSummary()
  assert.equal(summary.remainingUsd, 0)
  assert.equal(summary.reservedUsd, 1.35)
})

test('Failure releases, completion settles, closing returns the unused ceiling', () => {
  const a = openJob({ source: 'onboard', maxUsd: 1 })
  const first = reserve({ ...small, jobId: a })
  const second = reserve({ ...small, jobId: a })
  assert.equal(release(first), 1)
  assert.equal(job(a).usedUsd, 0.45)
  assert.equal(
    settle(second, {
      inputTokens: 1000,
      cachedInputTokens: 400,
      outputTokens: 100,
    }),
    0.0036,
  )
  assert.equal(job(a).usedUsd, 0.0036)
  assert.equal(getSummary().remainingUsd, 7)
  assert.equal(closeJob(a), 1)
  assert.equal(closeJob(a), 0)
  assert.equal(job(a).state, 'closed')
  assert.equal(job(a).headroomUsd, 0)
  assert.throws(() => reserve({ ...small, jobId: a }), /closed job/)
  const summary = getSummary()
  assert.equal(summary.spentUsd, 0.0036)
  assert.equal(summary.remainingUsd, 7.9964)
  const b = openJob({ source: 'onboard', maxUsd: 1 })
  const inflight = reserve({ ...small, jobId: b })
  assert.equal(closeJob(b, 'failed'), 1)
  assert.equal(job(b).status, 'failed')
  // In-flight requests stay held until settled or released.
  assert.equal(getSummary().reservedUsd, 0.45)
  assert.equal(release(inflight), 1)
  assert.equal(getSummary().remainingUsd, 7.9964)
})

test('Stale jobs expire and free their ceiling', () => {
  const a = openJob({ source: 'onboard', maxUsd: 8 })
  assert.throws(() => reserve(small), denied('total'))
  const db = new DatabaseSync(process.env.OAW_BUDGET_DB)
  db.prepare('UPDATE jobs SET expiresAt=? WHERE id=?').run(Date.now() - 1, a)
  db.close()
  assert.equal(getSummary().remainingUsd, 8)
  assert.equal(job(a).state, 'expired')
  assert.throws(() => reserve({ ...small, jobId: a }), /closed job/)
  reserve(small)
})

test('Invalid jobs and unknown job reservations are refused', () => {
  for (const maxUsd of [0, -1, NaN, Infinity, '1', 1e-9])
    assert.throws(() => openJob({ source: 'onboard', maxUsd }), /Invalid job/)
  assert.throws(
    () => openJob({ source: 'onboard', maxUsd: 1, ttlMs: 0 }),
    /Invalid job/,
  )
  assert.throws(() => openJob({ source: '', maxUsd: 1 }), /Invalid job/)
  assert.throws(() => reserve({ ...small, jobId: 'missing' }), /closed job/)
  assert.equal(getSummary().remainingUsd, 8)
})

test('Python sees job requests as ordinary reservations', () => {
  const a = openJob({ source: 'onboard', maxUsd: 1 })
  reserve({ ...small, jobId: a })
  const py = JSON.parse(
    execFileSync(
      'python3',
      ['-c', 'import budget,json; print(json.dumps(budget.getSummary()))'],
      { cwd },
    ),
  )
  assert.equal(py.reservedUsd, 0.45)
  assert.equal(py.capUsd, 8)
})

test('Python counts open-job headroom like Node', () => {
  const a = openJob({ source: 'onboard', maxUsd: 7 })
  // $4.50 would spend into the job's reserved headroom, so budget.py refuses.
  const py = (code) =>
    execFileSync('python3', ['-c', 'import budget,json\n' + code], {
      cwd,
      encoding: 'utf8',
    }).trim()
  assert.equal(
    py(
      "try:\n budget.reserve('python','oaw-sol',1000000,100000)\n print('ok')\nexcept budget.BudgetExceededError as e:\n print(e.scope)",
    ),
    'total',
  )
  const summary = JSON.parse(py('print(json.dumps(budget.getSummary()))'))
  assert.equal(summary.remainingUsd, getSummary().remainingUsd)
  assert.equal(summary.remainingUsd, 1)
  assert.equal(summary.sealedMaxUsd, 10)
  // The job can still draw on its own headroom, from Node or Python.
  reserve({ ...small, jobId: a })
  assert.match(
    py(
      `print(budget.reserve('python','oaw-sol',1000,100,jobId='${a}'))`,
    ),
    /^[0-9a-f-]{36}$/,
  )
  assert.equal(getJobs().find((j) => j.id === a).state, 'open')
})

const run = (code) =>
  promisify(execFile)(process.execPath, [
    '--input-type=module',
    '-e',
    `import {reserve,openJob,BudgetExceededError} from '${module}';try{${code};console.log(1)}catch(e){if(!(e instanceof BudgetExceededError))throw e;console.log(0)}`,
  ])
const accepted = async (codes) =>
  (await Promise.all(codes.map(run))).reduce((n, r) => n + Number(r.stdout), 0)

test('Concurrent processes cannot overdraw one job or the total', async () => {
  const a = openJob({ source: 'onboard', maxUsd: 1 })
  const request = JSON.stringify({ ...small, jobId: a })
  assert.equal(await accepted(Array(5).fill(`reserve(${request})`)), 2)
  assert.equal(job(a).usedUsd, 0.9)
  assert.equal(
    await accepted(Array(4).fill(`openJob({source:'race',maxUsd:3})`)),
    2,
  )
  const summary = getSummary()
  assert.equal(summary.remainingUsd, 1)
  assert.equal(getJobs().filter((j) => j.state === 'open').length, 3)
})

test('The total stays sealed at $10 unless the owner raises the seal', () => {
  process.env.OAW_BUDGET_CAP_USD = '40'
  assert.equal(getSummary().capUsd, 10)
  assert.equal(getSummary().sealedMaxUsd, 10)
  assert.throws(
    () => openJob({ source: 'onboard', maxUsd: 10.01 }),
    denied('total'),
  )
  process.env.OAW_BUDGET_SEAL_USD = '50'
  assert.equal(getSummary().capUsd, 40)
  assert.equal(getSummary().sealedMaxUsd, 50)
  openJob({ source: 'onboard', maxUsd: 25 })
  openJob({ source: 'onboard', maxUsd: 15 })
  assert.throws(
    () => openJob({ source: 'onboard', maxUsd: 0.01 }),
    denied('total'),
  )
  process.env.OAW_BUDGET_SEAL_USD = 'NaN'
  assert.throws(() => getSummary(), /Invalid cap/)
})
