import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, createVerify, generateKeyPairSync } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import { affectedJobs, releases } from '../guard/jobs.mjs'
import { appJwt, githubClient } from '../guard/github.mjs'
import {
  checkName,
  createGuard,
  listen,
  sandboxCommand,
  sandboxReady,
  sandboxRunner,
  verifySignature,
} from '../guard/server.mjs'

// A per-run value, never a real secret.
const secret = 'guard-test-' + process.pid + '-' + Date.now()
const fixture = readFileSync('guard/fixtures/pull_request.opened.json')
const kanboard = releases().find((a) => a.repo === 'kanboard/kanboard')
const sign = (body, key = secret) =>
  'sha256=' + createHmac('sha256', key).update(body).digest('hex')
const port = 5300 + (process.pid % 90)
let server, guard, calls, logs, runnerCalls, runnerResult

function fakeClient(files) {
  return {
    async createCheckRun(args) {
      calls.push(['create', args])
      return { id: 99 }
    },
    async updateCheckRun(args) {
      calls.push(['update', args])
      return { id: args.id }
    },
    async listPullFiles(args) {
      calls.push(['files', args])
      return files()
    },
  }
}
let prFiles = []
function reset(options = {}) {
  calls = []
  logs = []
  runnerCalls = []
  guard = createGuard({
    secret,
    client: fakeClient(() => prFiles),
    runner: async (input) => {
      runnerCalls.push(input)
      return runnerResult
    },
    log: (...args) => logs.push(JSON.stringify(args)),
    ...options,
  })
}
async function deliver(body, headers = {}) {
  const raw = Buffer.from(
    typeof body === 'string' ? body : JSON.stringify(body),
  )
  const response = await fetch('http://127.0.0.1:' + port + '/webhook', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-github-event': 'pull_request',
      'x-github-delivery': crypto.randomUUID(),
      'x-hub-signature-256': sign(raw),
      ...headers,
    },
    body: raw,
  })
  await guard.settled()
  return response
}
before(async () => {
  reset()
  server = await listen({ handle: (req, res) => guard.handle(req, res) }, port)
})
after(() => new Promise((done) => server.close(done)))

test('signature check uses the raw body and fails closed', () => {
  const raw = Buffer.from('{"a":1}')
  assert(verifySignature(secret, raw, sign(raw)))
  assert(!verifySignature(secret, Buffer.from('{"a": 1}'), sign(raw)))
  assert(!verifySignature(secret, raw, sign(raw, 'other')))
  assert(!verifySignature(secret, raw, sign(raw).slice(0, -2)))
  assert(!verifySignature(secret, raw, undefined))
  assert(!verifySignature('', raw, sign(raw, '')))
  assert.throws(() => createGuard({ client: {} }), /secret is required/)
})

test('changed files map to affected Kanboard jobs', () => {
  const names = (files) =>
    affectedJobs(kanboard, files)
      .map((j) => j.name)
      .sort()
  assert.deepEqual(names(['app/Template/dashboard/overview.php']), [
    'draft_dashboard_search',
    'overview_grouped_assignments',
    'overview_project_totals',
  ])
  const all = kanboard.jobs.map((j) => j.name).sort()
  assert.equal(all.length, 11)
  assert.deepEqual(names(['app/Template/layout.php']), all)
  assert.deepEqual(names(['assets/css/light.min.css']), all)
  assert.deepEqual(names([kanboard.asset]), all)
  assert.deepEqual(names(['README.md', 'app/Model/TaskModel.php']), [])
  const [job] = affectedJobs(kanboard, ['app/Template/task/show.php'])
  assert.deepEqual(job.reasons, ['source'])
})

test('rejected and ignored deliveries post nothing', async () => {
  reset()
  const body = JSON.parse(fixture)
  let response = await deliver(body, { 'x-hub-signature-256': sign('x') })
  assert.equal(response.status, 401)
  response = await deliver('{bad', {})
  assert.equal(response.status, 400)
  response = await deliver(body, { 'x-github-event': 'ping' })
  assert.equal(response.status, 200)
  response = await deliver({ ...body, action: 'closed' })
  assert.equal(response.status, 204)
  response = await deliver({
    ...body,
    repository: { full_name: 'someone/unrelated' },
  })
  assert.equal(response.status, 202)
  assert.equal(calls.length, 0)
  assert.deepEqual(guard.results.at(-1), {
    ignored: 'repository not mapped to a release',
  })
  const get = await fetch('http://127.0.0.1:' + port + '/webhook')
  assert.equal(get.status, 405)
})

