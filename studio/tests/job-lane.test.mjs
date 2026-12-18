import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright-core'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { invokeBrowser } from '../server/evidence.mjs'
import { createHash } from 'node:crypto'

// Each lane runs in its own process with temporary policy, ledger and
// receipt folders, so the owner's running Studio never sees these changes.
const temp = mkdtempSync('runs/job-lane-')
process.env.OAW_POLICY_DIR = temp + '/policy'
const { policy, commitAction } = await import('../server/policy.mjs')
const lanes = {}
const children = []
const member = { username: 'member', password: 'local-member-fixture' }
const privateBoard = '/?controller=BoardViewController&action=show&project_id=2'
const ownBoard = '/?controller=BoardViewController&action=show&project_id=1'
const dashboard = '/?controller=DashboardController&action=show'

async function start(name, project, port) {
  const child = spawn(process.execPath, ['server/job-lane.mjs'], {
    env: {
      ...process.env,
      OAW_PROJECT: 'projects/' + project + '.json',
      OAW_PORT: String(port),
      OAW_POLICY_DIR: temp + '/policy',
      OAW_LEDGER: temp + '/' + name + '-outcomes.sqlite',
      OAW_LANE_DIR: temp + '/lane',
      OAW_LANE_RATE: '12',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  children.push(child)
  let output = ''
  const ready = new Promise((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      output += chunk
      const line = output.split('\n').find((l) => l.startsWith('{'))
      if (line) resolve(JSON.parse(line))
    })
    child.once('exit', (code) => reject(Error(name + ' lane exited ' + code)))
  })
  lanes[name] = await ready
  lanes[name].state = JSON.parse(
    readFileSync(lanes[name].release + '/state.json', 'utf8'),
  )
}
before(async () => {
  await Promise.all([
    start('kanboard', 'kanboard', 5211),
    start('datasette', 'datasette-f6311732-3001', 5212),
  ])
})
after(async () => {
  for (const child of children)
    if (child.exitCode === null && child.signalCode === null) {
      child.kill()
      await once(child, 'exit')
    }
  rmSync(temp, { recursive: true, force: true })
})

const post = (lane, path, body, token, headers = {}) =>
  fetch(lane.origin + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
async function session(lane, account = {}) {
  const r = await post(lane, '/lane/sessions', account)
  assert.equal(r.status, 201)
  const { token, expiresAt } = await r.json()
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  assert(Date.parse(expiresAt) > Date.now())
  return token
}
// The repository's own JSON-RPC client shape (see server/handlers.js).
async function rpc(lane, token, method, params = {}) {
  const r = await post(
    lane,
    '/lane/mcp',
    { jsonrpc: '2.0', id: randomUUID(), method, params },
    token,
  )
  return { status: r.status, body: r.status === 200 ? await r.json() : null }
}
const call = (lane, token, name, args) =>
  rpc(lane, token, 'tools/call', { name, arguments: args })
const listed = async (lane, token) =>
  (await rpc(lane, token, 'tools/list')).body.result.tools.map((t) => t.name)
function setTier(lane, name, tier) {
  const { digest } = lane.state
  policy(lane.state, { digest, name, tier })
}
const tasks = (lane) => {
  const db = new DatabaseSync(lane.folder + '/data/db.sqlite', {
    readOnly: true,
  })
  try {
    return db.prepare('SELECT id, title FROM tasks ORDER BY id').all()
  } finally {
    db.close()
  }
}

// Permission denials come first: these are the bet's kill criterion.
test('a call with no session is refused', async () => {
  for (const lane of Object.values(lanes)) {
    const bare = await rpc(lane, null, 'tools/list')
    assert.equal(bare.status, 401)
    const forged = await call(lane, 'x'.repeat(43), 'read_table_records', {
      page: '/',
    })
    assert.equal(forged.status, 401)
    const rest = await post(lane, '/lane/jobs/read_table_records', {
      page: '/',
    })
    assert.equal(rest.status, 401)
    assert.match(rest.headers.get('www-authenticate'), /^Bearer/)
  }
})

test('a manual job and the approved-write commit are never exposed', async () => {
  const lane = lanes.kanboard
  setTier(lane, commitAction, 'approved_write')
  try {
    const token = await session(lane, member)
    const names = await listed(lane, token)
    assert(names.includes('draft_dashboard_search'))
    for (const hidden of ['manage_project_permissions', commitAction]) {
      assert(!names.includes(hidden), hidden)
      const r = await call(lane, token, hidden, { page: dashboard })
      assert.equal(r.body.error.code, -32602)
      const rest = await post(
        lane,
        '/lane/jobs/' + hidden,
        { page: dashboard },
        token,
      )
      assert.equal(rest.status, 404)
    }
    const spec = await (await fetch(lane.origin + '/openapi.json')).json()
    assert(spec.paths['/lane/jobs/draft_dashboard_search'].post)
    assert(!spec.paths['/lane/jobs/manage_project_permissions'])
    assert(!spec.paths['/lane/jobs/' + commitAction])
  } finally {
    setTier(lane, commitAction, 'disabled')
  }
})

test('a job switched Off in policy is refused on every transport', async () => {
  const lane = lanes.kanboard
  const token = await session(lane, member)
  setTier(lane, 'board_task_records', 'disabled')
  try {
    assert(!(await listed(lane, token)).includes('board_task_records'))
    const r = await call(lane, token, 'board_task_records', { page: ownBoard })
    assert.equal(r.body.error.code, -32003)
    const rest = await post(
      lane,
      '/lane/jobs/board_task_records',
      { page: ownBoard },
      token,
    )
    assert.equal(rest.status, 403)
    assert.equal((await rest.json()).receipt.outcome, 'refused')
  } finally {
    setTier(lane, 'board_task_records', 'read')
  }
  const back = await call(lane, token, 'board_task_records', { page: ownBoard })
  assert.equal(back.body.result.structuredContent.ok, true)
})

test('an unauthorised Kanboard role gets the same 403 denial as WebMCP', async () => {
  const lane = lanes.kanboard
  const token = await session(lane, member)
  // Positive control: the member reads the board they belong to.
  const own = await call(lane, token, 'board_task_records', { page: ownBoard })
  assert.equal(own.body.result.isError, false)
  assert(own.body.result.structuredContent.tasks.length >= 2)
  const lanePrivate = await call(lane, token, 'board_task_records', {
    page: privateBoard,
  })
  const viaLane = lanePrivate.body.result
  assert.equal(viaLane.isError, true)
  assert.equal(viaLane.structuredContent.httpStatus, 403)
  const rest = await post(
    lane,
    '/lane/jobs/board_task_records',
    { page: privateBoard },
    token,
  )
  assert.equal(rest.status, 403)

  // The same member in the in-browser WebMCP lane.
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
  })
  try {
    const page = await browser.newPage()
    const cdp = await page.context().newCDPSession(page)
    const tools = new Map()
    cdp.on('WebMCP.toolsAdded', ({ tools: added }) =>
      added.forEach((t) => tools.set(t.name, t)),
    )
    await cdp.send('WebMCP.enable')
    await page.goto(lane.app)
    await page.locator('input[name=username]').fill(member.username)
    await page.locator('input[name=password]').fill(member.password)
    await Promise.all([
      page.waitForNavigation(),
      page.locator('input[name=password]').press('Enter'),
    ])
    tools.clear()
    const response = await page.goto(new URL(privateBoard, lane.app).href)
    assert.equal(response.status(), 403)
    await page.waitForFunction(() => true)
    for (let i = 0; i < 50 && !tools.has('board_task_records'); i++)
      await new Promise((r) => setTimeout(r, 100))
    const frameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
    const reply = await invokeBrowser(cdp, {
      frameId,
      toolId: tools.get('board_task_records').toolId,
      input: {},
    })
    const output =
      typeof reply.output === 'string' ? JSON.parse(reply.output) : reply.output
    const viaWebMCP = JSON.parse(output.content[0].text)
    assert.equal(viaWebMCP.ok, false)
    const { httpStatus, ...denial } = viaLane.structuredContent
    assert.deepEqual(denial, viaWebMCP)
  } finally {
    await browser.close()
  }
})

