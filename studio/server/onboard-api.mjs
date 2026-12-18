import { setImmediate } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync, readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { getSummary } from './budget.mjs'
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
