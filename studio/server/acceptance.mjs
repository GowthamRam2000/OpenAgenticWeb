import { snapshotReview } from './comparison.mjs'
import { discoverability } from './discovery.mjs'
import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { writeFileSync, existsSync, readFileSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import { invokeBrowser } from './evidence.mjs'
import assert from 'node:assert/strict'
import { snapshot, launch, assemble, apply, root, profile } from './project.mjs'
import { signIn } from './session.mjs'
import { prepare } from './runtime.mjs'
const visible = async (page) =>
  (await page.locator('body').innerText()).replace(
    /\b[0-9]+(?:\.[0-9]+)?ms\b/g,
    '<duration>',
  )
const generated = ['python', 'node'].includes(profile.runtime)
const { seed, exercise, exerciseManual } = await import(
  generated ? './recipe-checks.mjs' : '../' + profile.acceptance
)
export async function verify(dir, active = null, probe = null) {
  const statePath = dir + '/state.json'
  const old = existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, 'utf8'))
    : null
  // Re-check the exact activated bytes, including older bundler output.
  const s = active ? { ...active, journeys: [], verified: null } : assemble(dir)
  if (old?.revision === s.revision)
    s.previous = snapshotReview(old) ?? old.previous ?? null
  const folder = probe?.folder ?? 'runs/check-' + randomUUID()
  snapshot(folder)
  probe?.mutate(folder)
  apply(folder, dir)
  const started = Date.now()
  const app = generated ? await prepare(folder, dir) : await launch(folder)
  let original
  let b
  try {
    const record = generated ? null : seed(folder, true)
    let baseline, before
    if (generated) {
      const pristine = folder + '-original'
      snapshot(pristine)
      probe?.mutate(pristine)
      original = await prepare(pristine, dir, app.token)
    }
    probe?.start(app)
    b = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
    })
    s.chrome = b.version()
    s.checks = []
    const p = await (await b.newContext()).newPage()
    p.setDefaultTimeout(6000)
    const cdp = await p.context().newCDPSession(p)
    const observed = new Map()
    cdp.on('WebMCP.toolsAdded', ({ tools }) =>
      tools.forEach((t) => observed.set(t.name, t)),
    )
    await cdp.send('WebMCP.enable')
    let invoking = false
    const unexpected = []
    await p.route('**/*', (r) => {
      const u = new URL(r.request().url())
      if (u.origin !== new URL(app.url).origin) {
        if (invoking) unexpected.push('external request')
        return r.abort()
      }
      if (
        invoking &&
        (r.request().method() !== 'GET' || r.request().isNavigationRequest())
      ) {
        unexpected.push(u.pathname)
        return r.abort()
      }
      return r.continue()
    })
    const enabled = s.capabilities.filter((c) => c.effect !== 'manual')
    const expected = enabled.map((c) => c.name).sort()
    assert(expected.length)
    const evidence = {}
    async function invoke(c) {
      invoking = true
      try {
        const frameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
        const reply = await invokeBrowser(
          cdp,
          { frameId, toolId: observed.get(c.name).toolId, input: c.example },
          5000,
        )
        const output =
          typeof reply.output === 'string'
            ? JSON.parse(reply.output)
            : reply.output
        return JSON.parse(output.content[0].text)
      } finally {
        invoking = false
      }
    }
    // Compare RetailCheck's live clock at the same instant in all three drift views.
    const syncClock = async (page) => {
      if (probe && profile.runtime === 'node')
        await page.clock.setFixedTime(started)
    }
    await syncClock(p)
    const landing = await p.goto(app.url)
    s.discovery = await discoverability(p, landing, !!profile.account)
    if (generated) {
      before = await b.newPage()
      await before.route('**/*', (r) =>
        new URL(r.request().url()).origin === new URL(original.url).origin
          ? r.continue()
          : r.abort(),
      )
      await syncClock(before)
      await before.goto(original.url)
      await before.locator(app.recipe.ready).first().waitFor({ timeout: 6000 })
      await p.locator(app.recipe.ready).first().waitFor()
      baseline = await visible(before)
      assert.equal(await visible(p), baseline)
      s.checks.push('Original and converted views match')
    } else {
      assert.deepEqual([...observed.keys()].sort(), expected)
      for (const c of enabled) assert.equal((await invoke(c)).ok, false)
      s.checks.push('Signed-out session denied')
      observed.clear()
      await signIn(p, app.url)
      await p.waitForLoadState('load')
    }
    assert.deepEqual([...observed.keys()].sort(), expected)
    s.checks.push('Only approved tools registered')
    await exercise({
      app,
      baseline,
      before,
      original,
      visible,
      folder,
      p,
      record,
      s,
      invoke,
      enabled,
      evidence,
      observed,
      expected,
      unexpected,
      denials: probe?.denials,
    })
    assert.deepEqual(
      [...Object.keys(evidence), ...Object.keys(probe?.denials ?? {})].sort(),
      expected,
    )
    assert.equal(unexpected.length, 0)
    s.evidence = evidence
    const manual = await b.newPage()
    manual.setDefaultTimeout(6000)
    await manual.addInitScript(() => {
      Object.defineProperty(document, 'modelContext', { value: null })
      Object.defineProperty(window, 'toolManager', { value: null })
    })
    if (generated) {
      await manual.route('**/*', (r) =>
        new URL(r.request().url()).origin === new URL(app.url).origin
          ? r.continue()
          : r.abort(),
      )
      await syncClock(manual)
      await manual.goto(app.url)
      await manual.locator(app.recipe.ready).first().waitFor()
      assert.equal(await visible(manual), baseline)
      await exerciseManual(manual, app, before, original, visible)
    } else {
      await signIn(manual, app.url)
      await exerciseManual(manual, record)
    }
    s.verificationSeconds = (Date.now() - started) / 1000
    s.checks.push('Manual navigation without WebMCP')
    if (probe) return s
    s.verified = new Date().toISOString()
    const temp = statePath + '.' + randomUUID()
    writeFileSync(temp, JSON.stringify(s, null, 2))
    renameSync(temp, statePath)
    return s
  } finally {
    original?.child.kill()
    app.child.kill()
    await b?.close()
  }
}
if (process.argv[1] === resolve(root, 'server/acceptance.mjs'))
  console.log((await verify(process.argv[2])).checks)
