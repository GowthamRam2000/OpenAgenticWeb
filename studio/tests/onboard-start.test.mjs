// /api/onboard/start for unseen repositories: a budget job, a sandboxed intake
// child and a status record. The intake command is a fake node script and the
// ledger and admin settings are temp files, so nothing real is spent or run.
// Run from studio/: node --test tests/onboard-start.test.mjs
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const temp = mkdtempSync(join(tmpdir(), 'onboard-start-'))
process.env.OAW_BUDGET_DB = join(temp, 'budget.sqlite')
process.env.OAW_ADMIN_SETTINGS = join(temp, 'settings.json')
delete process.env.OAW_BUDGET_CAP_USD
delete process.env.OAW_INTAKE_LIVE
writeFileSync(
  process.env.OAW_ADMIN_SETTINGS,
  JSON.stringify({
    activeDeployment: 'oaw-sol',
    reasoningEffort: 'medium',
    liveInferenceEnabled: true,
    budgetCapUsd: 2,
  }),
)
const calls = join(temp, 'calls.jsonl')
const fake = join(temp, 'fake-intake.mjs')
// Behaviour is chosen by the repository name: ok, fail, slow.
writeFileSync(
  fake,
  `import { appendFileSync } from 'node:fs'
const args = process.argv.slice(2)
appendFileSync(${JSON.stringify(calls)}, JSON.stringify({ args, live: process.env.OAW_INTAKE_LIVE ?? null }) + '\\n')
const repo = args[args.indexOf('--repo') + 1]
const say = (e) => console.log(JSON.stringify({ seconds: 0, costUsd: 0, ...e }))
if (repo.endsWith('/slow')) await new Promise((r) => setTimeout(r, 1500))
say({ stage: 'clone', ok: true, reason: 'ok', revision: 'a'.repeat(40) })
if (repo.endsWith('/fail')) {
  say({ stage: 'discover', ok: false, reason: 'discover-failed' })
  say({ stage: 'result', ok: false, reason: 'discover-failed', furthestStage: 'clone', jobDir: '/secret/path' })
  process.exit(1)
}
for (const stage of ['discover', 'install', 'launch', 'checks']) say({ stage, ok: true, reason: 'ok' })
console.log('not json')
say({ stage: 'result', ok: true, reason: 'ok', furthestStage: 'checks', jobDir: '/secret/path' })
`,
)
process.env.OAW_INTAKE_CMD = JSON.stringify([process.execPath, fake])

const { onboard, onboardStatus } = await import('../server/onboard-api.mjs')
const { getJobs, getSummary } = await import('../server/budget.mjs')
after(() => rmSync(temp, { recursive: true, force: true }))

function call(fn) {
  return new Promise((resolve, reject) => {
    Promise.resolve(fn((code, body) => resolve({ code, body }))).catch(reject)
  })
}
const start = (repo, extra = {}) =>
  call((send) =>
    onboard(
      '/api/onboard/start',
      repo,
      { repo, approved: true, maxUsd: 0.5, ...extra },
      null,
      send,
    ),
  )
const status = (id) => call((send) => onboardStatus(id, send))
async function settled(id) {
  for (let i = 0; i < 100; i++) {
    const r = await status(id)
    if (r.body.state !== 'running') return r
    await sleep(50)
  }
  throw Error('intake did not finish')
}
const job = (id) => getJobs({ limit: 500 }).find((j) => j.id === id)

test('unseen repository opens a budget job, runs the intake and closes the job', async () => {
  const r = await start('https://github.com/example/ok')
  assert.equal(r.code, 200)
  assert.equal(r.body.started, true)
  assert.match(r.body.intakeId, /^[0-9a-f]{24}$/)
  assert.match(r.body.jobId, /^[0-9a-f-]{36}$/)
  assert.equal(job(r.body.jobId).source, 'onboard')
  assert.equal(job(r.body.jobId).maxUsd, 0.5)
  const done = await settled(r.body.intakeId)
  assert.equal(done.code, 200)
  assert.equal(done.body.state, 'completed')
  assert.equal(done.body.jobId, r.body.jobId)
  assert.deepEqual(
    done.body.stages,
    ['clone', 'discover', 'install', 'launch', 'checks'].map((stage) => ({
      stage,
      status: 'passed',
    })),
  )
  assert.deepEqual(done.body.result, {
    ok: true,
    reason: 'ok',
    furthestStage: 'checks',
  })
  assert.equal(done.body.spentUsd, 0)
  const closed = job(r.body.jobId)
  assert.equal(closed.state, 'closed')
  assert.equal(closed.status, 'completed')
  const argv = JSON.parse(readFileSync(calls, 'utf8').trim().split('\n').at(-1))
  assert.equal(argv.live, null, 'never sets OAW_INTAKE_LIVE')
  assert.deepEqual(argv.args.slice(0, 3), [
    'run',
    '--repo',
    'https://github.com/example/ok',
  ])
  assert.ok(!argv.args.includes('--rev'))
  assert.ok(argv.args.includes('--live'))
  assert.equal(argv.args[argv.args.indexOf('--max-usd') + 1], '0.5')
  assert.equal(argv.args[argv.args.indexOf('--job-id') + 1], r.body.jobId)
  assert.match(
    argv.args[argv.args.indexOf('--job-dir') + 1],
    new RegExp('/runs/intake/' + r.body.intakeId + '$'),
  )
})

