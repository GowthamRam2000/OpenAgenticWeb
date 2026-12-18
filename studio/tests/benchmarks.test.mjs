import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  copyFileSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { governance, portfolio } from '../server/governance.mjs'
import { json, hash, read } from '../server/project.mjs'
import { project } from '../challenge/project.mjs'

const profiles = readdirSync('projects')
  .filter((f) => f.endsWith('.json'))
  .map((f) => json('projects/' + f))
const outcomes = new DatabaseSync('runs/outcomes.sqlite', { readOnly: true })
const budget = new DatabaseSync('runs/budget.sqlite', { readOnly: true })
const counts = {
  Kanboard: [4, 12, 11, 12],
  Datasette: [3, 7, 6, 7],
  RetailCheck: [0, 0, 6, 9],
}
for (const p of profiles) {
  const d = p.release,
    state = json(d + '/state.json'),
    trial = json(d + '/trial-report.json')
  const { benchmarks: b, governance: g } = governance(p, d)
  const names = state.capabilities
    .filter((c) => c.effect !== 'manual')
    .map((c) => c.name)
  test(state.title + ' digest, coverage and browser evidence', () => {
    const digest = hash(read(d + '/conversion.patch'))
    for (const item of [state, trial, b, g]) assert.equal(item.digest, digest)
    project(state, trial, read(d + '/conversion.patch'))
    assert.deepEqual(
      [
        g.baseline?.enabled ?? 0,
        g.baseline?.total ?? 0,
        g.active.enabled,
        g.active.total,
      ],
      counts[state.title],
    )
    assert.equal(g.rollbackReady, !!g.baseline)
    assert.equal(g.enabledDelta, g.active.enabled - (g.baseline?.enabled ?? 0))
    assert.equal(g.browserChecksPassed, state.checks.length)
    assert(g.manualFallback && g.zeroMutation && g.license)
    assert.deepEqual(
      b.capabilities.map((c) => c.name),
      names,
    )
    assert.deepEqual(
      trial.tasks.map((c) => c.name),
      names,
    )
    const s = b.scenario
    assert(s.verified && s.unchangedState && s.tables.length)
    assert.equal(s.manualSteps, s.manualActions.length)
    assert.equal(s.agentSteps, s.agentActions.length)
    assert.equal(
      s.agentToolCalls,
      s.agentActions.filter((a) => a === 'tool').length,
    )
    assert.equal(s.stepsEliminated, s.manualSteps - s.agentSteps)
    assert(s.manualMs > 0 && s.agentToolMs > 0 && s.agentMs >= s.agentToolMs)
    assert.equal(s.manualTransitions, s.agentTransitions)
  })
  test(state.title + ' measured compression', () => {
    for (const c of b.capabilities) {
      const bytes = c.webmcpCatalogBytes + c.webmcpResponseBytes
      assert(
        c.visibleTextBytes > 0 &&
          c.webmcpCatalogBytes > 0 &&
          c.webmcpResponseBytes > 0,
      )
      assert.equal(c.rawTokens, Math.ceil(c.rawHtmlBytes / 4))
      assert.equal(c.structuredTokens, Math.ceil(bytes / 4))
      assert.equal(
        c.payloadReductionPct,
        (100 * (c.rawHtmlBytes - bytes)) / c.rawHtmlBytes,
      )
      assert.equal(c.tokenReductionRatio, c.rawTokens / c.structuredTokens)
      assert(c.payloadReductionPct > 0 && c.tokenReductionRatio > 1)
    }
    for (const key of ['payloadReductionPct', 'tokenReductionRatio']) {
      const seq = b.capabilities.map((c) => c[key]).sort((a, b) => a - b)
      const i = Math.floor(seq.length / 2)
      assert.equal(b[key], seq.length % 2 ? seq[i] : (seq[i - 1] + seq[i]) / 2)
    }
  })
  test(state.title + ' goals reconcile with settled Azure usage', () => {
    const rows = outcomes
      .prepare(
        "SELECT * FROM events JOIN trial_usage USING(id) WHERE release=? AND trial=? AND kind='goal' ORDER BY at",
      )
      .all(state.digest, trial.trial)
    assert.equal(rows.length, names.length)
    for (const [i, r] of rows.entries()) {
      const task = trial.tasks[i]
      for (const k of ['id', 'name', 'status', 'ms', 'reason', 'costUsd'])
        assert.equal(r[k], task[k])
      assert.deepEqual(JSON.parse(r.usage), task.usage)
      // Sequential browser trials. Allow for the rounded duration and the ledger write.
      const settled = budget
        .prepare(
          "SELECT count(*) calls,sum(cost) cost,sum(inputTokens) inputTokens,sum(cachedInputTokens) cachedInputTokens,sum(outputTokens) outputTokens FROM reservations WHERE source='trials' AND deployment=? AND state='settled' AND status='completed' AND createdAt BETWEEN ? AND ?",
        )
        .get(trial.activeDeployment, r.at - r.ms - 2, r.at)
      assert.equal(trial.activeDeployment, 'oaw-sol')
      assert.equal(trial.reasoningEffort, 'low')
      assert.equal(settled.cost / 1e8, task.costUsd)
      for (const k of ['inputTokens', 'cachedInputTokens', 'outputTokens'])
        assert.equal(settled[k], task.usage[k])
      if (task.status === 'verified') {
        assert.equal(settled.calls, 2)
        assert.equal(
          outcomes
            .prepare(
              "SELECT count(*) n FROM events WHERE release=? AND trial=? AND name=? AND kind='agent' AND status='succeeded'",
            )
            .get(state.digest, trial.trial, r.name).n,
          1,
        )
      }
    }
  })
  test(state.title + ' rejects substituted digests', (t) => {
    const tmp = mkdtempSync(join(tmpdir(), 'oaw-'))
    t.after(() => rmSync(tmp, { recursive: true, force: true }))
    for (const file of [
      'conversion.patch',
      'state.json',
      'manifest.json',
      'benchmarks.json',
      'trial-report.json',
    ])
      copyFileSync(d + '/' + file, tmp + '/' + file)
    for (const file of ['benchmarks.json', 'trial-report.json', 'state.json']) {
      writeFileSync(
        tmp + '/' + file,
        JSON.stringify({ ...json(d + '/' + file), digest: '0'.repeat(64) }),
      )
      assert.throws(() => governance(p, tmp))
      copyFileSync(d + '/' + file, tmp + '/' + file)
    }
    writeFileSync(tmp + '/conversion.patch', 'changed')
    assert.throws(() => governance(p, tmp))
  })
}
test('fleet includes all active profiles', () => {
  const { apps, totals } = portfolio()
  assert.equal(apps.length, 3)
  assert.equal(totals.activeEnabled, 23)
  assert.equal(totals.attempted, 23)
  assert.equal(totals.verified + totals.failed, totals.attempted)
  assert.equal(
    totals.costPerVerifiedTaskUsd,
    totals.totalCostUsd / totals.verified,
  )
})
