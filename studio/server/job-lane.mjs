import http from 'node:http'
import { once } from 'node:events'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import Ajv from 'ajv'
import { chromium } from 'playwright-core'
import { policy } from './policy.mjs'
import { invokeBrowser } from './evidence.mjs'
import { profile } from './project.mjs'
import { signInAs } from './session.mjs'
import { RpcError, protocolVersion, toolResult } from './mcp.mjs'
import { openapi, registerLane } from './openapi.mjs'

// Server-side lane: ordinary MCP and OpenAPI clients call a release's approved
// read and draft jobs. Each call runs the release's own WebMCP tool in a
// headless page that carries the caller's own application session, so the
// application still decides what that user may see. Passwords are used once
// to sign in and dropped; session cookies stay in browser memory only.
const limit = {
  body: 16384,
  args: 4096,
  sessions: 32,
  idle: 15 * 60000,
  lifetime: 2 * 3600000,
  rate: Number(process.env.OAW_LANE_RATE || 30),
  opens: 10,
  navigation: 10000,
  invoke: 8000,
}
const sha256 = (v) =>
  createHash('sha256')
    .update(typeof v === 'string' ? v : JSON.stringify(v ?? null))
    .digest('hex')
const slug = (title) => title.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const ajv = new Ajv({ strict: false })
const validators = new Map()
function validate(schema, value) {
  const key = JSON.stringify(schema)
  if (!validators.has(key)) validators.set(key, ajv.compile(schema))
  return validators.get(key)(value)
}
class Refusal extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

let chrome = null
const browser = () =>
  (chrome ??= chromium.launch({
    channel: 'chrome',
    args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
  }))