test('a draft job fills the field and never submits', async () => {
  const lane = lanes.kanboard
  const token = await session(lane, member)
  const before = tasks(lane)
  const value = 'status:open lane-' + randomUUID().slice(0, 8)
  const r = await call(lane, token, 'draft_dashboard_search', {
    page: dashboard,
    value,
  })
  const result = r.body.result
  assert.equal(result.isError, false, JSON.stringify(result))
  assert.equal(result.structuredContent.drafted, true)
  assert.equal(result._meta.receipt.submitted, false)
  assert.deepEqual(result._meta.receipt.blocked, [])
  assert.deepEqual(tasks(lane), before)
  // Logs keep hashes, never arguments or page content.
  const log = readFileSync(
    temp + '/lane/kanboard/draft_dashboard_search.jsonl',
    'utf8',
  )
  assert(!log.includes(value))
  assert(!log.includes(token))
})

test('arguments are validated, sized and rate-limited', async () => {
  const lane = lanes.kanboard
  const token = await session(lane, member)
  for (const args of [
    { page: dashboard, value: 'x'.repeat(192) },
    { page: dashboard, value: 'ok', extra: true },
    { page: 'https://example.org/', value: 'ok' },
    { page: '//example.org/', value: 'ok' },
    { value: 'ok' },
  ]) {
    const r = await call(lane, token, 'draft_dashboard_search', args)
    assert.equal(r.body.error.code, -32602, JSON.stringify(args))
  }
  const big = await post(
    lane,
    '/lane/mcp',
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
      params: { pad: 'x'.repeat(70000) },
    },
    token,
  )
  assert.equal(big.status, 413)
  const statuses = []
  for (let i = 0; i < 14; i++)
    statuses.push(
      (await call(lane, token, 'draft_dashboard_search', { value: 'ok' }))
        .status,
    )
  assert(statuses.includes(429), statuses.join())
})

