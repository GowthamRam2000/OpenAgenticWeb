import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { auditPublicUrl } from '../server/readiness-engine.mjs'
import { validateManifestBundle } from '../../packages/wwaw-webmcp-bridge/index.mjs'
const main = 'http://127.0.0.1:4514',
  peer = 'http://127.0.0.1:4515'
const dirs = [],
  children = [],
  requests = []
let browser, page
before(async () => {
  const tmp = mkdtempSync('runs/interop-')
  dirs.push(tmp)
  const env = {
    ...process.env,
    PILOT_PORT: '4514',
    PEER_ORIGIN: peer,
    OAW_ADMIN_SETTINGS: tmp + '/settings.json',
    OAW_BUDGET_DB: tmp + '/budget.sqlite',
  }
  for (const prefix of ['peer-', '']) {
    const dir = execFileSync(
      process.execPath,
      ['challenge/' + prefix + 'build.mjs'],
      { env, encoding: 'utf8' },
    ).trim()
    dirs.push(dir)
    execFileSync('diff', [
      '-qr',
      '../benchmark/upstream/skills/agentify-website/runtime',
      dir + '/runtime',
    ])
    const proc = spawn(
      process.execPath,
      ['challenge/' + prefix + 'server.mjs', dir],
      { env, stdio: ['ignore', 'pipe', 'inherit'] },
    )
    children.push(proc)
    await new Promise((resolve, reject) => {
      proc.stdout.once('data', resolve)
      proc.once('exit', () => reject(Error('Server failed to start')))
    })
  }
  browser = await chromium.launch({ channel: 'chrome' })
  page = await browser.newPage()
  page.setDefaultTimeout(7000)
  page.on('request', (r) => requests.push([r.url(), r.headers(), r.postData()]))
  await page.goto(main)
  await page.waitForSelector('#ns-send:enabled')
})
after(async () => {
  await browser?.close()
  for (const child of children) child.kill()
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})
test('§6.1 public bundles, CORS and same-origin administration', async () => {
  for (const [base, file, count] of [
    [main, 'openagenticweb', 4],
    [peer, 'verifier', 2],
  ]) {
    const read = async (path) => {
      const r = await fetch(base + '/' + path)
      assert.equal(r.status, 200, path)
      assert.equal(r.headers.get('access-control-allow-origin'), '*')
      return r
    }
    const [manifest, links, network] = await Promise.all(
      ['agent-manifest.json', 'links.json', file + '.network.json'].map(
        async (p) => (await read(p)).json(),
      ),
    )
    validateManifestBundle({ manifest, links, network })
    assert.equal(network.tools.filter((t) => t.function).length, count)
    for (const p of [
      '.well-known/agent-card.json',
      '.well-known/nsdeploy.json',
      'llms.txt',
      'site-actions.js',
      ...(base === main
        ? ['robots.txt', 'sitemap.xml', 'llms-full.txt']
        : ['evidence-digests.json']),
    ])
      await read(p)
  }
  for (const path of [
    '/admin',
    '/api/admin/settings',
    '/inference/v1/chat/completions',
  ]) {
    const r = await fetch(main + path, { headers: { origin: peer } })
    assert.equal(r.status, 403)
    assert(!r.headers.has('access-control-allow-origin'))
  }
})
test('§6.2 browser uses keyless evidence when inference is disabled', async () => {
  await page.fill('#ns-input', 'Compare readiness')
  await page.click('#ns-send')
  await page.getByText('Local results').waitFor()
  assert.match(await page.innerText('#answer'), /RetailCheck/)
  assert.equal(await page.locator('#summary tr').count(), 3)
})
test('§6.3 routed Engine delegates to a specialist and returns a grounded receipt', async () => {
  for (const [specialist, action, pattern, args] of [
    ['coverage_auditor', 'review_coverage', /Kanboard.*11\/12/],
    ['readiness_architect', 'review_readiness', /Kanboard.*protected/],
    ['outcome_analyst', 'compare_outcomes', /payloadReductionPct.*baseline/],
    [
      'outcome_analyst',
      'model_pilot_scenario',
      /measured.*assumptions.*illustrativeTimeValue/,
      { volume: 10, hourlyRate: 25 },
    ],
  ]) {
    const calls = []
    await page.route('**/inference/v1/chat/completions', async (route) => {
      const { tools, messages } = route.request().postDataJSON()
      calls.push(messages)
      const name = tools.some((t) => t.function.name === specialist)
        ? specialist
        : 'website_' + action
      const delta =
        messages.at(-1).role === 'tool'
          ? { content: action + ' returned' }
          : {
              tool_calls: [
                {
                  id: 'call_' + name,
                  index: 0,
                  type: 'function',
                  function: {
                    name,
                    arguments: JSON.stringify(
                      name === specialist ? { request: action } : args || {},
                    ),
                  },
                },
              ],
            }
      await route.fulfill({
        contentType: 'text/event-stream',
        body:
          'data: ' +
          JSON.stringify({ choices: [{ delta }] }) +
          '\n\ndata: [DONE]\n\n',
      })
    })
    try {
      await page.fill('#ns-input', action)
      await page.click('#ns-send')
      await page.getByText(action + ' returned', { exact: true }).waitFor()
      assert.equal(calls.length, 4)
      assert.match(JSON.stringify(calls[2]), pattern)
    } finally {
      await page.unroute('**/inference/v1/chat/completions')
    }
  }
})
test('§6.4 consent precedes peer fetch and both bridge reads', async () => {
  await page.click('#lab summary')
  assert(!requests.some(([u]) => u.startsWith(peer)))
  await page.fill('#review', 'private-test-value')
  await page.click('#verify')
  await page.waitForSelector('#verify:enabled')
  const result = await page.innerText('#audit')
  assert.match(result, /SHA-256 verified/)
  assert.match(result, /Member denied/)
  assert.match(result, /Review ID withheld/)
  assert.equal(
    requests.filter(([u]) => u === peer + '/evidence-digests.json').length,
    2,
  )
})
test('§6.5 caller router stays fixed and credentials stay out of requests, traces, prompts and files', async () => {
  const data = await page.evaluate(async () => {
    const { Engine } = await import('./runtime/index.js')
    const keyed = new Engine({
      originUrl: location.origin,
      byokKey: 'placeholder-visitor-canary',
    })
    let refused = false
    try {
      await keyed.loadTop()
    } catch (error) {
      refused = error.message.includes('no AI provider route')
    }
    const e = new Engine({ originUrl: location.origin })
    await e.loadTop()
    e.byokKey = 'placeholder-visitor-canary'
    const before = { ...e.userRouter }
    const s = await e.resolveRemote(
      e.top.network.links.governance_verifier,
      [],
      null,
      e.top.manifest,
    )
    const { verify } = await import('./lab.js')
    await verify(e, e.top.network.links.governance_verifier, {
      reviewId: 'trace-private-canary',
    })
    return {
      refused,
      before,
      after: e.userRouter,
      router: s.llm.baseUrl,
      hasKey: !!s.llm.apiKey,
      events: e.trace.events,
      files: await Promise.all(
        [
          'agent-manifest.json',
          'links.json',
          'openagenticweb.network.json',
          'evidence.json',
        ].map(async (p) => (await fetch(p)).text()),
      ),
    }
  })
  assert(data.refused)
  assert(!JSON.stringify(data.events).includes('trace-private-canary'))
  assert.deepEqual(data.before, data.after)
  assert.equal(data.router, main + '/inference/v1')
  assert(!data.hasKey)
  assert(!JSON.stringify([requests, data]).includes('placeholder-visitor-canary'))
  for (const [url, h] of requests)
    if (url.startsWith(peer))
      assert(!h.authorization && !h.cookie && !h['api-key'])
})
test('§6.6 only an expressly authorized review ID crosses the private channel once', async () => {
  await page.check('#share')
  await page.click('#verify')
  await page.waitForSelector('#verify:enabled')
  assert.match(await page.innerText('#audit'), /Review ID received/)
  assert(!(await page.isChecked('#share')))
  assert(!JSON.stringify(requests).includes('private-test-value'))
  assert(!(await page.innerText('#audit')).includes('private-test-value'))
})
test('§6.7 visible runtime rejection of malformed network, cycle, quota and origin', async () => {
  await page.click('#reject')
  await page.waitForSelector('#reject:enabled')
  assert.match(await page.innerText('#audit'), /4 safeguards passed/)
  assert.doesNotMatch(
    await page.innerText('#audit'),
    /127\.0\.0\.1|composition cycle detected/,
  )
  await page.click('#audit summary')
  for (const pattern of [
    /No front-man/,
    /composition cycle detected/,
    /agent invocations was reached/,
    /refusing to contact/,
  ])
    assert.match(await page.innerText('#audit'), pattern)
})
test('Unexpected resolution and unrelated errors fail the respective guards', async () => {
  await page.evaluate(async () => {
    const { Engine } = await import('./runtime/index.js')
    Engine.prototype.resolveRemote = async (target) => {
      if (target.includes('denied.invalid')) return {}
      throw Error('Unexpected transport error')
    }
  })
  await page.click('#reject')
  await page.waitForSelector('#reject:enabled')
  assert.match(await page.innerText('#audit'), /2 safeguards passed · 2 failed/)
  assert.equal(await page.locator('#audit span[data-failed=true]').count(), 2)
  assert.doesNotMatch(
    await page.innerText('#audit'),
    /Unexpected transport error/,
  )
})
test('AgentsReady public audit', async () => {
  const result = await auditPublicUrl(main + '/', { allowLoopback: true })
  assert(
    result.score === 100,
    JSON.stringify(result.checks.filter((c) => !c.pass)),
  )
  assert.equal(result.band, 'Agent-ready')
  console.log('AgentsReady', result.score)
})
