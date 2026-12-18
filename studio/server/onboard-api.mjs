import { setImmediate } from 'node:timers/promises'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, realpathSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import {
  BudgetExceededError,
  closeJob,
  getJobs,
  getSummary,
  openJob,
} from './budget.mjs'
import { getSettings } from './admin.mjs'
import { profiles, inspect } from './portfolio-store.mjs'

function repository(repo) {
  if (typeof repo !== 'string') return null
  const github =
    /^https:\/\/github\.com\/[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d_.-]{1,100}$/i.test(
      repo,
    ) && !['.', '..'].includes(basename(repo))
  const p = profiles.find((p) =>
    github
      ? p.repository.toLowerCase() === repo.toLowerCase()
      : [p.key, basename(p.checkout), p.checkout].includes(repo),
  )
  if (
    p &&
    existsSync(p.checkout) &&
    realpathSync(p.checkout) === resolve('sources', basename(p.checkout))
  )
    return { repo: p.repository, profile: p }
  return github ? { repo } : null
}
function details(p) {
  if (!p) return { stack: null, license: null }
  const licensePath = p.checkout + '/LICENSE'
  const text =
    existsSync(licensePath) &&
    realpathSync(licensePath) === resolve(licensePath)
      ? readFileSync(licensePath, 'utf8')
      : ''
  const revision = execFileSync(
    'git',
    ['-C', p.checkout, 'rev-parse', 'HEAD'],
    { encoding: 'utf8', timeout: 2000 },
  ).trim()
  const stack =
    [
      ['composer.json', 'php'],
      ['setup.py', 'python'],
      ['pyproject.toml', 'python'],
      ['package.json', 'node'],
    ].find(([file]) => existsSync(p.checkout + '/' + file))?.[1] ?? p.runtime
  return {
    stack,
    revision,
    license: /MIT License/i.test(text)
      ? 'MIT'
      : /Apache License\s+Version 2\.0/.test(text)
        ? 'Apache-2.0'
        : null,
  }
}
const studio = fileURLToPath(new URL('../', import.meta.url))
const INTAKE_ID = /^[0-9a-f]{24}$/
const STAGES = ['clone', 'discover', 'install', 'launch', 'checks']
const REASON = /^[a-z][a-z\d:-]{0,63}$/
// Under the budget job's two-hour lifetime, so its ceiling outlives the run.
const INTAKE_LIMIT_MS = 100 * 60000
const intakes = new Map()
let running = null
// SIGTERM lets the intake driver remove its sandbox containers itself.
process.once('exit', () => running?.child.kill('SIGTERM'))

