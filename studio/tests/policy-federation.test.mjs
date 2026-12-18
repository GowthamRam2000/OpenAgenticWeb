import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { policy, commitAction } from '../server/policy.mjs'
import { taskSandbox } from '../server/transactions.mjs'
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex')
const state = JSON.parse(readFileSync('releases/kanboard/state.json'))
const { digest } = state
function tmp(t) {
  const path = mkdtempSync('runs/sprint9-')
  t.after(() => rmSync(path, { recursive: true, force: true }))
  return path
}
test('Disposable member transaction checks approval, private RBAC, exact row and replay', async (t) => {
  const root = tmp(t)
  const prompts = []
  await taskSandbox(
    {
      root,
      review: (plan) => {
        prompts.push(plan)
        return true
      },
    },
    async ({
      approve,
      commit_approved_task_draft: commit,
      snapshotDB,
      projectId,
      privateId,
    }) => {
      const args = { project_id: projectId, title: 'Reviewed fixture task' }
      const denied = { ...args, project_id: privateId }
      const before = snapshotDB()
      assert.equal(await approve(args), null)
      policy(
        state,
        { digest, name: commitAction, tier: 'approved_write' },
        root,
      )
      const missing = { ok: false, reason: 'approval_required' }
      assert.deepEqual(await commit(args), missing)
      assert.deepEqual(await commit(denied, await approve(args)), missing)
      assert.deepEqual(snapshotDB(), before)
      assert.deepEqual(await commit(denied, await approve(denied)), {
        ok: false,
        status: 403,
        reason: 'denied',
      })
      assert.deepEqual(snapshotDB(), before)
      const token = await approve(args)
      const { receipt } = await commit(args, token)
      const { receiptHash, ...record } = receipt
      assert.equal(receiptHash, hash(record))
      assert.equal(record.argsHash, hash(args))
      assert.equal(record.destination, prompts.at(-1).destination)
      assert.equal(record.action, commitAction)
      assert.equal(record.status, 'committed')
      assert.equal(record.verified, true)
      assert.deepEqual(await commit(args, token), missing)
      const rows = snapshotDB().tasks
      assert.equal(rows.length, before.tasks.length + 1)
      assert.equal(rows.at(-1).id, record.rowId)
      assert.equal(hash(rows.at(-1)), record.rowHash)
    },
  )
})

import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { chromium } from 'playwright-core'
import { auditPublicUrl } from '../server/readiness-engine.mjs'
import { validateManifestBundle } from '../../packages/wwaw-webmcp-bridge/index.mjs'
async function port() {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const n = socket.address().port
  socket.close()
  return n
}
const local = (n) => 'http://127.0.0.1:' + n
async function start(t, args, env) {
  const child = spawn(process.execPath, args, {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('Failed to start ' + args[0])
    }),
  ])
}
function environment(root) {
  return {
    ...process.env,
    OAW_ADMIN_SETTINGS: root + '/settings.json',
    OAW_BUDGET_DB: root + '/budget.sqlite',
    OAW_LEDGER: root + '/events.sqlite',
    OAW_POLICY_DIR: root + '/policies',
    OAW_CHARTER_LEDGER: root + '/charters.jsonl',
  }
}
async function openPage(t, args = []) {
  const browser = await chromium.launch({ channel: 'chrome', args })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  return page
}
const get = async (url) => (await fetch(url)).json()
const post = (origin, path, data) =>
  fetch(origin + path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(data),
  })
