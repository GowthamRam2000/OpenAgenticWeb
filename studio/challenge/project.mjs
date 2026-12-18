import { readFileSync, existsSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

export function project(state, report, patch) {
  const digest = createHash('sha256').update(patch).digest('hex')
  assert.equal(state.digest, digest)
  assert.equal(report.digest, digest)
  assert.equal(state.title, report.title)
  const rows = new Map(report.workflows.map((w) => [w.label, w]))
  assert.equal(rows.size, report.workflows.length)
  const workflows = state.capabilities.map(({ label, effect }) => {
    assert(['manual', 'read', 'draft'].includes(effect))
    const w = rows.get(label)
    if (effect === 'manual') {
      assert(!w)
      return { label, effect, goals: 0, verified: 0 }
    }
    assert.equal(w?.effect, effect)
    rows.delete(label)
    const { goals, verified } = w
    assert(
      [goals, verified].every((n) => Number.isSafeInteger(n) && n >= 0) &&
        verified <= goals,
    )
    return { label, effect, goals, verified }
  })
  assert.equal(rows.size, 0)
  for (const key of ['goals', 'verified'])
    assert.equal(
      workflows.reduce((n, w) => n + w[key], 0),
      report.agent[key],
    )
  return { title: state.title, digest, workflows }
}

const json = (p) => JSON.parse(readFileSync(p))
export function releases() {
  const pins = json('reports/baseline-checksums.json')
  const apps = readdirSync('releases').map((dir) => {
    const root = 'releases/' + dir + '/'
    const state = json(root + 'state.json'),
      trial = json(root + 'trial-report.json'),
      benchmark = json(root + 'benchmarks.json'),
      readiness = json(root + 'readiness.json')
    const app = project(state, trial, readFileSync(root + 'conversion.patch'))
    assert.deepEqual(
      state.capabilities,
      json(root + 'manifest.json').capabilities,
    )
    assert.match(state.revision, /^[a-f0-9]{40}$/)
    const verified = state.capabilities
      .filter((c) => c.effect !== 'manual')
      .map((c) => c.name)
      .sort()
    assert.deepEqual(Object.keys(state.evidence).sort(), verified)
    assert.deepEqual(readiness.verifiedCapabilities.slice().sort(), verified)
    assert.deepEqual(benchmark.capabilities.map((c) => c.name).sort(), verified)
    assert.equal(trial.verified, trial.agent.verified)
    assert.equal(trial.attempted, trial.agent.goals)
    assert(
      state.verified &&
        benchmark.allMeasurementsUnchanged &&
        benchmark.scenario.unchangedState,
    )
    for (const record of [benchmark, readiness])
      assert.equal(record.digest, app.digest)
    const base = 'releases-baseline/' + dir + '/'
    let baseline = null
    if (pins['studio/' + root + 'conversion.patch'] || existsSync(base)) {
      for (const file of [
        'state.json',
        'trial-report.json',
        'manifest.json',
        'conversion.patch',
      ])
        assert.equal(
          createHash('sha256')
            .update(readFileSync(base + file))
            .digest('hex'),
          pins['studio/' + root + file],
        )
      const old = json(base + 'trial-report.json')
      project(
        json(base + 'state.json'),
        old,
        readFileSync(base + 'conversion.patch'),
      )
      baseline = {
        verified: old.agent.verified,
        digest: old.digest,
        change: trial.agent.verified - old.agent.verified,
      }
    }
    const { manualMs, agentMs, stepsEliminated } = benchmark.scenario
    const rbac = state.checks.filter((x) => /denied/i.test(x))
    if (state.title === 'Kanboard') assert(rbac.length >= 2)
    return {
      ...app,
      revision: state.revision,
      coverage:
        app.workflows.filter((w) => w.effect !== 'manual').length +
        '/' +
        app.workflows.length,
      verified: trial.agent.verified,
      attempted: trial.agent.goals,
      baseline,
      governance: { rbac, unchanged: benchmark.allMeasurementsUnchanged },
      outcome: {
        manualMs,
        agentMs,
        stepsEliminated,
        payloadReductionPct: benchmark.payloadReductionPct,
        bytesSaved: benchmark.capabilities.reduce(
          (sum, c) =>
            sum + c.rawHtmlBytes - c.webmcpCatalogBytes - c.webmcpResponseBytes,
          0,
        ),
      },
      readiness: {
        score: readiness.score,
        scope: readiness.scope,
        actions: readiness.checks
          .filter((c) => c.pass === false)
          .map((c) => c.advice),
      },
    }
  })
  assert.deepEqual(apps.map((a) => a.title).sort(), [
    'Datasette',
    'Kanboard',
    'RetailCheck',
  ])
  return apps
}