test('receipts and per-job call logs are recorded and read-only', async () => {
  const lane = lanes.kanboard
  const token = await session(lane, member)
  const log = await fetch(lane.origin + '/lane/jobs/board_task_records/calls', {
    headers: { Authorization: 'Bearer ' + token },
  })
  assert.equal(log.status, 200)
  const { calls } = await log.json()
  const outcomes = new Set(calls.map((c) => c.outcome))
  for (const o of ['ok', 'denied', 'refused']) assert(outcomes.has(o), o)
  for (const c of calls) {
    assert.equal(c.job, 'board_task_records')
    assert.equal(c.release.digest, lane.state.digest)
    assert.match(c.argsHash, /^[a-f0-9]{64}$/)
    assert(c.policy.tier && c.policy.ceiling === 'read')
    assert(!Number.isNaN(Date.parse(c.time)))
    if (c.outcome !== 'refused') assert.match(c.resultHash, /^[a-f0-9]{64}$/)
  }
  const receipts = readdirSync(temp + '/lane/kanboard/receipts')
  assert(receipts.length >= calls.length)
  const write = await post(
    lane,
    '/lane/jobs/board_task_records/calls',
    {},
    token,
  )
  assert.equal(write.status, 405)
})

test('a Datasette read and a Kanboard draft work from two MCP clients and OpenAPI', async () => {
  const data = lanes.datasette
  const board = lanes.kanboard
  const anon = await session(data)
  const page = '/branch_directory/branches'
  // Client 1: the repository's JSON-RPC shape.
  const viaRpc = await call(data, anon, 'read_table_records', { page })
  const rows = viaRpc.body.result.structuredContent.rows.flat().join(' ')
  assert(rows.includes('Juniper Branch'), rows)
  assert.equal(
    viaRpc.body.result._meta.receipt.release.digest,
    data.state.digest,
  )
  // OpenAPI.
  const spec = await (await fetch(data.origin + '/openapi.json')).json()
  const op = spec.paths['/lane/jobs/read_table_records'].post
  assert.deepEqual(op.security, [{ lane: [] }])
  const rest = await post(data, '/lane/jobs/read_table_records', { page }, anon)
  assert.equal(rest.status, 200)
  assert.deepEqual(
    (await rest.json()).result.rows,
    viaRpc.body.result.structuredContent.rows,
  )
  // Client 2: the stock MCP TypeScript SDK client over Streamable HTTP.
  for (const [lane, token, name, args, check] of [
    [data, anon, 'read_table_records', { page }, (s) => s.rows.length === 3],
    [
      board,
      await session(board, member),
      'draft_dashboard_search',
      { page: dashboard, value: 'status:open' },
      (s) => s.drafted === true,
    ],
  ]) {
    const client = new Client({ name: 'stock-sdk-check', version: '1.0.0' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(lane.origin + '/lane/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + token } },
      }),
    )
    try {
      const { tools } = await client.listTools()
      assert(tools.some((t) => t.name === name))
      const out = await client.callTool({ name, arguments: args })
      assert.equal(out.isError, false)
      assert(
        check(out.structuredContent),
        JSON.stringify(out.structuredContent),
      )
    } finally {
      await client.close()
    }
  }
})

