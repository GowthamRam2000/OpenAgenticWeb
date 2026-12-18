import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { json } from '../server/project.mjs'
import { measureUplift } from '../server/geo-uplift.mjs'
import { getSummary } from '../server/budget.mjs'

const drift = json('reports/drift-repair.json')
const uplift = json('reports/geo-uplift.json')
function verifyStages(proof) {
  const { baseline, broken, repaired } = proof.stages
  assert.equal(baseline.passed, 6)
  assert.equal(broken.passed, 5)
  assert.deepEqual(broken.denials, {
    read_bill_summary: {
      ok: false,
      reason: 'The billing totals are not visible.',
    },
  })
  assert.deepEqual(repaired.evidence, baseline.evidence)
  assert.equal(proof.baselinePassed, proof.repairedPassed)
  assert.equal(repaired.passed, baseline.passed)
  assert(proof.detectMs > 0 && proof.unchangedState)
  for (const stage of [baseline, broken, repaired]) {
    assert(stage.unchangedState && stage.manualFallback)
    assert.match(stage.databaseSha256, /^[a-f0-9]{64}$/)
    for (const check of [
      'Off-screen tools declined',
      'Existing user input preserved',
      'No submission or navigation during tool calls',
    ])
      assert(stage.checks.includes(check))
  }
}
test('Codex repair reconciles against settled relay requests', () => {
  verifyStages(drift)
  assert(drift.mttrSeconds >= drift.repairSeconds && drift.repairSeconds > 0)
  assert.match(
    drift.repairDiff,
    /^--- a\/tools.js\n\+\+\+ b\/tools.js\n@@ .*\n[\s\S]*\n-[^\n]+\n\+[^\n]+/,
  )
  assert.notEqual(drift.originalPatchSha256, drift.repairedPatchSha256)
  const db = new DatabaseSync('runs/budget.sqlite', { readOnly: true })
  const { entries, beforeUsd, afterUsd, reservedUsd } = drift.ledger
  try {
    assert(entries.length > 0)
    const lookup = db.prepare(
      'SELECT id,source,deployment,state,status,inputTokens,cachedInputTokens,outputTokens,cost FROM reservations WHERE id=?',
    )
    for (const row of entries) {
      assert.deepEqual({ ...lookup.get(row.id) }, row)
      assert.equal(row.source, 'paced')
      assert.equal(row.deployment, 'oaw-sol')
      assert.equal(row.state, 'settled')
      assert.equal(row.status, 'completed')
    }
  } finally {
    db.close()
  }
  const sum = (k) => entries.reduce((n, e) => n + e[k], 0)
  for (const k of ['inputTokens', 'cachedInputTokens', 'outputTokens'])
    assert.equal(sum(k), drift[k])
  assert.equal(drift.costUsd, sum('cost') / 1e8)
  assert.equal(Math.round((afterUsd - beforeUsd) * 1e8), sum('cost'))
  assert(
    drift.costUsd > 0 &&
      drift.costUsd <= 1.25 &&
      afterUsd <= 2.51 &&
      reservedUsd === 0,
  )
})
test('fresh overlays reproduce each check and preserve Kanboard containment', async () => {
  const live = await measureUplift()
  assert.deepEqual(live.summary, uplift.summary)
  for (const [i, app] of live.apps.entries()) {
    const saved = uplift.apps[i]
    assert.deepEqual(app.before.checks, saved.before.checks)
    if (app.app === 'Kanboard') {
      assert(!app.overlay && app.markersChecked > 0)
      assert.deepEqual(app.before.protection, {
        authBoundary: true,
        noindex: true,
        guarded: true,
        recordIndicators: false,
      })
    } else {
      assert.equal(
        app.before.score,
        { Datasette: 34, RetailCheck: 40 }[app.app],
      )
      assert(app.after.score >= 88 && app.after.band === 'Agent-ready')
      assert.deepEqual(app.after.checks, saved.after.checks)
    }
  }
})
test('evidence APIs and live zero-spend Chrome replay', async (t) => {
  const tmp = mkdtempSync('runs/replay-test-')
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  const origin = 'http://127.0.0.1:' + port
  const server = spawn(process.execPath, ['server/server.mjs'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env,
      OAW_PORT: String(port),
      OAW_PROJECT: 'projects/kanboard.json',
      OAW_ADMIN_SETTINGS: tmp + '/settings.json',
    },
  })
  t.after(async () => {
    if (server.exitCode === null) {
      server.kill()
      await once(server, 'exit')
    }
    rmSync(tmp, { recursive: true, force: true })
  })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Studio failed to start')
    }),
  ])
  async function api(path, options) {
    const response = await fetch(origin + '/api/' + path, options)
    assert.equal(response.status, 200, path)
    return response.json()
  }
  assert.deepEqual(await api('drift'), drift)
  assert.deepEqual(await api('readiness/uplift'), uplift)
  assert.deepEqual((await api('portfolio')).uplift, uplift.summary)
  const before = getSummary()
  const replay = await api('drift/verify', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  })
  verifyStages(replay)
  for (const key of [
    'originalPatchSha256',
    'repairedPatchSha256',
    'upstreamDiff',
  ])
    assert.equal(replay[key], drift[key])
  assert.equal(getSummary().spentUsd, before.spentUsd)
})