test('broken jobs fail the check run and ask for repair approval', async () => {
  reset()
  prFiles = ['app/Template/dashboard/overview.php', 'README.md']
  runnerResult = {
    applied: true,
    tools: {
      ok: false,
      broken: ['overview_project_totals'],
      denials: {},
      error: 'overview_project_totals {"ok":false}',
    },
    plain: { ok: true, failures: [] },
  }
  const delivery = 'delivery-' + Date.now()
  const response = await deliver(fixture.toString(), {
    'x-github-delivery': delivery,
  })
  assert.equal(response.status, 202)
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['create', 'files', 'update'],
  )
  const [, create] = calls[0]
  assert.deepEqual(create, {
    owner: 'kanboard',
    repo: 'kanboard',
    installationId: 1234,
    body: {
      name: checkName,
      head_sha: '1111111111111111111111111111111111111111',
      status: 'in_progress',
    },
  })
  assert.deepEqual(runnerCalls[0].jobs.map((j) => j.name).sort(), [
    'draft_dashboard_search',
    'overview_grouped_assignments',
    'overview_project_totals',
  ])
  const { body } = calls[2][1]
  assert.equal(calls[2][1].id, 99)
  assert.equal(body.status, 'completed')
  assert.equal(body.conclusion, 'failure')
  assert.match(body.output.title, /1 tools broke; repair needs approval/)
  assert.match(body.output.text, /Broken tools: `overview_project_totals`/)
  assert.match(body.output.text, /Proposed repair \(proposed, required\)/)
  assert.match(body.output.text, /would not have caught this/)
  assert.doesNotMatch(body.output.summary, /Auto-disable/)
  const result = guard.results.at(-1)
  assert.deepEqual(result.disable, [])
  assert.equal(result.repair.approval, 'required')
  // A redelivered event is not processed twice.
  const again = await deliver(fixture.toString(), {
    'x-github-delivery': delivery,
  })
  assert.equal(again.status, 204)
  assert.equal(calls.length, 3)
  assert(logs.every((line) => !line.includes(secret)))
})

test('auto-disable policy is off by default and names tools when on', async () => {
  reset({ autoDisable: true })
  prFiles = ['app/Template/dashboard/overview.php']
  runnerResult = {
    applied: true,
    tools: { ok: false, broken: ['overview_project_totals'], denials: {} },
  }
  await deliver(fixture.toString())
  const result = guard.results.at(-1)
  assert.deepEqual(result.disable, ['overview_project_totals'])
  assert.match(
    result.check.output.summary,
    /Auto-disable policy is on: overview_project_totals/,
  )
})

test('passing, unaffected, unapplied and fork pull requests', async () => {
  reset()
  prFiles = ['README.md']
  await deliver(fixture.toString())
  assert.equal(runnerCalls.length, 0)
  assert.equal(guard.results.at(-1).check.conclusion, 'success')
  assert.equal(
    guard.results.at(-1).check.output.title,
    'No release jobs affected',
  )

  prFiles = ['app/Template/task/show.php']
  runnerResult = { applied: true, tools: { ok: true, broken: [] } }
  await deliver(fixture.toString())
  assert.equal(guard.results.at(-1).check.conclusion, 'success')

  runnerResult = { applied: false }
  await deliver(fixture.toString())
  assert.equal(guard.results.at(-1).check.conclusion, 'neutral')

  reset({
    runner: async () => {
      throw Error('runner exploded')
    },
  })
  await deliver(fixture.toString())
  assert.equal(guard.results.at(-1).check.conclusion, 'neutral')
  assert.equal(
    guard.results.at(-1).check.output.title,
    'Drift Guard could not run',
  )
  assert(logs.some((l) => l.includes('runner exploded')))

  reset()
  const fork = JSON.parse(fixture)
  fork.pull_request.head.repo = { full_name: 'stranger/kanboard' }
  await deliver(fork)
  assert.equal(runnerCalls.length, 0)
  assert.equal(guard.results.at(-1).check.conclusion, 'neutral')
  assert.equal(
    guard.results.at(-1).check.output.title,
    'Fork pull request not checked',
  )
})