// The intake driver runs unseen code only inside its sandbox. Tests may swap
// the command, and only under the node test runner.
function intakeCommand() {
  const raw = process.env.NODE_TEST_CONTEXT && process.env.OAW_INTAKE_CMD
  if (!raw) return ['python3', resolve(studio, 'conversion/intake.py')]
  const argv = JSON.parse(raw)
  if (
    !Array.isArray(argv) ||
    !argv.length ||
    !argv.every((a) => typeof a === 'string' && a)
  )
    throw Error('Invalid OAW_INTAKE_CMD')
  return argv
}
const reason = (r) => (typeof r === 'string' && REASON.test(r) ? r : 'unknown')
function record(intake, line) {
  let ev
  try {
    ev = JSON.parse(line)
  } catch {
    return
  }
  if (!ev || typeof ev !== 'object') return
  if (
    STAGES.includes(ev.stage) &&
    !intake.stages.some((s) => s.stage === ev.stage)
  )
    intake.stages.push({
      stage: ev.stage,
      status: ev.ok === true ? 'passed' : 'failed',
      ...(ev.ok !== true && { reason: reason(ev.reason) }),
    })
  else if (ev.stage === 'result')
    intake.result = {
      ok: ev.ok === true,
      reason: reason(ev.reason),
      furthestStage: STAGES.includes(ev.furthestStage)
        ? ev.furthestStage
        : null,
    }
}
function startIntake(repo, body, send) {
  const rev = body.rev ?? null
  if (rev !== null && !(typeof rev === 'string' && /^[0-9a-f]{40}$/.test(rev)))
    return send(400, { error: 'Expected a 40-character lowercase commit id' })
  if (running)
    return send(409, { error: 'Another conversion is already running' })
  const argv = intakeCommand()
  const intakeId = randomBytes(12).toString('hex')
  let jobId
  try {
    jobId = openJob({
      source: 'onboard',
      maxUsd: body.maxUsd,
      meta: { repo, rev, intakeId },
    })
  } catch (e) {
    if (e instanceof BudgetExceededError)
      return send(402, {
        error: 'The remaining budget cannot hold this spending limit',
      })
    throw e
  }
  const intake = { jobId, repo, state: 'running', stages: [], result: null }
  let child
  try {
    child = spawn(
      argv[0],
      [
        ...argv.slice(1),
        'run',
        '--repo',
        repo,
        ...(rev ? ['--rev', rev] : []),
        '--job-dir',
        resolve(studio, 'runs/intake', intakeId),
        '--live',
        '--max-usd',
        String(body.maxUsd),
        '--job-id',
        jobId,
      ],
      { cwd: studio, stdio: ['ignore', 'pipe', 'ignore'] },
    )
  } catch (e) {
    closeJob(jobId, 'failed')
    throw e
  }
  running = { intakeId, child }
  intakes.set(intakeId, intake)
  for (const old of [...intakes.keys()].slice(0, -50)) intakes.delete(old)
  createInterface({ input: child.stdout }).on('line', (l) => record(intake, l))
  const timer = setTimeout(() => {
    child.kill('SIGTERM')
    setTimeout(() => child.kill('SIGKILL'), 60000).unref()
  }, INTAKE_LIMIT_MS)
  timer.unref()
  let ended = false
  function end(code) {
    if (ended) return
    ended = true
    clearTimeout(timer)
    intake.state = code === 0 && intake.result?.ok ? 'completed' : 'failed'
    if (!intake.result)
      intake.result = {
        ok: false,
        reason: 'intake-error',
        furthestStage: null,
      }
    if (running?.intakeId === intakeId) running = null
    try {
      closeJob(jobId, intake.state)
    } catch {
      // Ledger busy: the job expires at its TTL and frees its headroom then.
    }
  }
  child.on('error', () => end(null))
  child.on('close', (code) => end(code))
  return send(200, {
    started: true,
    jobId,
    intakeId,
    repo,
    maxUsd: body.maxUsd,
  })
}
// GET /api/onboard/status/<intakeId>. spentUsd is the budget job's used
// amount: settled cost plus requests still in flight.
export function onboardStatus(intakeId, send) {
  const intake =
    typeof intakeId === 'string' && INTAKE_ID.test(intakeId)
      ? intakes.get(intakeId)
      : null
  if (!intake) return send(404, { error: 'Unknown conversion' })
  const job = getJobs({ limit: 500 }).find((j) => j.id === intake.jobId)
  return send(200, {
    intakeId,
    jobId: intake.jobId,
    state: intake.state,
    stages: intake.stages.map((s) => ({ ...s })),
    spentUsd: job?.usedUsd ?? 0,
    ...(intake.result && { result: { ...intake.result } }),
  })
}
export async function onboard(path, repo, body, res, send) {
  const start = path === '/api/onboard/start'
  if (
    start &&
    (body?.approved !== true || getSettings().liveInferenceEnabled !== true)
  )
    return send(403, { error: 'Explicit approval and live inference required' })
  const target = repository(repo)
  if (!target)
    return send(400, {
      error: 'Expected a GitHub HTTPS repository or reviewed checkout key',
    })
  const streaming = path === '/api/onboard/dry-run'
  if (streaming)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'X-Accel-Buffering': 'no',
    })
  async function stage(stage, data) {
    if (streaming)
      res.write(
        'event: stage\ndata: ' + JSON.stringify({ stage, ...data }) + '\n\n',
      )
    if (streaming) await setImmediate()
  }
  const p = target.profile
  const result = { repo: target.repo, local: Boolean(p) }
  await stage('Validate repository', result)
  Object.assign(result, details(p))
  await stage('Inspect stack & license', result)
  const { capUsd, remainingUsd, reservedUsd, spentUsd } = getSummary()
  Object.assign(result, {
    budget: { capUsd, remainingUsd, reservedUsd, spentUsd },
    costCeilingUsd: remainingUsd,
    dryRunCostUsd: 0,
  })
  await stage('Verify Spend Governor ceiling', result)
  if (
    start &&
    (!Number.isFinite(body.maxUsd) ||
      body.maxUsd <= 0 ||
      body.maxUsd > remainingUsd)
  )
    return send(402, { error: 'Invalid or excessive spending ceiling' })
  // A repository without a reviewed local profile never runs on this host:
  // the intake driver clones it and runs it only inside its sandbox.
  if (start && !p) return startIntake(target.repo, body, send)
  const reviewed =
    p && result.revision === p.revision && result.stack === p.runtime
  result.plan = reviewed
    ? { type: 'verified-release', digest: inspect(p.key).governance.digest }
    : { type: 'recipe-review', requiresReviewedCheckout: true }
  await stage('Evaluate existing release or recipe plan', result.plan)
  result.eligible = Boolean(reviewed) && remainingUsd > 0
  if (streaming) {
    await stage('Ready for approved conversion', result)
    return res.end()
  }
  if (start && !result.eligible)
    return send(403, { error: 'Reviewed local checkout required' })
  return send(
    200,
    start
      ? {
          ...result,
          maxUsd: body.maxUsd,
          started: false,
          status: 'approved-for-manual-conversion',
        }
      : result,
  )
}
