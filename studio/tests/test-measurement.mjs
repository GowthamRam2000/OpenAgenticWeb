import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { apply, json, profile, launch, snapshot } from '../server/project.mjs'
import { prepare } from '../server/runtime.mjs'
import { signIn } from '../server/session.mjs'
process.env.OAW_LEDGER = ':memory:'
const { instrument } = await import('../server/preview.mjs')
const { report, record } = await import('../server/ledger.mjs')
const d = profile.release,
  s = json(d + '/state.json')
const c = s.capabilities.find((c) => c.effect === 'draft')
const e = {
  name: c.name,
  id: randomUUID(),
  status: 'declined',
  ms: 100,
  input: 'private-text',
}
assert.equal(record(s, e), 1)
assert.equal(record(s, e), 0)
assert.throws(() => record(s, { ...e, status: 'verified' }))
assert.throws(() =>
  record(s, {
    ...e,
    name: s.capabilities.find((c) => c.effect === 'manual').name,
  }),
)
assert(!JSON.stringify(report(s)).includes(e.input))
assert.equal(report({ ...s, digest: randomUUID() }).preview.calls, 0)
const folder = 'runs/collector-' + randomUUID()
snapshot(folder)
apply(folder, d)
const generated = !profile.acceptance
const app = await instrument(
  generated ? await prepare(folder, d) : await launch(folder),
  s,
)
let b
try {
  if (!generated) (await import('../' + profile.acceptance)).seed(folder, true)
  b = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
  })
  const p = await b.newPage()
  p.setDefaultTimeout(8000)
  const cdp = await p.context().newCDPSession(p)
  let tool
  cdp.on('WebMCP.toolsAdded', ({ tools }) => {
    tool = tools.find((t) => t.name === c.name) ?? tool
  })
  await cdp.send('WebMCP.enable')
  if (generated) {
    const { visit } = await import('../server/recipe-checks.mjs')
    await visit(
      p,
      app,
      app.recipe.checks.find((t) => t.name === c.name),
    )
  } else await signIn(p, app.url)
  await p.waitForLoadState('load')
  const frameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
  for (const expected of ['succeeded', 'declined']) {
    const sent = p.waitForResponse((r) => r.url().endsWith('/_oaw/interaction'))
    sent.catch(() => {})
    const result = once(cdp, 'WebMCP.toolResponded', {
      signal: AbortSignal.timeout(8000),
    })
    result.catch(() => {})
    await cdp.send('WebMCP.invokeTool', {
      frameId,
      toolId: tool.toolId,
      input: c.example,
    })
    await result
    assert.equal((await sent).status(), 204)
    assert.equal(report(s).events[0].status, expected)
  }
  assert.equal(report(s).preview.calls, 3)
  assert.equal(report(s).agent.goals, 0)
  console.log(
    s.title,
    'collector, duplicate rejection, declined draft, release isolation passed',
  )
} finally {
  app.child.kill()
  await b?.close()
  const { rmSync } = await import('node:fs')
  rmSync(folder, { recursive: true, force: true })
}
