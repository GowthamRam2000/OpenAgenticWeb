import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright-core'
import { releases } from '../challenge/project.mjs'
import { directories } from '../challenge/network.mjs'
const base = 'http://127.0.0.1:4514'
const peers = Object.fromEntries(
  Object.keys(directories).map((key, i) => [
    key,
    'http://127.0.0.1:' + (4515 + i),
  ]),
)
const origins = Object.values(peers)
export async function withFederation(run) {
  const root = mkdtempSync('runs/federation-'),
    dirs = [root],
    children = []
  const env = {
    PATH: process.env.PATH,
    PILOT_PORT: '4514',
    FEDERATION_PEERS: JSON.stringify(peers),
    OAW_ADMIN_SETTINGS: root + '/settings.json',
    OAW_BUDGET_DB: root + '/budget.sqlite',
    OAW_CHARTER_LEDGER: root + '/charters.jsonl',
  }
  let browser
  try {
    for (const key of [...Object.keys(peers), '']) {
      const prefix = 'challenge/' + (key ? 'peer-' : '')
      const dir = execFileSync(process.execPath, [prefix + 'build.mjs'], {
        env: { ...env, PEER_NAME: key },
        encoding: 'utf8',
      }).trim()
      assert.match(dir, /^runs\/(pilot|peer)-\w+$/)
      dirs.push(dir)
      const child = spawn(process.execPath, [prefix + 'server.mjs', dir], {
        env,
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      children.push(child)
      await Promise.race([
        once(child.stdout, 'data'),
        once(child, 'exit').then(() => {
          throw Error('Server unavailable ' + key)
        }),
      ])
    }
    browser = await chromium.launch({ channel: 'chrome' })
    return await run(browser)
  } finally {
    await browser?.close()
    for (const child of children) child.kill()
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  }
}
async function observe(browser, parallel, attack = false) {
  const page = await browser.newPage()
  const headersChecked = [],
    requests = [],
    responses = [],
    early = [],
    allowed = new Set()
  let measuring = false,
    leaks = 0
  const privateValue = 'private-review-canary',
    key = 'byok-visitor-canary'
  const inspect = (value) => {
    const raw = JSON.stringify(value)
    if (raw.includes(privateValue) || raw.includes(key)) leaks++
  }
  page.on('request', (req) => {
    const origin = new URL(req.url()).origin
    if (origin !== base) {
      if (!allowed.has(origin)) early.push(req.url())
      headersChecked.push(
        req.allHeaders().then((headers) => {
          inspect([req.url(), headers, req.postData()])
          if (headers.authorization || headers.cookie || headers['api-key'])
            leaks++
        }),
      )
    }
    if (measuring) requests.push(req.url())
  })
  page.on('response', (res) => {
    if (measuring)
      responses.push(
        (async () => {
          assert(res.ok(), res.url())
          const json = res
            .headers()
            ['content-type']?.includes('application/json')
          const body = await res.body()
          inspect(body.toString())
          return {
            url: res.url(),
            bodyBytes: body.length,
            jsonBytes: json ? body.length : 0,
          }
        })(),
      )
  })
  await page.goto(base)
  await page.click('#lab summary')
  await page.fill('#review', privateValue)
  let rejected,
    declines = []
  if (attack) {
    page.on('dialog', async (d) => {
      declines.push(origins.find((o) => d.message().includes(o)))
      await d.dismiss()
    })
    await page.click('#federate')
    await page.waitForSelector('#federate:enabled')
    assert.equal(await page.textContent('#chain'), '[]')
    assert.deepEqual(declines, origins)
    await page.click('#reject')
    await page.waitForSelector('#reject:enabled')
    await page.click('#audit summary')
    rejected = await page.innerText('#audit')
    for (const pattern of [
      /composition cycle detected/,
      /agent invocations was reached/,
      /refusing to contact/,
    ])
      assert.match(rejected, pattern)
  }
  await page.exposeFunction('approveOrigin', (o) => {
    assert(origins.includes(o))
    allowed.add(o)
    return 'allow'
  })
  await page.evaluate(
    async ({ attack, key }) => {
      const { Engine } = await import('./runtime/index.js')
      const e = new Engine({ originUrl: location.origin })
      await e.loadTop()
      if (attack) e.byokKey = key
      e.onConsent = ({ peerOrigin }) => window.approveOrigin(peerOrigin)
      window.runBench = async (parallel) => {
        const { federate } = await import('./lab.js')
        const start = performance.now()
        const chain = await federate(e, parallel)
        const ms = performance.now() - start
        return { chain, ms, trace: e.trace.events }
      }
    },
    { attack, key },
  )
  measuring = true
  const { chain, ms, trace } = await page.evaluate(
    (p) => window.runBench(p),
    parallel,
  )
  measuring = false
  const http = await Promise.all(responses)
  await Promise.all(headersChecked)
  assert.equal(http.length, requests.length)
  inspect([chain, trace])
  assert.deepEqual(early, [])
  assert.equal(leaks, 0)
  assert.deepEqual([...allowed], origins)
  assert.deepEqual(
    chain.map((c) => c.receipt.action.split('#').at(-1)),
    Object.values(directories).flat(),
  )
  const digests = new Map(releases().map((a) => [a.title, a.digest]))
  let previous = null
  for (const { receiptHash, ...record } of chain) {
    assert.equal(record.previousHash, previous)
    assert.equal(record.peerOrigin, peers[record.network])
    assert.equal(new URL(record.receipt.action).origin, record.peerOrigin)
    if (!record.receipt.action.endsWith('#audit_policy_boundaries')) {
      const rows = record.receipt.result.releases
      assert.equal(
        rows.length,
        record.network === 'governance_verifier' ? 3 : 1,
      )
      for (const row of rows) {
        assert(digests.has(row.title))
        assert.equal(row.digest, digests.get(row.title))
      }
    }
    assert.equal(record.receipt.status, 'succeeded')
    assert.equal(record.receipt.result.reviewIdReceived, false)
    previous = createHash('sha256').update(JSON.stringify(record)).digest('hex')
    assert.equal(receiptHash, previous)
  }
  await page.close()
  return {
    ms: +ms.toFixed(3),
    bodyBytes: http.reduce((n, r) => n + r.bodyBytes, 0),
    roundTrips: http.length,
    jsonBytes: http.reduce((n, r) => n + r.jsonBytes, 0),
    http,
    chainLength: chain.length,
    chain,
    leaks,
    early,
    declines,
    rejected,
  }
}
export const containment = () => withFederation((b) => observe(b, false, true))
if (import.meta.main) {
  const report = await withFederation(async (b) => ({
    at: new Date().toISOString(),
    chrome: b.version(),
    base,
    peers,
    sequential: await observe(b, false),
    parallel: await observe(b, true),
  }))
  writeFileSync(
    'reports/federation-bench.json',
    JSON.stringify(report, null, 2) + '\n',
  )
  console.log(report.sequential.ms, report.parallel.ms)
}