test('GitHub client signs an app JWT and caches installation tokens', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
  })
  const jwt = appJwt('123', privateKey, 1_700_000_000_000)
  const [head, payload, signature] = jwt.split('.')
  assert(
    createVerify('RSA-SHA256')
      .update(head + '.' + payload)
      .verify(publicKey, signature, 'base64url'),
  )
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url')), {
    iat: 1_699_999_940,
    exp: 1_700_000_480,
    iss: '123',
  })
  const requests = []
  const fetch = async (url, init) => {
    requests.push([init.method, url.replace('https://api.github.com', '')])
    const ok = (value) => new Response(JSON.stringify(value), { status: 200 })
    if (url.endsWith('/access_tokens'))
      return ok({
        token: 'installation-token',
        expires_at: '2099-01-01T00:00:00Z',
      })
    if (url.includes('/files'))
      return ok(
        url.endsWith('page=1')
          ? Array.from({ length: 100 }, (_, i) => ({ filename: 'f' + i }))
          : [{ filename: 'last' }],
      )
    return ok({ id: 5 })
  }
  const client = githubClient({ appId: '123', privateKey, fetch })
  const where = { owner: 'kanboard', repo: 'kanboard', installationId: 1234 }
  const files = await client.listPullFiles({ ...where, number: 7 })
  assert.equal(files.length, 101)
  await client.createCheckRun({ ...where, body: { name: checkName } })
  await client.updateCheckRun({
    ...where,
    id: 5,
    body: { status: 'completed' },
  })
  assert.deepEqual(requests, [
    ['POST', '/app/installations/1234/access_tokens'],
    ['GET', '/repos/kanboard/kanboard/pulls/7/files?per_page=100&page=1'],
    ['GET', '/repos/kanboard/kanboard/pulls/7/files?per_page=100&page=2'],
    ['POST', '/repos/kanboard/kanboard/check-runs'],
    ['PATCH', '/repos/kanboard/kanboard/check-runs/5'],
  ])
  await assert.rejects(
    client.createCheckRun({ ...where, owner: '../x', body: {} }),
    /Invalid repository segment/,
  )
  assert.throws(() => githubClient({ appId: '1' }), /private key are required/)
})

// Sandbox gate. No Docker and no pull request code: the readiness probe and the
// sandbox command are injected, and the source preparation is a stub.
const brokenOverview = {
  name: 'overview_project_totals',
  page: true,
  tool: false,
  error: 'read failed',
}
function fakeSandbox(output) {
  const seen = []
  // The fake prints a noise line, then the result, and records its arguments.
  const work = mkdtempSync(tmpdir() + '/guard-test-')
  const runner = sandboxRunner({
    dir: work + '/',
    prepare: async (input) => {
      seen.push(input)
      return { applied: true, source: input.work + '/app' }
    },
    command: [
      process.execPath,
      '-e',
      'const [,...a]=process.argv;console.log("noise");console.log(JSON.stringify(' +
        JSON.stringify(output) +
        '));require("node:fs").writeFileSync(' +
        JSON.stringify(work + '/argv.json') +
        ',JSON.stringify(a))',
    ],
  })
  return {
    runner,
    seen,
    argv: () => JSON.parse(readFileSync(work + '/argv.json', 'utf8')),
    done: () => rmSync(work, { recursive: true, force: true }),
  }
}

test('sandbox ready: the PR app runs through the sandbox command', async () => {
  const fake = fakeSandbox({
    ok: false,
    stage: 'checks',
    reason: 'checks-failed',
    checks: [
      brokenOverview,
      { name: 'overview_grouped_assignments', page: true, tool: true },
      { name: 'draft_dashboard_search', page: true, tool: true },
    ],
  })
  const probes = []
  reset({
    runner: undefined,
    hostRunner: async () => assert.fail('host runner must not run'),
    sandboxReady: async (app) => (probes.push(app.repo), { ready: true }),
    sandboxRunner: fake.runner,
  })
  prFiles = ['app/Template/dashboard/overview.php']
  try {
    await deliver(fixture.toString())
    assert.deepEqual(probes, ['kanboard/kanboard'])
    assert.equal(fake.seen.length, 1)
    const argv = fake.argv()
    assert.equal(argv[0], 'check')
    assert.equal(
      argv[argv.indexOf('--release') + 1],
      process.cwd() + '/releases/kanboard',
    )
    assert(argv[argv.indexOf('--app') + 1].endsWith('/app'))
    const { check } = guard.results.at(-1)
    assert.equal(check.conclusion, 'failure')
    assert.match(check.output.title, /1 tools broke/)
    assert.match(check.output.text, /Broken tools: `overview_project_totals`/)
  } finally {
    fake.done()
  }
  // The default command is the guard driver over the intake sandbox runner.
  assert(sandboxCommand.at(-1).endsWith('/guard/sandbox_check.py'))
  assert.match(
    readFileSync('guard/sandbox_check.py', 'utf8'),
    /from sandbox import runner/,
  )
})

