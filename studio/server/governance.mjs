import { readinessSummary } from '../src/readiness.js'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { releases } from './releases.mjs'
import { createHash } from 'node:crypto'
const read = (path) => readFileSync(path, 'utf8')
const json = (path) => JSON.parse(read(path))
const hash = (value) => createHash('sha256').update(value).digest('hex')

function coverage(caps) {
  const counts = { read: 0, draft: 0, manual: 0 }
  for (const c of caps) {
    assert(Object.hasOwn(counts, c.effect))
    counts[c.effect]++
  }
  return { ...counts, enabled: counts.read + counts.draft, total: caps.length }
}
function checked(dir, revision) {
  const state = json(dir + '/state.json')
  assert(state.verified && state.revision === revision)
  assert.equal(state.digest, hash(read(dir + '/conversion.patch')))
  assert.deepEqual(
    state.capabilities,
    json(dir + '/manifest.json').capabilities,
  )
  return state
}
function license(profile) {
  const file = profile.checkout + '/LICENSE'
  if (!existsSync(file)) return null
  const text = read(file)
  if (/MIT License/i.test(text.slice(0, 80))) return 'MIT'
  if (/Apache License\s+Version 2\.0/.test(text)) return 'Apache-2.0'
  return null
}
export function activeDir(p) {
  const pointer = 'runs/' + p.revision + '.active'
  const dir = existsSync(pointer) && read(pointer)
  return /^runs\/\d+$/.test(dir) ? dir : p.release
}
export function governance(p, dir = activeDir(p)) {
  const state = checked(dir, p.revision)
  const { title, digest, revision, checks, capabilities } = state
  const base = join(dirname(p.release) + '-baseline', basename(p.release))
  const prior = existsSync(base) ? checked(base, p.revision) : null
  const baseline = prior ? coverage(prior.capabilities) : null,
    active = coverage(capabilities)
  const enabled = capabilities
    .filter((c) => c.effect !== 'manual')
    .map((c) => c.name)
  const evidence = (file) => {
    let path = dir + '/' + file
    if (
      !existsSync(path) &&
      dir !== p.release &&
      json(p.release + '/state.json').digest === digest
    )
      path = p.release + '/' + file
    if (!existsSync(path)) return null
    const result = json(path)
    assert.equal(result.digest, digest)
    return result
  }
  const trial = evidence('trial-report.json'),
    benchmarks = evidence('benchmarks.json')
  let trials = null
  if (trial?.tasks) {
    const {
      tasks,
      attempted,
      verified,
      failed,
      totalCostUsd,
      costPerVerifiedTaskUsd,
    } = trial
    assert.deepEqual(
      tasks.map((t) => t.name),
      enabled.slice(0, tasks.length),
    )
    assert.equal(attempted, tasks.length)
    assert.equal(verified, tasks.filter((t) => t.status === 'verified').length)
    assert.equal(failed, attempted - verified)
    assert.equal(
      totalCostUsd,
      tasks.reduce((n, t) => n + Math.round(t.costUsd * 1e8), 0) / 1e8,
    )
    assert.equal(
      costPerVerifiedTaskUsd,
      verified ? totalCostUsd / verified : null,
    )
    trials = {
      attempted,
      verified,
      failed,
      totalCostUsd,
      costPerVerifiedTaskUsd,
      deployment: trial.activeDeployment,
    }
  }
  if (benchmarks)
    assert.deepEqual(
      benchmarks.capabilities.map((c) => c.name),
      enabled,
    )
  const negativeChecks = checks.filter((s) =>
    /denied|declined|preserv/i.test(s),
  )
  const rollbackReady = releases(p)
    .list(digest)
    .some((v) => !v.active && (!prior || v.digest === prior.digest))
  return {
    benchmarks,
    governance: {
      title,
      runtime: p.runtime,
      revision,
      digest,
      license: license(p),
      baselineDigest: prior?.digest ?? null,
      rollbackReady,
      baseline,
      active,
      enabledDelta: active.enabled - (baseline?.enabled ?? 0),
      trials,
      browserChecksPassed: checks.length,
      checks,
      negativeChecks,
      negativeCheckCount: negativeChecks.length,
      rbac: checks.some((s) => /member denied/i.test(s))
        ? 'denial verified'
        : 'not demonstrated',
      zeroMutation: benchmarks?.allMeasurementsUnchanged ?? null,
      manualFallback: checks.includes('Manual navigation without WebMCP'),
    },
  }
}

export function releaseReadiness(p, dir, digest) {
  for (const folder of new Set([dir, p.release])) {
    const path = folder + '/readiness.json'
    if (existsSync(path)) {
      const report = json(path)
      if (report.digest === digest) return report
    }
  }
  return null
}

export function payloadBytes(benchmarks) {
  if (!benchmarks) return null
  let raw = 0,
    structured = 0
  for (const c of benchmarks.capabilities) {
    raw += c.rawHtmlBytes
    structured += c.webmcpCatalogBytes + c.webmcpResponseBytes
  }
  return { raw, structured }
}

export function portfolio() {
  let rawBytes = 0,
    structuredBytes = 0
  const apps = readdirSync('projects')
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const p = json('projects/' + f)
      const { benchmarks: b, governance: g } = governance(p)
      const bytes = payloadBytes(b)
      rawBytes += bytes?.raw ?? 0
      structuredBytes += bytes?.structured ?? 0
      return {
        bytes,
        ...g,
        readiness: readinessSummary(
          releaseReadiness(p, activeDir(p), g.digest),
        ),
        payloadReductionPct: b?.payloadReductionPct ?? null,
        tokenReductionRatio: b?.tokenReductionRatio ?? null,
        scenario: b?.scenario ?? null,
      }
    })
  const sum = (fn) => apps.reduce((n, a) => n + (fn(a) ?? 0), 0)
  const attempted = sum((a) => a.trials?.attempted),
    verified = sum((a) => a.trials?.verified)
  const totalCostUsd =
    sum((a) => Math.round((a.trials?.totalCostUsd ?? 0) * 1e8)) / 1e8
  const manualSteps = sum((a) => a.scenario?.manualSteps),
    agentSteps = sum((a) => a.scenario?.agentSteps)
  return {
    apps,
    totals: {
      apps: apps.length,
      payloadReductionPct: rawBytes
        ? (100 * (rawBytes - structuredBytes)) / rawBytes
        : null,
      verifiedScenarios: sum((a) => Number(a.scenario?.verified === true)),
      baselineEnabled: sum((a) => a.baseline?.enabled),
      baselineTotal: sum((a) => a.baseline?.total),
      activeEnabled: sum((a) => a.active.enabled),
      activeTotal: sum((a) => a.active.total),
      enabledDelta: sum((a) => a.enabledDelta),
      attempted,
      verified,
      failed: attempted - verified,
      totalCostUsd,
      costPerVerifiedTaskUsd: verified ? totalCostUsd / verified : null,
      manualSteps,
      agentSteps,
      stepsEliminated: manualSteps - agentSteps,
      agentToolCalls: sum((a) => a.scenario?.agentToolCalls),
      browserChecksPassed: sum((a) => a.browserChecksPassed),
      rollbackReady: sum((a) => Number(a.rollbackReady)),
    },
  }
}