test('a job opens only the screens the release recorded it on', async () => {
  const board = lanes.kanboard
  const token = await session(board, member)
  // Same-origin GET pages that are not this job's screen are refused.
  for (const page of [
    ownBoard,
    '/?controller=UserListController&action=show',
    '/dashboard/1/tasks',
  ]) {
    const r = await call(board, token, 'draft_dashboard_search', {
      page,
      value: 'ok',
    })
    assert.equal(r.body.error.code, -32602, page)
    assert.match(r.body.error.message, /only opens its own screens/)
  }
  const extra = await post(
    board,
    '/lane/jobs/board_task_records',
    { page: ownBoard + '&controller=DashboardController' },
    token,
  )
  assert.equal(extra.status, 400)
  // A recorded screen with another record number is still allowed.
  const other = await call(board, token, 'board_task_records', {
    page: '/?controller=BoardViewController&action=show&project_id=3',
  })
  assert.equal(other.body.error, undefined)
  const data = lanes.datasette
  const anon = await session(data)
  for (const page of [
    '/-/versions',
    '/branch_directory/branches.json',
    '/branch_directory/branches?_shape=array',
  ]) {
    const r = await call(data, anon, 'read_table_records', { page })
    assert.equal(r.body.error.code, -32602, page)
  }
  const detail = await call(data, anon, 'read_record_detail', {
    page: '/branch_directory/branches/2',
  })
  assert.equal(detail.body.error, undefined)
  const { tools } = (await rpc(data, anon, 'tools/list')).body.result
  const described = tools.find((t) => t.name === 'read_table_records')
  assert.match(
    described.inputSchema.properties.page.description,
    /\/branch_directory\/branches/,
  )
})

test('the call log needs a signed-in session and is hash-chained', async () => {
  const data = lanes.datasette
  const anon = await session(data)
  await call(data, anon, 'read_table_records', {
    page: '/branch_directory/branches',
  })
  const refused = await fetch(
    data.origin + '/lane/jobs/read_table_records/calls',
    { headers: { Authorization: 'Bearer ' + anon } },
  )
  assert.equal(refused.status, 403)
  const board = lanes.kanboard
  const token = await session(board, member)
  await call(board, token, 'board_task_records', { page: ownBoard })
  const r = await fetch(board.origin + '/lane/jobs/board_task_records/calls', {
    headers: { Authorization: 'Bearer ' + token },
  })
  assert.equal(r.status, 200)
  const { calls, chain } = await r.json()
  assert.equal(chain.verified, true)
  assert(calls.length >= 2)
  const hash = (v) =>
    createHash('sha256').update(JSON.stringify(v)).digest('hex')
  let previous = null
  for (const { receiptHash, ...entry } of calls) {
    assert.equal(entry.previousHash, previous)
    assert.equal(hash(entry), receiptHash)
    previous = receiptHash
  }
  assert.equal(chain.head, previous)
  // An edited entry breaks the chain.
  const { verifyCalls } = await import('../server/job-lane.mjs')
  const tampered = calls.map((c) => ({ ...c }))
  tampered[0].outcome = tampered[0].outcome === 'ok' ? 'denied' : 'ok'
  assert.equal(verifyCalls(tampered).verified, false)
  assert.equal(verifyCalls(calls.slice(1)).verified, false)
})
