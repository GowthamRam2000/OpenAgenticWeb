import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { activeDir } from './governance.mjs'
import { verify } from './acceptance.mjs'
import { assemble, profile, snapshot, read, hash, json } from './project.mjs'
import { getSummary } from './budget.mjs'

const report = 'reports/drift-repair.json'
const template = 'public/index.html'
function diff(name, before, after) {
  const result = spawnSync(
    'diff',
    ['-u', '-L', 'a/' + name, '-L', 'b/' + name, before, after],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 1)
  return result.stdout
}
function patch(cwd, input) {
  execFileSync('git', ['apply', '--no-index', '-'], {
    cwd,
    input,
    env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(cwd, '..') },
  })
}
function repair(work, dir, upstreamDiff, broken) {
  snapshot(work + '/source')
  patch(work + '/source', upstreamDiff)
  writeFileSync(work + '/upstream.diff', upstreamDiff)
  writeFileSync(work + '/failure.json', JSON.stringify(broken))
  copyFileSync(dir + '/tools.js', work + '/tools.js')
  const before = getSummary()
  const cap = Math.min(2.505587, before.spentUsd + 1.25, before.capUsd)
  assert(!before.reservedUsd && before.spentUsd < cap)
  const started = performance.now()
  const usage = JSON.parse(
    execFileSync(
      resolve('../.venv/bin/python'),
      ['conversion/repair.py', work],
      {
        env: { ...process.env, OAW_BUDGET_CAP_USD: String(cap) },
        encoding: 'utf8',
      },
    ),
  )
  const repairSeconds = (performance.now() - started) / 1000
  const after = getSummary()
  assert(!after.reservedUsd && after.spentUsd <= cap)
  const db = new DatabaseSync('runs/budget.sqlite', { readOnly: true })
  let entries
  try {
    entries = db
      .prepare(
        "SELECT id,source,deployment,state,status,inputTokens,cachedInputTokens,outputTokens,cost FROM reservations WHERE json_extract(meta,'$.job')=? AND state='settled'",
      )
      .all(work.split('/').at(-1))
  } finally {
    db.close()
  }
  assert(
    entries.length &&
      entries.every(
        (e) =>
          e.source === 'paced' &&
          e.deployment === 'oaw-sol' &&
          e.status === 'completed',
      ),
  )
  const sum = (k) => entries.reduce((n, e) => n + e[k], 0)
  const costUsd = sum('cost') / 1e8
  assert.equal(
    Math.round((after.spentUsd - before.spentUsd) * 1e8),
    sum('cost'),
  )
  const repairDiff = diff('tools.js', dir + '/tools.js', work + '/tools.js')
  return {
    repairSeconds,
    repairDiff,
    inputTokens: sum('inputTokens'),
    cachedInputTokens: sum('cachedInputTokens'),
    outputTokens: sum('outputTokens'),
    costUsd,
    usage,
    ledger: {
      beforeUsd: before.spentUsd,
      afterUsd: after.spentUsd,
      reservedUsd: after.reservedUsd,
      entries,
    },
  }
}

async function stage(dir, state, upstreamDiff, expectBroken = false) {
  const folder = dir + '/app'
  let database
  const digest = () => hash(readFileSync(database))
  let prior
  const denials = {}
  try {
    const result = await verify(dir, state, {
      folder,
      denials,
      mutate(path) {
        if (upstreamDiff) patch(path, upstreamDiff)
      },
      start(app) {
        database = folder + '/' + app.recipe.database
        prior = digest()
      },
    })
    const unchangedState = prior === digest()
    assert(unchangedState)
    assert.equal(Object.keys(denials).length > 0, expectBroken)
    return {
      chrome: result.chrome,
      passed: Object.keys(result.evidence).length,
      evidence: result.evidence,
      denials,
      checks: result.checks,
      unchangedState,
      databaseSha256: prior,
      manualFallback: result.checks.includes(
        'Manual navigation without WebMCP',
      ),
    }
  } finally {
    for (const path of [folder, folder + '-original'])
      rmSync(path, { recursive: true, force: true })
  }
}

export async function runDrift(live = false) {
  const release = activeDir(profile)
  const active = json(release + '/state.json')
  assert(
    active.verified &&
      active.title === 'RetailCheck' &&
      active.revision === profile.revision,
  )
  assert.equal(hash(read(release + '/conversion.patch')), active.digest)
  const saved = live ? null : json(report)
  if (saved) assert.equal(saved.originalPatchSha256, active.digest)
  const dir = mkdtempSync('runs/drift-')
  const work = live ? mkdtempSync('../benchmark/sol/private/repair-') : null
  try {
    for (const file of [
      'run.json',
      'recipe.json',
      'manifest.json',
      'tools.js',
      'conversion.patch',
    ])
      copyFileSync(release + '/' + file, dir + '/' + file)
    const baseline = await stage(dir, active)
    const original = profile.checkout + '/' + template
    writeFileSync(
      dir + '/changed.html',
      read(original).replace(
        'class="card bill-summary"',
        'class="card checkout-totals"',
      ),
    )
    const upstreamDiff =
      saved?.upstreamDiff ?? diff(template, original, dir + '/changed.html')
    const start = performance.now()
    const broken = await stage(dir, active, upstreamDiff, true)
    const detectMs = performance.now() - start
    if (saved) assert.deepEqual(broken.denials, saved.stages.broken.denials)
    const fix = saved ?? repair(work, dir, upstreamDiff, broken)
    patch(dir, fix.repairDiff)
    const state = assemble(dir, true, dir)
    if (saved) assert.equal(state.digest, saved.repairedPatchSha256)
    const repaired = await stage(dir, state, upstreamDiff)
    assert.equal(repaired.passed, baseline.passed)
    const proof = {
      app: active.title,
      revision: active.revision,
      originalPatchSha256: active.digest,
      repairedPatchSha256: state.digest,
      upstreamDiff,
      baselinePassed: baseline.passed,
      repairedPassed: repaired.passed,
      unchangedState: repaired.unchangedState,
      detectMs,
      mttrSeconds: (performance.now() - start - detectMs) / 1000,
      stages: { baseline, broken, repaired },
    }
    if (live)
      writeFileSync(
        report,
        JSON.stringify(
          { ...proof, ...fix, at: new Date().toISOString() },
          null,
          2,
        ) + '\n',
      )
    return proof
  } finally {
    for (const path of [dir, work].filter(Boolean))
      rmSync(path, { recursive: true, force: true })
  }
}
if (import.meta.main)
  console.log(JSON.stringify(await runDrift(process.argv[2] === '--repair')))
