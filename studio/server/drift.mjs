import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { activeDir } from './governance.mjs'
import { verify } from './acceptance.mjs'
import {
  assemble,
  profile,
  snapshot,
  launch,
  read,
  hash,
  json,
} from './project.mjs'
import { prepare } from './runtime.mjs'
import { visit } from './recipe-checks.mjs'
import { signIn } from './session.mjs'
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
function patch(cwd, input, reverse = false, check = false) {
  execFileSync(
    'git',
    [
      'apply',
      '--no-index',
      ...(reverse ? ['-R'] : []),
      ...(check ? ['--check'] : []),
      '-',
    ],
    {
      cwd,
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120000,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(cwd, '..') },
    },
  )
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

// Measurement only: apply one upstream change to the pinned release and rerun the
// release checks and a plain test. Nothing here repairs, calls a model or spends.
const generated = ['python', 'node'].includes(profile.runtime)
const firstLine = (e) =>
  String(e?.message ?? e)
    .split('\n')[0]
    .slice(0, 240)
let runs = 0
const scratch = (dir) => dir + '/probe-' + ++runs

export function releaseCopy() {
  const release = activeDir(profile)
  const active = json(release + '/state.json')
  assert(active.verified && active.revision === profile.revision)
  assert.equal(hash(read(release + '/conversion.patch')), active.digest)
  const dir = mkdtempSync('runs/drift-')
  for (const file of readdirSync(release))
    if (file !== 'converted.zip' && statSync(release + '/' + file).isFile())
      copyFileSync(release + '/' + file, dir + '/' + file)
  return { release, dir, active }
}