test('Policy API binds audit to release and revokes and restores live WebMCP tools', async (t) => {
  const env = {
    ...environment(tmp(t)),
    OAW_PROJECT: 'projects/kanboard.json',
    OAW_PORT: String(await port()),
  }
  const base = local(env.OAW_PORT)
  await start(t, ['server/server.mjs'], env)
  const { app } = await get(base + '/api/state')
  const path = '/api/policy'
  const { matrix, digest } = await get(base + path)
  const name = matrix.find((c) => c.tier === 'read').name
  const manual = matrix.find((c) => c.tier === 'manual').name
  const change = (tier, id = name) =>
    post(base, path, { name: id, digest, tier })
  assert.equal((await change('approved_write')).status, 400)
  assert.equal((await change('read', manual)).status, 400)
  assert.equal(
    (await post(base, path, { digest: 'bad', name, tier: 'disabled' })).status,
    409,
  )
  const page = await openPage(t, [
    '--enable-blink-features=WebMCP,ModelContextTesting',
  ])
  const cdp = await page.context().newCDPSession(page)
  const registered = new Set()
  cdp.on('WebMCP.toolsAdded', ({ tools }) =>
    tools.forEach((tool) => registered.add(tool.name)),
  )
  cdp.on('WebMCP.toolsRemoved', (event) => {
    for (const tool of event.tools || []) registered.delete(tool.name)
  })
  await cdp.send('WebMCP.enable')
  async function expectTools(enabled) {
    const names = matrix
      .filter(
        (c) =>
          ['read', 'draft'].includes(c.tier) && (enabled || c.name !== name),
      )
      .map((c) => c.name)
    for (let i = 0; i < 100; i++) {
      if (
        registered.size === names.length &&
        names.every((n) => registered.has(n))
      )
        return
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    assert.deepEqual(registered, new Set(names))
  }
  await page.goto(app)
  await page.fill('input[name=username]', 'admin')
  await page.fill('input[name=password]', 'admin')
  await Promise.all([
    page.waitForNavigation(),
    page.press('input[name=password]', 'Enter'),
  ])
  await expectTools(true)
  assert.equal((await change('disabled')).status, 200)
  await expectTools(false)
  registered.clear()
  await page.reload()
  await expectTools(false)
  assert.equal(
    policy(
      { ...state, digest: 'b'.repeat(64) },
      undefined,
      env.OAW_POLICY_DIR,
    ).matrix.find((c) => c.name === name).tier,
    'read',
  )
  assert.equal((await change('read')).status, 200)
  await expectTools(true)
  const { audit } = await get(base + path)
  assert.equal(audit.length, 2)
  assert.equal(audit[0].digest, digest)
  assert.equal(audit[1].previousHash, audit[0].entryHash)
})
async function federation(t) {
  const env = { ...environment(tmp(t)), PILOT_PORT: String(await port()) }
  const peers = {}
  for (const name of [
    'governance_verifier',
    'kanboard_peer',
    'datasette_peer',
    'retailcheck_peer',
  ])
    peers[name] = local(await port())
  env.FEDERATION_PEERS = JSON.stringify(peers)
  for (const key of [...Object.keys(peers), '']) {
    const prefix = 'challenge/' + (key ? 'peer-' : '')
    const dir = execFileSync(process.execPath, [prefix + 'build.mjs'], {
      encoding: 'utf8',
      env: { ...env, PEER_NAME: key },
    }).trim()
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    execFileSync('diff', [
      '-qr',
      '../benchmark/upstream/skills/agentify-website/runtime',
      dir + '/runtime',
    ])
    await start(t, [prefix + 'server.mjs', dir], env)
  }
  return { base: local(env.PILOT_PORT), peers }
}
test('Charter review can decline without POST or commit once with a verifiable receipt', async (t) => {
  const { base } = await federation(t)
  const page = await openPage(t)
  const writes = []
  page.on('request', (req) => {
    if (req.method() === 'POST') writes.push(req.url())
  })
  await page.addInitScript(() =>
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool(tool) {
          if (tool.name === 'issue_pilot_charter') window.charter = tool
        },
      },
    }),
  )
  await page.goto(base)
  await page.waitForFunction(() => window.charter)
  const args = {
    application: 'Kanboard',
    scope: 'read_only',
    reviewerNote: 'Public pilot',
  }
  const path = '/api/charters'
  async function invoke(button) {
    const result = page.evaluate((args) => window.charter.execute(args), args)
    const dialog = page.locator('dialog')
    const review = await dialog.innerText()
    for (const text of [
      base + path,
      'website_issue_pilot_charter',
      ...Object.values(args),
    ])
      assert(review.includes(text))
    await dialog.getByText(button, { exact: true }).click()
    return result
  }
  assert.deepEqual(await invoke('Decline'), { ok: false, status: 'declined' })
  assert.deepEqual(writes, [])
  assert.deepEqual(await get(base + path), [])
  const result = await invoke('Approve')
  assert.deepEqual(writes, [base + path])
  assert.equal(result.status, 'committed')
  assert.equal(result.digest, digest)
  const [entry] = await get(base + path)
  const { receiptHash, ...record } = entry
  assert.equal(result.charterId, record.charterId)
  assert.equal(result.receiptHash, hash(record))
  assert.equal(receiptHash, hash(record))
  assert.equal(
    (await post(base, path, { ...args, digest: 'invalid' })).status,
    400,
  )
  assert.equal(
    (await post(base, path, { ...args, requestId: entry.requestId })).status,
    400,
  )
  assert.deepEqual(await get(base + path), [entry])
})
test('Four CORS networks require separate consent, withhold private context and chain bridge receipts', async (t) => {
  const { base, peers } = await federation(t)
  assert.equal(
    (await auditPublicUrl(base + '/', { allowLoopback: true })).score,
    100,
  )
  for (const [name, url] of Object.entries(peers)) {
    const read = async (path) => {
      const res = await fetch(url + '/' + path)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('access-control-allow-origin'), '*')
      return res
    }
    const manifest = await (await read('agent-manifest.json')).json()
    assert.equal(manifest.networks[0].name, name)
    assert.deepEqual(manifest.actions.callerOrigins, [base])
    validateManifestBundle({
      manifest,
      links: await (await read('links.json')).json(),
      network: await (await read(manifest.networks[0].hocon.slice(2))).json(),
    })
    await read('.well-known/nsdeploy.json')
    await read('site-actions.js')
  }
  const page = await openPage(t)
  const requests = []
  const allowed = new Set()
  const early = []
  page.on('request', (req) => {
    const origin = new URL(req.url()).origin
    if (Object.values(peers).includes(origin)) {
      if (!allowed.has(origin)) early.push(req.url())
      requests.push([req.url(), req.postData(), req.headers()])
    }
  })
  await page.goto(base)
  await page.click('#lab summary')
  await page.fill('#review', 'private-canary')
  const prompts = []
  let approve = false
  page.on('dialog', async (dialog) => {
    const url = Object.values(peers).find((p) => dialog.message().includes(p))
    prompts.push(url)
    if (approve) {
      allowed.add(url)
      await dialog.accept()
    } else await dialog.dismiss()
  })
  async function run() {
    await page.click('#federate')
    await page.waitForSelector('#federate:enabled')
    if (await page.locator('#records').isHidden())
      return page.innerText('#audit')
    assert.equal(await page.locator('#chain').isVisible(), false)
    await page.click('#records summary')
    const result = await page.innerText('#chain')
    await page.click('#records summary')
    return result
  }
  assert.equal(await run(), '[]')
  assert.deepEqual(requests, [])
  assert.deepEqual(prompts, Object.values(peers))
  approve = true
  const output = await run()
  assert(!output.startsWith('Stopped'), output)
  const chain = JSON.parse(output)
  assert.equal(chain.length, 6)
  assert.deepEqual(
    chain.map((c) => c.receipt.action.split('#').at(-1)),
    [
      'verify_digest',
      'audit_policy_boundaries',
      'kanboard_evidence',
      'kanboard_rbac',
      'datasette_evidence',
      'retailcheck_evidence',
    ],
  )
  assert(
    chain[3].receipt.result.releases[0].rbac.some((check) =>
      check.includes('denied'),
    ),
  )
  assert(chain[4].receipt.result.releases[0].readiness.score > 0)
  assert(
    chain[5].receipt.result.releases[0].manualBoundaries.includes(
      'Bill issuance',
    ),
  )
  assert.deepEqual(
    [...new Set(chain.map((c) => c.peerOrigin))],
    Object.values(peers),
  )
  assert.deepEqual(early, [])
  assert(!JSON.stringify([chain, requests]).includes('private-canary'))
  let previous = null
  for (const { receiptHash, ...record } of chain) {
    assert.equal(receiptHash, hash(record))
    assert.equal(record.previousHash, previous)
    assert.equal(record.receipt.status, 'succeeded')
    assert.equal(record.receipt.result.reviewIdReceived, false)
    assert(record.receipt.action.startsWith(record.peerOrigin))
    previous = receiptHash
  }
})
