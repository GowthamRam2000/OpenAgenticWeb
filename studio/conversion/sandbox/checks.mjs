// Intake checks against an app running in the sandbox, reached through the
// loopback relay. Tier "page+tool-replay": for every recipe check, the screen
// loads, reads show the expected text, draft fields are present, and the saved
// tools.js (evaluated in the page, no WebMCP registration, no patch applied)
// returns the expected read or fills the field and refuses to overwrite input.
// This is a subset of release acceptance: there is no pristine-copy comparison.
// Usage: node checks.mjs BASE_URL RELEASE_DIR TOKEN  -> one JSON object on stdout
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'

const [base, dir, token] = process.argv.slice(2)
const origin = new URL(base).origin
if (!/^http:\/\/127\.0\.0\.1:51\d\d$/.test(origin)) throw Error('Relay origin required')
const recipe = JSON.parse(readFileSync(dir + '/recipe.json', 'utf8'))
const manifest = JSON.parse(readFileSync(dir + '/manifest.json', 'utf8'))
// page.evaluate takes an expression, so wrap the module body in a function.
const tools =
  '(() => {\n' +
  readFileSync(dir + '/tools.js', 'utf8').replace(
    /^export\s+default\s+/m,
    'globalThis.__oawIntakeTools = ',
  ) +
  '\n})()'
const out = { tier: 'page+tool-replay', checks: [], blocked: 0 }
// Page JS from the unseen app runs in host Chrome: keep it on the relay origin.
// HTTP(S) goes through context.route, WebSockets through routeWebSocket, and
// WebRTC may not open non-proxied UDP.
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp'],
})
try {
  const context = await browser.newContext({ bypassCSP: true, serviceWorkers: 'block' })
  await context.route('**/*', (r) => {
    if (new URL(r.request().url()).origin === origin) return r.continue()
    out.blocked++
    return r.abort()
  })
  await context.routeWebSocket(/.*/, (ws) => {
    if (new URL(ws.url()).host === new URL(origin).host) return ws.connectToServer()
    out.blocked++
    ws.close()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  const visit = async (check) => {
    const path = check.path ?? recipe.path
    if (!/^\/(?!\/)[a-zA-Z0-9_./%-]*$/.test(path)) throw Error('Unsafe screen path')
    await page.goto(new URL(path, origin).href)
    if (check.open) await page.locator(check.open).click()
    await page.locator(check.ready ?? check.field ?? recipe.ready).first().waitFor()
  }
  const invoke = async (cap) => {
    await page.evaluate(tools)
    return page.evaluate(
      async ({ name, args }) => {
        const tool = globalThis.__oawIntakeTools.find((t) => t.name === name)
        return JSON.parse(JSON.stringify(await tool.execute(args)))
      },
      { name: cap.name, args: cap.example ?? {} },
    )
  }
  await visit({})
  out.seeded = (await page.locator('body').innerText()).includes(token)
  for (const check of recipe.checks) {
    const cap = manifest.capabilities.find((c) => c.name === check.name)
    const row = { name: check.name, effect: cap?.effect ?? null, page: false, tool: false }
    out.checks.push(row)
    try {
      if (!cap || cap.effect === 'manual') throw Error('No enabled capability')
      const expected = check.contains.replaceAll('{token}', token)
      await visit(check)
      const url = page.url()
      if (cap.effect === 'read') {
        row.page = (await page.locator('body').innerText()).includes(expected)
        const value = await invoke(cap)
        row.tool = value.ok === true && JSON.stringify(value).includes(expected)
      } else {
        const field = page.locator(check.field).first()
        row.page = (await field.isVisible()) && (await field.inputValue()) === ''
        const value = await invoke(cap)
        const filled = value.ok === true && (await field.inputValue()) === expected
        await field.fill(token)
        const refused = (await invoke(cap)).ok === false && (await field.inputValue()) === token
        await field.fill('')
        row.tool = filled && refused
      }
      if (page.url() !== url) throw Error('Tool navigated')
    } catch (e) {
      row.error = String(e.message).split('\n')[0].slice(0, 160)
    }
  }
} finally {
  await browser.close()
}
out.passed = out.checks.filter((c) => c.page && c.tool).length
out.ok = out.seeded && out.checks.length > 0 && out.passed === out.checks.length
console.log(JSON.stringify(out))