test('a failed intake reports the failing stage and closes the job as failed', async () => {
  const rev = 'b'.repeat(40)
  const r = await start('https://github.com/example/fail', { rev })
  assert.equal(r.code, 200)
  const done = await settled(r.body.intakeId)
  assert.equal(done.body.state, 'failed')
  assert.deepEqual(done.body.stages, [
    { stage: 'clone', status: 'passed' },
    { stage: 'discover', status: 'failed', reason: 'discover-failed' },
  ])
  assert.equal(done.body.result.reason, 'discover-failed')
  assert.ok(!('jobDir' in done.body.result))
  assert.equal(job(r.body.jobId).status, 'failed')
  const argv = JSON.parse(readFileSync(calls, 'utf8').trim().split('\n').at(-1))
  assert.equal(argv.args[argv.args.indexOf('--rev') + 1], rev)
})

test('one intake at a time, and a bad revision is refused before any job', async () => {
  const before = getJobs({ limit: 500 }).length
  assert.equal(
    (await start('https://github.com/example/ok', { rev: 'HEAD' })).code,
    400,
  )
  const a = await start('https://github.com/example/slow')
  assert.equal(a.code, 200)
  const b = await start('https://github.com/example/ok')
  assert.equal(b.code, 409)
  assert.equal(getJobs({ limit: 500 }).length, before + 1)
  assert.equal((await settled(a.body.intakeId)).body.state, 'completed')
})

test('a spending limit the budget cannot hold is refused with 402 and no job', async () => {
  // The preflight ceiling check and openJob agree, so this is the 402 a user
  // sees; openJob's own BudgetExceededError maps to 402 as well.
  const { remainingUsd } = getSummary()
  const over = await start('https://github.com/example/ok', {
    maxUsd: remainingUsd + 0.01,
  })
  assert.equal(over.code, 402)
  assert.equal(
    getJobs({ limit: 500 }).filter((j) => j.state === 'open').length,
    0,
  )
})

test('gates are unchanged: approval, address and ceiling', async () => {
  const repo = 'https://github.com/example/ok'
  const r = await call((send) =>
    onboard('/api/onboard/start', repo, { repo, maxUsd: 1 }, null, send),
  )
  assert.equal(r.code, 403)
  assert.equal((await start('file:///etc')).code, 400)
  assert.equal((await start(repo, { maxUsd: 0 })).code, 402)
  assert.equal((await start(repo, { maxUsd: 99 })).code, 402)
})

test('a reviewed local checkout keeps the manual-conversion response', async () => {
  const before = getJobs({ limit: 500 }).length
  const r = await start('kanboard')
  assert.equal(r.code, 200)
  assert.equal(r.body.started, false)
  assert.equal(r.body.status, 'approved-for-manual-conversion')
  assert.equal(r.body.plan.type, 'verified-release')
  assert.equal(getJobs({ limit: 500 }).length, before)
})

test('the real intake driver refuses live discovery until the owner enables it', async () => {
  // Gate refusal happens before any clone, so there is no network or spend.
  const saved = process.env.OAW_INTAKE_CMD
  delete process.env.OAW_INTAKE_CMD
  try {
    assert.equal(process.env.OAW_INTAKE_LIVE, undefined)
    const r = await start('https://github.com/example/ok')
    assert.equal(r.code, 200)
    const done = await settled(r.body.intakeId)
    assert.equal(done.body.state, 'failed')
    assert.deepEqual(done.body.stages, [])
    assert.deepEqual(done.body.result, {
      ok: false,
      reason: 'live-refused:not-enabled',
      furthestStage: null,
    })
    assert.equal(done.body.spentUsd, 0)
    assert.equal(job(r.body.jobId).status, 'failed')
    assert.equal(
      existsSync(
        fileURLToPath(
          new URL('../runs/intake/' + r.body.intakeId, import.meta.url),
        ),
      ),
      false,
    )
  } finally {
    process.env.OAW_INTAKE_CMD = saved
  }
})

test('status refuses unknown and malformed ids', async () => {
  for (const id of [
    '0'.repeat(24),
    '../../etc',
    'ABCDEF0123456789abcdef01',
    '',
    null,
  ])
    assert.equal((await status(id)).code, 404)
})