// Read the release's registered WebMCP tools the way a browser agent sees
// them. Release code never runs in this process.
async function registered(page, wanted, timeout = 6000) {
  const cdp = await page.context().newCDPSession(page)
  const tools = new Map()
  cdp.on('WebMCP.toolsAdded', ({ tools: added }) =>
    added.forEach((t) => tools.set(t.name, t)),
  )
  cdp.on('WebMCP.toolsRemoved', ({ tools: removed }) =>
    (removed || []).forEach((t) => tools.delete(t.name ?? t)),
  )
  await cdp.send('WebMCP.enable')
  const until = async () => {
    for (let n = 0; n < timeout / 100; n++) {
      if (wanted.every((w) => tools.has(w))) return
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return { cdp, tools, until }
}
// A screen pattern is a recorded path or query route; {id} stands for a
// numeric record id. Recorded paths are generalised the same way, so a job
// recorded on /items/1 may open /items/2 but nothing else.
const generalise = (path) =>
  path.replace(/(?<=\/)\d+(?=\/|$)/g, '{id}').replace(/=\d+(?=&|$)/g, '={id}')
const part = (expected, actual) =>
  expected === actual || (expected === '{id}' && /^\d+$/.test(actual ?? ''))
function screenMatches(pattern, url) {
  const wanted = new URL(pattern, 'http://screen')
  const trim = (p) => (p.length > 1 ? p.replace(/\/$/, '') : p)
  const a = trim(decodeURIComponent(wanted.pathname)).split('/')
  const b = trim(url.pathname).split('/')
  if (a.length !== b.length || !a.every((x, i) => part(x, b[i]))) return false
  const keys = [...wanted.searchParams.keys()]
  const got = [...url.searchParams.keys()]
  return (
    !url.hash &&
    keys.length === got.length &&
    keys.every(
      (k) =>
        url.searchParams.getAll(k).length === 1 &&
        part(
          decodeURIComponent(wanted.searchParams.get(k)),
          url.searchParams.get(k),
        ),
    )
  )
}
// Call logs are hash-chained like the policy journal: each entry names the
// hash of the one before it, so an edited or dropped entry breaks the chain.
export function verifyCalls(entries) {
  let previous = null
  let unchained = 0
  for (const [i, entry] of entries.entries()) {
    if (!Object.hasOwn(entry, 'previousHash')) {
      // Entries written before chaining began may only precede chained ones.
      if (entries.slice(0, i).some((e) => Object.hasOwn(e, 'previousHash')))
        return { verified: false, brokenAt: i, unchained }
      unchained++
      previous = entry.receiptHash ?? null
      continue
    }
    const { receiptHash, ...body } = entry
    if (entry.previousHash !== previous || sha256(body) !== receiptHash)
      return { verified: false, brokenAt: i, unchained }
    previous = receiptHash
  }
  return { verified: true, head: previous, length: entries.length, unchained }
}

const schemaOf = (tool) =>
  typeof tool.inputSchema === 'string'
    ? JSON.parse(tool.inputSchema)
    : tool.inputSchema

export function jobLane(origin, release) {
  const sessions = new Map()
  const opened = []
  let probe = { key: null, tools: new Map(), pending: null }

  function current() {
    const r = release()
    const appOrigin = new URL(r.app).origin
    const file = r.dir + '/recipe.json'
    const recipe = existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8'))
      : null
    return { ...r, appOrigin, start: recipe?.path ?? '/', recipe }
  }
  // Only rows whose ceiling is read or draft can ever be served. Manual jobs
  // and the approved-write commit never appear, whatever the policy says.
  function matrix(state) {
    if (!state.verified) return { rows: [], view: null }
    const view = policy(state)
    const effects = new Map(state.capabilities.map((c) => [c.name, c.effect]))
    const rows = view.matrix.filter(
      (row) =>
        ['read', 'draft'].includes(row.ceiling) &&
        effects.get(row.name) === row.ceiling &&
        /^[a-z][a-z0-9_]{0,63}$/.test(row.name),
    )
    return { rows, view }
  }
  const enabled = (rows) => rows.filter((r) => r.tier === r.ceiling)
  // Each job may open only the screens the release recorded it on: the
  // release evidence (a path, or a screen name resolved through the
  // profile's recorded screens) and the recipe checks for generated apps.
  function screens(r, name) {
    const found = new Set()
    const evidence = r.state.evidence?.[name]
    if (typeof evidence === 'string')
      for (const p of evidence.startsWith('/')
        ? [evidence]
        : (profile.screens?.[evidence] ?? []))
        found.add(generalise(p))
    if (r.recipe) {
      const check = r.recipe.checks?.find((c) => c.name === name)
      if (check) found.add(generalise(check.path ?? r.recipe.path ?? '/'))
    }
    return [...found].filter((p) => typeof p === 'string' && p.startsWith('/'))
  }
  async function discover(r) {
    const names = enabled(matrix(r.state).rows).map((row) => row.name)
    const key = r.state.digest + ':' + names.sort().join(',')
    if (probe.key === key) return probe.tools
    if (probe.pending?.key === key) return probe.pending.promise
    const promise = (async () => {
      const context = await (await browser()).newContext()
      try {
        const page = await context.newPage()
        await page.route('**/*', (route) =>
          new URL(route.request().url()).origin === r.appOrigin &&
          route.request().method() === 'GET'
            ? route.continue()
            : route.abort(),
        )
        const seen = await registered(page, names)
        await page.goto(new URL(r.start, r.appOrigin).href, {
          timeout: limit.navigation,
        })
        await seen.until()
        const tools = new Map()
        for (const name of names) {
          const tool = seen.tools.get(name)
          const schema = tool && schemaOf(tool)
          if (schema?.type === 'object' && !schema.properties?.page)
            tools.set(name, { description: tool.description, schema })
        }
        probe = { key, tools, pending: null }
        return tools
      } finally {
        await context.close()
      }
    })()
    probe.pending = { key, promise }
    try {
      return await promise
    } finally {
      if (probe.pending?.key === key) probe.pending = null
    }
  }
  function describe(name, effect, tool, pages) {
    const { properties = {}, required = [] } = tool.schema
    return {
      name,
      effect,
      description: tool.description,
      inputSchema: {
        type: 'object',
        properties: {
          page: {
            type: 'string',
            minLength: 1,
            maxLength: 512,
            pattern: '^/(?![/\\\\])',
            description:
              'Application path the job reads or drafts on, opened as you. ' +
              'Allowed screens ({id} is a record number): ' +
              pages.join(', '),
          },
          ...properties,
        },
        required: ['page', ...required],
        additionalProperties: false,
      },
    }
  }
  async function catalogue() {
    const r = current()
    const { rows } = matrix(r.state)
    const tools = await discover(r)
    return enabled(rows).flatMap((row) => {
      const pages = screens(r, row.name)
      return tools.has(row.name) && pages.length
        ? [describe(row.name, row.ceiling, tools.get(row.name), pages)]
        : []
    })
  }
  // OpenAPI is synchronous, so it reads the last discovery and filters it by
  // the live policy.
  registerLane(() => {
    try {
      const r = current()
      const rows = enabled(matrix(r.state).rows)
      discover(r).catch(() => {})
      return rows.flatMap((row) => {
        const pages = screens(r, row.name)
        return probe.tools.has(row.name) && pages.length
          ? [describe(row.name, row.ceiling, probe.tools.get(row.name), pages)]
          : []
      })
    } catch {
      return []
    }
  })

  const sweep = setInterval(() => {
    const now = Date.now()
    for (const [key, s] of sessions)
      if (s.expires < now || s.ends < now) close(key)
  }, 60000)
  sweep.unref()
  function close(key) {
    const s = sessions.get(key)
    sessions.delete(key)
    return s?.context.close().catch(() => {})
  }
  async function open(account) {
    const now = Date.now()
    while (opened.length && now - opened[0] > 60000) opened.shift()
    if (opened.length >= limit.opens || sessions.size >= limit.sessions)
      throw new Refusal(429, null, 'Too many sessions')
    opened.push(now)
    const r = current()
    const signIn = account.username !== undefined
    if (signIn && !profile.account)
      throw new Refusal(400, null, 'This application has no accounts')
    const context = await (
      await browser()
    ).newContext({
      serviceWorkers: 'block',
    })
    try {
      if (signIn) {
        const page = await context.newPage()
        await page.route('**/*', (route) =>
          new URL(route.request().url()).origin === r.appOrigin
            ? route.continue()
            : route.abort(),
        )
        page.setDefaultTimeout(limit.navigation)
        await signInAs(page, r.app, account).catch(() => {
          throw new Refusal(401, null, 'Sign-in failed')
        })
        await page.close()
      }
    } catch (e) {
      await context.close()
      throw e
    }
    const token = randomBytes(32).toString('base64url')
    const key = sha256(token)
    sessions.set(key, {
      id: key.slice(0, 16),
      signedIn: signIn,
      context,
      expires: now + limit.idle,
      ends: now + limit.lifetime,
      calls: [],
      queue: Promise.resolve(),
    })
    return { token, expiresAt: new Date(now + limit.idle).toISOString() }
  }
  function authenticate(req) {
    const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
      req.headers.authorization || '',
    )
    const key = match && sha256(match[1])
    const s = key && sessions.get(key)
    const now = Date.now()
    if (!s || s.expires < now || s.ends < now) {
      if (s) close(key)
      throw new Refusal(401, null, 'Lane session required')
    }
    s.expires = now + limit.idle
    s.calls = s.calls.filter((t) => now - t < 60000)
    if (s.calls.length >= limit.rate)
      throw new Refusal(429, null, 'Rate limit reached')
    s.calls.push(now)
    return { key, session: s }
  }

  const heads = new Map()
  function head(file) {
    if (!heads.has(file)) {
      const last = existsSync(file)
        ? readFileSync(file, 'utf8').trimEnd().split('\n').at(-1)
        : ''
      heads.set(file, last ? (JSON.parse(last).receiptHash ?? null) : null)
    }
    return heads.get(file)
  }
  function record(r, row, view, fields) {
    const app = slug(r.state.title)
    const folder = (process.env.OAW_LANE_DIR || 'runs/lane') + '/' + app
    const log = folder + '/' + row.name + '.jsonl'
    const receipt = {
      id: randomUUID(),
      job: row.name,
      effect: row.ceiling,
      release: { app, digest: r.state.digest },
      policy: {
        tier: row.tier,
        ceiling: row.ceiling,
        auditLength: view.audit.length,
        auditHead: view.audit.at(-1)?.entryHash ?? null,
      },
      ...fields,
      time: new Date().toISOString(),
      previousHash: head(log),
    }
    receipt.receiptHash = sha256(receipt)
    mkdirSync(folder + '/receipts', { recursive: true, mode: 0o700 })
    writeFileSync(
      folder + '/receipts/' + receipt.id + '.json',
      JSON.stringify(receipt, null, 2),
      { mode: 0o600, flag: 'wx' },
    )
    appendFileSync(log, JSON.stringify(receipt) + '\n', { mode: 0o600 })
    heads.set(log, receipt.receiptHash)
    return receipt
  }
  function target(page, appOrigin) {
    if (/[\u0000-\u001f\u007f\\]/.test(page)) return null
    const url = new URL(page, appOrigin)
    return url.origin === appOrigin ? url.href : null
  }

  async function execute(session, r, row, tool, page, args) {
    const tab = await session.context.newPage()
    tab.setDefaultTimeout(limit.navigation)
    const blocked = []
    let invoking = false
    try {
      await tab.route('**/*', (route) => {
        const request = route.request()
        const url = new URL(request.url())
        // The bridge's preview telemetry stays out of the outcomes ledger.
        if (url.origin === r.appOrigin && url.pathname === '/_oaw/interaction')
          return route.abort()
        if (
          url.origin !== r.appOrigin ||
          !['GET', 'HEAD'].includes(request.method()) ||
          (invoking && request.isNavigationRequest())
        ) {
          blocked.push(request.method() + ' ' + url.origin + url.pathname)
          return route.abort()
        }
        return route.continue()
      })
      const seen = await registered(tab, [row.name], 5000)
      const response = await tab.goto(page)
      const httpStatus = response?.status() ?? null
      await seen.until()
      const live = seen.tools.get(row.name)
      if (!live)
        return {
          httpStatus,
          blocked,
          data: { ok: false, reason: 'The job is not offered on this page.' },
        }
      // The page must register the same tool the lane advertised.
      if (!isDeepStrictEqual(schemaOf(live), tool.schema))
        throw Error('Release tool changed')
      const before = tab.url()
      invoking = true
      const frameId = (await seen.cdp.send('Page.getFrameTree')).frameTree.frame
        .id
      const reply = await invokeBrowser(
        seen.cdp,
        { frameId, toolId: live.toolId, input: args },
        limit.invoke,
      )
      invoking = false
      if (tab.url() !== before) blocked.push('navigation ' + tab.url())
      const output =
        typeof reply.output === 'string'
          ? JSON.parse(reply.output)
          : reply.output
      const data = JSON.parse(output.content[0].text)
      if (!object(data)) throw Error('Unexpected tool output')
      return { httpStatus, blocked, data }
    } finally {
      await tab.close().catch(() => {})
    }
  }

  // One entry point for MCP and OpenAPI so both enforce the same checks.
  async function call(auth, name, args, transport) {
    const r = current()
    const { rows, view } = matrix(r.state)
    const row = typeof name === 'string' && rows.find((x) => x.name === name)
    if (!row) throw new Refusal(404, -32602, 'Unknown job')
    const argsHash = sha256(args ?? null)
    const base = { transport, session: auth.session.id, argsHash }
    if (row.tier !== row.ceiling) {
      const receipt = record(r, row, view, {
        ...base,
        outcome: 'refused',
        reason: 'Switched off by policy',
        resultHash: null,
        httpStatus: null,
        submitted: false,
        blocked: [],
      })
      throw Object.assign(
        new Refusal(403, -32003, 'Job switched off by policy'),
        { receipt },
      )
    }
    const tools = await discover(r)
    const tool = tools.get(row.name)
    const pages = screens(r, row.name)
    const job = tool && describe(row.name, row.ceiling, tool, pages)
    const page =
      object(args) && typeof args.page === 'string'
        ? target(args.page, r.appOrigin)
        : null
    const { page: _, ...input } = object(args) ? args : {}
    if (
      !job ||
      !object(args) ||
      JSON.stringify(args).length > limit.args ||
      !validate(job.inputSchema, args) ||
      !validate(tool.schema, input) ||
      !page
    ) {
      const receipt = record(r, row, view, {
        ...base,
        outcome: 'refused',
        reason: 'Invalid arguments',
        resultHash: null,
        httpStatus: null,
        submitted: false,
        blocked: [],
      })
      throw Object.assign(new Refusal(400, -32602, 'Invalid parameters'), {
        receipt,
      })
    }
    if (!pages.some((p) => screenMatches(p, new URL(page)))) {
      const receipt = record(r, row, view, {
        ...base,
        outcome: 'refused',
        reason: 'Page not used by this job',
        resultHash: null,
        httpStatus: null,
        submitted: false,
        blocked: [],
      })
      throw Object.assign(
        new Refusal(
          400,
          -32602,
          'This job only opens its own screens: ' + pages.join(', '),
        ),
        { receipt },
      )
    }
    const started = Date.now()
    const run = auth.session.queue.then(() =>
      execute(auth.session, r, row, tool, page, input),
    )
    auth.session.queue = run.catch(() => {})
    let outcome
    try {
      const { httpStatus, blocked, data } = await run
      outcome = {
        data: { ...data, httpStatus },
        fields: {
          outcome: data.ok === true ? 'ok' : 'denied',
          httpStatus,
          blocked,
        },
      }
    } catch {
      outcome = {
        data: { ok: false, reason: 'The job could not run.' },
        fields: { outcome: 'error', httpStatus: null, blocked: [] },
      }
    }
    // Writes are aborted at the network layer, so nothing can be submitted.
    const receipt = record(r, row, view, {
      ...base,
      ...outcome.fields,
      resultHash: sha256(outcome.data),
      submitted: false,
      ms: Date.now() - started,
    })
    return { data: outcome.data, receipt }
  }

  async function rpc(auth, input) {
    if (
      !object(input) ||
      input.jsonrpc !== '2.0' ||
      typeof input.method !== 'string' ||
      (Object.hasOwn(input, 'id') &&
        typeof input.id !== 'string' &&
        !Number.isSafeInteger(input.id))
    )
      return {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid Request' },
      }
    const { id, method, params = {} } = input
    if (id === undefined) return null
    const reply = (result) => ({ jsonrpc: '2.0', id, result })
    const fail = (code, message) => ({
      jsonrpc: '2.0',
      id,
      error: { code, message },
    })
    if (!object(params)) return fail(-32602, 'Invalid params')
    try {
      switch (method) {
        case 'initialize':
          return reply({
            protocolVersion,
            serverInfo: { name: 'openagenticweb-job-lane', version: '1.0.0' },
            capabilities: { tools: {} },
          })
        case 'ping':
          return reply({})
        case 'tools/list':
          return reply({
            tools: (await catalogue()).map((job) => ({
              name: job.name,
              description: job.description,
              inputSchema: job.inputSchema,
              annotations: {
                readOnlyHint: job.effect === 'read',
                destructiveHint: false,
                openWorldHint: false,
              },
            })),
          })
        case 'tools/call': {
          const { data, receipt } = await call(
            auth,
            params.name,
            params.arguments === undefined ? {} : params.arguments,
            'mcp',
          )
          return reply(toolResult(data, receipt, data.ok !== true))
        }
        default:
          return fail(-32601, 'Method not found')
      }
    } catch (e) {
      if (e instanceof Refusal) return fail(e.code ?? -32602, e.message)
      if (e instanceof RpcError) return fail(e.code, e.message)
      return fail(-32603, 'Job lane unavailable')
    }
  }

  async function body(req, max) {
    if (
      req.headers['content-type']?.split(';')[0].trim().toLowerCase() !==
      'application/json'
    )
      throw new Refusal(415, null, 'JSON required')
    let size = 0
    const chunks = []
    for await (const chunk of req) {
      size += chunk.length
      if (size > max) throw new Refusal(413, null, 'Request too large')
      chunks.push(chunk)
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString() || '{}')
    } catch {
      throw new Refusal(400, -32700, 'Parse error')
    }
  }

  async function handle(req, res) {
    const path = new URL(req.url, origin).pathname
    if (
      path !== '/lane/mcp' &&
      path !== '/lane/sessions' &&
      !path.startsWith('/lane/jobs')
    )
      return false
    const send = (status, value, headers = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...headers,
      })
      res.end(value === undefined ? undefined : JSON.stringify(value))
      return true
    }
    try {
      if (req.headers.origin && req.headers.origin !== origin)
        return send(403, {})
      if (path === '/lane/sessions') {
        if (req.method === 'DELETE') {
          const { key } = authenticate(req)
          await close(key)
          return send(204)
        }
        if (req.method !== 'POST')
          return send(405, {}, { Allow: 'POST, DELETE' })
        const account = await body(req, 1024)
        const keys = Object.keys(account ?? {})
        if (
          !object(account) ||
          !(
            keys.length === 0 ||
            (keys.length === 2 &&
              typeof account.username === 'string' &&
              typeof account.password === 'string' &&
              account.username.length >= 1 &&
              account.username.length <= 128 &&
              account.password.length >= 1 &&
              account.password.length <= 256)
          )
        )
          return send(400, { error: 'Send {} or a username and password' })
        return send(201, await open(account))
      }
      if (path === '/lane/mcp') {
        if (req.method !== 'POST') return send(405, {}, { Allow: 'POST' })
        const auth = authenticate(req)
        const input = await body(req, limit.body)
        if (Array.isArray(input))
          return send(400, {
            jsonrpc: '2.0',
            id: null,
            error: { code: -32600, message: 'Batches are not supported' },
          })
        const result = await rpc(auth, input)
        return result ? send(200, result) : send(202)
      }
      if (path === '/lane/jobs') {
        if (req.method !== 'GET') return send(405, {}, { Allow: 'GET' })
        authenticate(req)
        return send(200, { jobs: await catalogue() })
      }
      const match = /^\/lane\/jobs\/([a-z][a-z0-9_]{0,63})(\/calls)?$/.exec(
        path,
      )
      if (!match) return send(404, {})
      const [, name, log] = match
      if (log) {
        if (req.method !== 'GET') return send(405, {}, { Allow: 'GET' })
        const { session } = authenticate(req)
        // The log shows who used which job, so an anonymous session that
        // anyone can open may not read it.
        if (!session.signedIn)
          return send(403, {
            error: 'Sign in with an application account to read the call log',
          })
        const r = current()
        if (!matrix(r.state).rows.some((row) => row.name === name))
          return send(404, {})
        const file =
          (process.env.OAW_LANE_DIR || 'runs/lane') +
          '/' +
          slug(r.state.title) +
          '/' +
          name +
          '.jsonl'
        const all = existsSync(file)
          ? readFileSync(file, 'utf8')
              .trimEnd()
              .split('\n')
              .filter(Boolean)
              .map((l) => JSON.parse(l))
          : []
        return send(200, {
          job: name,
          calls: all.slice(-500),
          chain: verifyCalls(all),
        })
      }
      if (req.method !== 'POST') return send(405, {}, { Allow: 'POST' })
      const auth = authenticate(req)
      const args = await body(req, limit.body)
      try {
        const { data, receipt } = await call(auth, name, args, 'openapi')
        const denied = data.httpStatus === 401 || data.httpStatus === 403
        return send(receipt.outcome === 'error' ? 502 : denied ? 403 : 200, {
          result: data,
          receipt,
        })
      } catch (e) {
        if (e instanceof Refusal && e.receipt)
          return send(e.status, { error: e.message, receipt: e.receipt })
        throw e
      }
    } catch (e) {
      if (e instanceof Refusal)
        return send(
          e.status,
          { error: e.message },
          e.status === 401
            ? { 'WWW-Authenticate': 'Bearer realm="oaw-lane"' }
            : {},
        )
      console.error('Job lane', e.name, e.message.slice(0, 120))
      return res.headersSent ? res.end() : send(500, {})
    }
  }
  handle.ready = () => catalogue()
  handle.close = async () => {
    clearInterval(sweep)
    await Promise.all([...sessions.keys()].map(close))
    if (chrome) await (await chrome).close().catch(() => {})
    chrome = null
  }
  return handle
}