// 'clean' when the change applies to the pinned source without fuzz; 'conflict'
// when it does not; 'timeout' when git apply runs past its two-minute cap.
export function applyCheck(diff, reverse = false) {
  const folder = mkdtempSync('runs/drift-apply-')
  rmSync(folder, { recursive: true })
  try {
    snapshot(folder)
    patch(folder, diff, reverse, true)
    return 'clean'
  } catch (e) {
    return e.code === 'ETIMEDOUT' || e.signal === 'SIGTERM'
      ? 'timeout'
      : 'conflict'
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
export const mutation =
  (diff, reverse = false) =>
  (path) =>
    patch(path, diff, reverse)
export const applies = (diff, reverse = false) =>
  applyCheck(diff, reverse) === 'clean'

function classify(message, capabilities) {
  if (/^(Launch failed|Application startup failed)/.test(message))
    return 'app did not start'
  if (/git apply|Patch was not applied/.test(message))
    return 'release patch conflict'
  return capabilities.some((c) => toolIn(message, c))
    ? 'tool failure'
    : 'unclassified'
}
const toolIn = (message, c) =>
  new RegExp('(^|[^a-z0-9_])' + c.name + '([^a-z0-9_]|$)').test(message) ||
  message.startsWith(c.label + ' ')

// Release jobs: the full acceptance check with tool denials recorded, not asserted.
export async function toolCheck(dir, state, mutate) {
  const folder = scratch(dir)
  const denials = {}
  const started = performance.now()
  try {
    const result = await verify(dir, state, {
      folder,
      denials,
      mutate,
      start() {},
    })
    return {
      ok: !Object.keys(denials).length,
      passed: Object.keys(result.evidence).length,
      broken: Object.keys(denials).sort(),
      denials,
      ms: performance.now() - started,
    }
  } catch (e) {
    const error = firstLine(e)
    const enabled = state.capabilities.filter((c) => c.effect !== 'manual')
    return {
      ok: false,
      // Kanboard's acceptance stops at the first failed tool, so only that one is named.
      broken: [
        ...new Set([
          ...Object.keys(denials),
          ...enabled.filter((c) => toolIn(error, c)).map((c) => c.name),
        ]),
      ].sort(),
      denials,
      error,
      failure: Object.keys(denials).length
        ? 'tool failure'
        : classify(error, enabled),
      ms: performance.now() - started,
    }
  } finally {
    for (const path of [folder, folder + '-original'])
      rmSync(path, { recursive: true, force: true })
  }
}

const fill = (value, record) =>
  value.replace(/\{titles\.(\d+)\}/g, (_, i) => record.titles[Number(i)])

// The substitute test: what a plain generated end-to-end test catches on the
// unconverted application. It loads each recorded screen, waits for the recorded
// ready selector, and checks the recorded text and fields, with no WebMCP.
export async function plainCheck(dir, mutate) {
  const folder = scratch(dir)
  const failures = []
  const started = performance.now()
  let app, browser
  try {
    snapshot(folder)
    mutate(folder)
    let record
    try {
      if (generated) app = await prepare(folder, dir)
      else {
        app = await launch(folder)
        const { seed } = await import('../' + profile.acceptance)
        record = seed(folder, true)
      }
    } catch (e) {
      failures.push('launch: ' + firstLine(e))
      return { ok: false, failures, ms: performance.now() - started }
    }
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await (await browser.newContext()).newPage()
    page.setDefaultTimeout(6000)
    const origin = new URL(app.url).origin
    await page.route('**/*', (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    )
    page.on('pageerror', (e) => failures.push('page error: ' + firstLine(e)))
    page.on('response', (r) => {
      if (r.request().isNavigationRequest() && r.status() >= 400)
        failures.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname)
    })
    const step = async (name, run) => {
      try {
        await run()
      } catch (e) {
        failures.push(name + ': ' + firstLine(e))
      }
    }
    const shows = async (expected) => {
      const text = await page.locator('body').innerText()
      assert(text.includes(expected), 'missing text ' + expected)
    }
    if (generated)
      for (const check of app.recipe.checks)
        await step(check.name, async () => {
          await visit(page, app, check)
          // A draft check's text is the value to type, not something on screen.
          if (check.field) assert(await page.locator(check.field).isVisible())
          else await shows(check.contains.replaceAll('{token}', app.token))
        })
    else {
      const { exerciseManual } = await import('../' + profile.acceptance)
      await step('sign in and board', async () => {
        await signIn(page, app.url)
        await exerciseManual(page, record)
      })
      if (!failures.length)
        for (const s of profile.scenario)
          await step(s.name ?? s.click ?? s.clickText ?? 'back', async () => {
            if (s.click) await page.locator(s.click).first().click()
            if (s.clickText)
              await page
                .getByText(fill(s.clickText, record), { exact: true })
                .first()
                .click()
            if (s.back) await page.goBack()
            if (s.ready) await page.locator(s.ready).first().waitFor()
            for (const text of s.read ?? []) await shows(fill(text, record))
            if (s.field) assert(await page.locator(s.field).isVisible())
          })
    }
    return { ok: !failures.length, failures, ms: performance.now() - started }
  } finally {
    await browser?.close()
    app?.child.kill()
    rmSync(folder, { recursive: true, force: true })
  }
}

// One upstream change against the pinned release: does it apply, do release jobs
// still pass, and would a plain test have noticed?
export async function replayChange(diff, { reverse = false, copy } = {}) {
  const own = !copy
  const { dir, active } = copy ?? releaseCopy()
  try {
    const apply = applyCheck(diff, reverse)
    if (apply !== 'clean') return { applied: false, apply }
    const mutate = mutation(diff, reverse)
    const tools = await toolCheck(dir, active, mutate)
    const plain = await plainCheck(dir, mutate)
    return { applied: true, tools, plain }
  } finally {
    if (own) rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [mode, file, flag] = process.argv.slice(2)
  if (mode === '--replay')
    console.log(
      JSON.stringify(
        await replayChange(readFileSync(file, 'utf8'), {
          reverse: flag === '--reverse',
        }),
      ),
    )
  else console.log(JSON.stringify(await runDrift(mode === '--repair')))
}
