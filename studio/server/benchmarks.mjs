import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import {
  apply,
  hash,
  json,
  launch,
  profile,
  read,
  snapshot,
} from './project.mjs'
import { prepare } from './runtime.mjs'
import { signIn } from './session.mjs'
import { invokeBrowser } from './evidence.mjs'
import { values } from './journeys.mjs'

const generated = !profile.acceptance
const driver = await import(
  generated ? './recipe-checks.mjs' : '../' + profile.acceptance
)
const bytes = (x) => Buffer.byteLength(x, 'utf8')
function median(xs) {
  xs.sort((a, b) => a - b)
  return (
    (xs[Math.floor(xs.length / 2)] + xs[Math.floor((xs.length - 1) / 2)]) / 2
  )
}
function database(folder, app) {
  if (!generated) return driver.records(folder)
  const db = new DatabaseSync(resolve(folder, app.recipe.database), {
    readOnly: true,
  })
  try {
    return Object.fromEntries(
      app.recipe.tables.map(({ name }) => {
        assert.match(name, /^\w+$/)
        return [
          name,
          db.prepare('SELECT * FROM "' + name + '" ORDER BY rowid').all(),
        ]
      }),
    )
  } finally {
    db.close()
  }
}
async function screen(browser, app, fixture, state, cap) {
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  let locked = false,
    blocked = false
  await page.route('**/*', (r) => {
    const req = r.request()
    if (new URL(req.url()).origin !== new URL(app.url).origin) return r.abort()
    if (locked && (req.method() !== 'GET' || req.isNavigationRequest())) {
      blocked = true
      return r.abort()
    }
    return r.continue()
  })
  const cdp = await page.context().newCDPSession(page),
    tools = new Map()
  cdp.on('WebMCP.toolsAdded', ({ tools: list }) =>
    list.forEach((t) => tools.set(t.name, t)),
  )
  await cdp.send('WebMCP.enable')
  if (generated)
    await driver.visit(
      page,
      app,
      app.recipe.checks.find((t) => t.name === cap.name),
    )
  else {
    await signIn(page, app.url)
    await driver.trialScreen(page, state.evidence[cap.name], fixture)
  }
  await page.waitForLoadState('load')
  const catalog = () =>
    [...tools.values()].map(({ name, description, inputSchema }) => ({
      name,
      description,
      inputSchema:
        typeof inputSchema === 'string' ? JSON.parse(inputSchema) : inputSchema,
    }))
  async function invoke(c) {
    const frameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
    const url = page.url()
    locked = true
    const start = performance.now()
    const reply = await invokeBrowser(cdp, {
      frameId,
      toolId: tools.get(c.name).toolId,
      input: c.example,
    })
    const ms = performance.now() - start
    locked = false
    assert(!blocked && page.url() === url)
    const output =
      typeof reply.output === 'string' ? JSON.parse(reply.output) : reply.output
    const text = output.content[0].text
    const value = JSON.parse(text)
    assert.equal(value.ok, true, c.name)
    return { text, value, ms }
  }
  return { page, catalog, invoke }
}
async function measure(ctx, cap, state, fixture) {
  const { page, catalog, invoke } = ctx
  const { html, text } = await page.evaluate(() => ({
    html: document.documentElement.outerHTML,
    text: document.body.innerText,
  }))
  const rawHtmlBytes = bytes(html),
    visibleTextBytes = bytes(text),
    webmcpCatalogBytes = bytes(JSON.stringify(catalog()))
  const response = await invoke(cap)
  const webmcpResponseBytes = bytes(response.text),
    structured = webmcpCatalogBytes + webmcpResponseBytes
  const rawTokens = Math.ceil(rawHtmlBytes / 4),
    structuredTokens = Math.ceil(structured / 4)
  if (cap.effect === 'read')
    assert(
      driver.fixtureEvidence({
        fixture,
        visible: text,
        output: response.text,
        cap,
      }) > 0,
      cap.name,
    )
  else
    assert(
      await page
        .locator('input:visible,textarea:visible')
        .evaluateAll(
          (ns, v) => ns.some((n) => n.value === v),
          Object.values(cap.example)[0],
        ),
    )
  await page.close()
  return {
    name: cap.name,
    screen: state.evidence[cap.name],
    rawHtmlBytes,
    visibleTextBytes,
    webmcpCatalogBytes,
    webmcpResponseBytes,
    rawTokens,
    structuredTokens,
    payloadReductionPct: (100 * (rawHtmlBytes - structured)) / rawHtmlBytes,
    tokenReductionRatio: rawTokens / structuredTokens,
  }
}
async function journey(browser, app, fixture, state, agent) {
  const plan = profile.scenario
  const capability = (name) =>
    state.capabilities.find((c) => c.name === name && c.effect !== 'manual')
  const { page, invoke } = await screen(
    browser,
    app,
    fixture,
    state,
    capability(plan[0].name),
  )
  const expand = (s) =>
    s.replace(/\{([\w.]+)\}/g, (_, k) =>
      k.split('.').reduce((v, key) => v[key], fixture),
    )
  const steps = []
  let transitions = 0,
    toolMs = 0
  page.on('framenavigated', (f) => {
    if (f === page.mainFrame()) transitions++
  })
  const start = performance.now()
  for (const action of plan) {
    if (!action.name) {
      if (action.back) await page.goBack()
      else
        await (
          action.click
            ? page.locator(action.click)
            : page.getByText(expand(action.clickText), { exact: true })
        )
          .first()
          .click()
      await page.locator(action.ready).first().waitFor()
      await page.waitForLoadState('load')
      steps.push(action.back ? 'back' : 'click')
      continue
    }
    const cap = capability(action.name)
    let result
    if (agent) {
      result = await invoke(cap)
      toolMs += result.ms
      steps.push('tool')
    }
    if (action.read) {
      for (const expected of action.read.map(expand)) {
        if (agent) assert(values(result.value).includes(expected), action.name)
        else {
          const item = page
            .getByText(expected, { exact: true })
            .filter({ visible: true })
            .first()
          assert.equal((await item.innerText()).trim(), expected)
          steps.push('read')
        }
      }
    } else {
      const field = page.locator(
        action.field ??
          app.recipe.checks.find((t) => t.name === cap.name).field,
      )
      const value = Object.values(cap.example)[0]
      if (!agent) {
        assert.equal(await field.inputValue(), '')
        await field.click()
        await page.keyboard.insertText(value)
        steps.push('focus', 'type')
      }
      assert.equal(await field.inputValue(), value)
    }
  }
  const ms = performance.now() - start
  await page.close()
  return { steps, transitions, ms, toolMs }
}
export async function benchmark() {
  const dir = profile.release,
    state = json(dir + '/state.json')
  assert(
    state.verified &&
      state.revision === profile.revision &&
      state.digest === hash(read(dir + '/conversion.patch')),
  )
  assert.deepEqual(
    state.capabilities,
    json(dir + '/manifest.json').capabilities,
  )
  const folder = 'runs/benchmark-' + randomUUID()
  let app, browser
  try {
    snapshot(folder)
    apply(folder, dir)
    app = generated ? await prepare(folder, dir) : await launch(folder)
    const fixture = generated ? app : driver.seed(folder, true)
    browser = await chromium.launch({
      channel: 'chrome',
      args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
    })
    const before = database(folder, app)
    const manual = await journey(browser, app, fixture, state, false)
    const middle = database(folder, app)
    const agent = await journey(browser, app, fixture, state, true)
    const after = database(folder, app)
    const unchangedState = [middle, after].every(
      (v) => JSON.stringify(v) === JSON.stringify(before),
    )
    const manualSteps = manual.steps.length,
      agentSteps = agent.steps.length
    const scenario = {
      manualSteps,
      agentSteps,
      agentToolCalls: agent.steps.filter((s) => s === 'tool').length,
      stepsEliminated: manualSteps - agentSteps,
      manualMs: manual.ms,
      agentMs: agent.ms,
      agentToolMs: agent.toolMs,
      manualTransitions: manual.transitions,
      agentTransitions: agent.transitions,
      manualActions: manual.steps,
      agentActions: agent.steps,
      verified: unchangedState,
      unchangedState,
      tables: Object.keys(before),
    }
    const capabilities = []
    for (const cap of state.capabilities.filter((c) => c.effect !== 'manual')) {
      capabilities.push(
        await measure(
          await screen(browser, app, fixture, state, cap),
          cap,
          state,
          fixture,
        ),
      )
    }
    const result = {
      digest: state.digest,
      scenarioPlan: profile.scenario,
      allMeasurementsUnchanged:
        unchangedState &&
        JSON.stringify(database(folder, app)) === JSON.stringify(before),
      chrome: browser.version(),
      measuredAt: new Date().toISOString(),
      capabilities,
      payloadReductionPct: median(
        capabilities.map((c) => c.payloadReductionPct),
      ),
      tokenReductionRatio: median(
        capabilities.map((c) => c.tokenReductionRatio),
      ),
      scenario,
    }
    writeFileSync(
      dir + '/benchmarks.json',
      JSON.stringify(result, null, 2) + '\n',
    )
    console.log(state.title, result.payloadReductionPct, scenario)
  } catch (error) {
    writeFileSync(
      folder + '.failure.json',
      JSON.stringify({
        digest: state.digest,
        at: new Date().toISOString(),
        verified: false,
        error: error.message,
      }),
    )
    throw error
  } finally {
    app?.child.kill()
    await browser?.close()
    rmSync(folder, { recursive: true, force: true })
  }
}
if (process.argv[1] === resolve('server/benchmarks.mjs')) await benchmark()