test('sandbox results: untested tools stay neutral, sandbox faults cannot pass', async () => {
  let fake = fakeSandbox({
    ok: true,
    stage: 'checks',
    reason: 'ok',
    checks: [{ name: 'overview_project_totals', page: true, tool: true }],
  })
  reset({
    runner: undefined,
    sandboxReady: async () => ({ ready: true }),
    sandboxRunner: fake.runner,
  })
  prFiles = ['app/Template/dashboard/overview.php']
  try {
    await deliver(fixture.toString())
    const { check } = guard.results.at(-1)
    assert.equal(check.conclusion, 'neutral')
    assert.equal(check.output.title, '2 tools could not be tested')
    assert.match(check.output.text, /`draft_dashboard_search`/)
  } finally {
    fake.done()
  }
  fake = fakeSandbox({ ok: false, stage: 'install', reason: 'sandbox-error' })
  reset({
    runner: undefined,
    sandboxReady: async () => ({ ready: true }),
    sandboxRunner: fake.runner,
  })
  try {
    await deliver(fixture.toString())
    const { check } = guard.results.at(-1)
    assert.equal(check.conclusion, 'neutral')
    assert.equal(check.output.title, 'Drift Guard could not run')
    assert(logs.some((l) => l.includes('Sandbox could not run: sandbox-error')))
  } finally {
    fake.done()
  }
})

test('no sandbox: neutral sandbox-required, nothing runs', async () => {
  let ran = 0
  reset({
    runner: undefined,
    hostRunner: async () => ran++,
    sandboxRunner: async () => ran++,
    sandboxReady: async () => ({ ready: false, reason: 'docker-unavailable' }),
  })
  prFiles = ['app/Template/dashboard/overview.php']
  await deliver(fixture.toString())
  assert.equal(ran, 0)
  const result = guard.results.at(-1)
  assert.equal(result.reason, 'sandbox-required')
  assert.equal(result.check.conclusion, 'neutral')
  assert.equal(result.check.reason, undefined)
  assert.equal(result.check.output.title, 'Not tested: a sandbox is needed')
  assert.match(result.check.output.summary, /Docker is not running/)
  assert.match(result.check.output.summary, /OAW_GUARD_HOST_RUN=1/)
  assert.match(
    result.check.output.text,
    /^Reason: sandbox-required \(docker-unavailable\)/,
  )
  assert.deepEqual(calls.at(-1)[1].body, result.check)

  // A pull request that touches no tool's screen still passes without a sandbox.
  prFiles = ['README.md']
  await deliver(fixture.toString())
  assert.equal(guard.results.at(-1).check.conclusion, 'success')
})

test('OAW_GUARD_HOST_RUN keeps the host runner and skips the sandbox', async () => {
  let probed = 0
  reset({
    runner: undefined,
    hostRun: true,
    hostRunner: async (input) => {
      runnerCalls.push(input)
      return { applied: true, tools: { ok: true, broken: [] } }
    },
    sandboxReady: async () => (probed++, { ready: true }),
    sandboxRunner: async () => assert.fail('sandbox must not run'),
  })
  prFiles = ['app/Template/dashboard/overview.php']
  await deliver(fixture.toString())
  assert.equal(probed, 0)
  assert.equal(runnerCalls.length, 1)
  assert.equal(guard.results.at(-1).check.conclusion, 'success')
  // The server entry point reads the flag; nothing else turns host runs on.
  assert.match(
    readFileSync('guard/server.mjs', 'utf8'),
    /hostRun: env\.OAW_GUARD_HOST_RUN === '1'/,
  )
})

test('sandbox driver reports an app it cannot run without touching Docker', async () => {
  // Kanboard has no saved sandbox setup steps, so the driver answers before any
  // Docker call. Skips when the project Python is not installed.
  const python = sandboxCommand[0]
  if (python === 'python3') return
  const { stdout } = await promisify(execFile)(
    python,
    [sandboxCommand[1], 'ready', '--release', 'releases/kanboard'],
    { cwd: process.cwd() },
  )
  assert.deepEqual(JSON.parse(stdout), { ready: false, reason: 'no-recipe' })
  assert.deepEqual(await sandboxReady()(kanboard), {
    ready: false,
    reason: 'no-recipe',
  })
  await assert.rejects(
    promisify(execFile)(python, [
      sandboxCommand[1],
      'ready',
      '--release',
      '/etc',
    ]),
  )
})