// Standalone lane for one release, for tests and for running beside Studio.
async function standalone() {
  const { snapshot, apply, launch, json, hash, read } =
    await import('./project.mjs')
  const { instrument } = await import('./preview.mjs')
  const dir = profile.release
  const state = json(dir + '/state.json')
  if (
    state.revision !== profile.revision ||
    hash(read(dir + '/conversion.patch')) !== state.digest ||
    !state.verified
  )
    throw Error('Unverified release')
  const folder = 'runs/lane-' + randomUUID()
  snapshot(folder)
  apply(folder, dir)
  let portal
  if (['python', 'node'].includes(profile.runtime)) {
    const { prepare } = await import('./runtime.mjs')
    portal = await instrument(await prepare(folder, dir), state)
  } else {
    const app = await launch(folder)
    try {
      const { seed } = await import('../' + profile.acceptance)
      seed(folder)
      portal = await instrument({ ...app, folder }, state)
    } catch (e) {
      app.child.kill()
      throw e
    }
  }
  const port = Number(process.env.OAW_PORT || 5200)
  const host = '127.0.0.1:' + port
  const origin = 'http://' + host
  const lane = jobLane(origin, () => ({ state, dir, app: portal.url }))
  const server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.headers.host !== host) {
      res.writeHead(403)
      return res.end()
    }
    if (req.method === 'GET' && req.url === '/openapi.json') {
      await lane.ready().catch(() => {})
      res.writeHead(200, { 'Content-Type': 'application/json' })
      return res.end(JSON.stringify(openapi(origin, true)))
    }
    if (!(await lane(req, res))) {
      res.writeHead(404)
      res.end()
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  console.log(JSON.stringify({ origin, app: portal.url, folder, release: dir }))
  let stopping = false
  async function stop() {
    if (stopping) return
    stopping = true
    server.close()
    server.closeAllConnections()
    await lane.close()
    portal.child.kill()
    rmSync(folder, { recursive: true, force: true })
    process.exit(0)
  }
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop)
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await standalone()
