import { createHmac, timingSafeEqual } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { affectedJobs, releases, studio } from './jobs.mjs'
import { githubClient } from './github.mjs'

// Studio modules resolve projects/ and runs/ against the working directory.
process.chdir(studio)
const { failureSummary } = await import('../server/pr-kit.mjs')

const run = promisify(execFile)
export const checkName = 'OpenAgenticWeb Drift Guard'
const maxBody = 5 * 1024 * 1024
const actions = new Set(['opened', 'synchronize', 'reopened'])

export function verifySignature(secret, raw, header) {
  if (!secret || typeof header !== 'string' || !header.startsWith('sha256='))
    return false
  const expected = Buffer.from(
    'sha256=' + createHmac('sha256', secret).update(raw).digest('hex'),
  )
  const given = Buffer.from(header)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

// Fetch the pull request head into a local mirror and take the PR's own changes to
// the affected files. Shared by the host runner and the sandbox runner.
function fetchChange({ dir, timeout }) {
  return async ({ app, pr, jobs }) => {
    const sha = /^[0-9a-f]{40}$/
    if (!sha.test(pr.base.sha) || !sha.test(pr.head.sha))
      throw Error('Invalid commit id')
    const clone = pr.base.repo.clone_url
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(clone))
      throw Error('Unsupported clone URL')
    mkdirSync(dir, { recursive: true })
    const mirror = dir + app.repo.replace('/', '__') + '.git'
    const git = (...args) =>
      run('git', ['-C', mirror, ...args], {
        maxBuffer: 64 * 1024 * 1024,
        timeout,
      })
    if (!existsSync(mirror))
      await run(
        'git',
        ['clone', '--bare', '--filter=blob:none', '--quiet', clone, mirror],
        { timeout },
      )
    if (!/^[\w./-]+$/.test(pr.base.ref) || pr.base.ref.includes('..'))
      throw Error('Invalid base branch')
    const number = Number(pr.number)
    await git(
      'fetch',
      '--quiet',
      clone,
      '+refs/heads/' + pr.base.ref + ':refs/guard/base-' + number,
      '+refs/pull/' + number + '/head:refs/guard/pr-' + number,
    )
    const files = [...new Set(jobs.flatMap((j) => j.files))]
    const { stdout: diff } = await git(
      'diff',
      '--no-color',
      '--no-ext-diff',
      '--binary',
      pr.base.sha + '...' + pr.head.sha,
      '--',
      ...files,
    )
    return { diff, git, clone }
  }
}

const unchanged = () => ({ applied: true, tools: { ok: true, broken: [] } })

// Host runner: apply the PR's changes onto the pinned release in a child process
// (one profile per process) and run the release checks. This executes the PR's
// templates on this host, so it runs only when OAW_GUARD_HOST_RUN=1.
export function gitRunner({
  dir = studio + 'runs/guard/',
  timeout = 600000,
} = {}) {
  const change = fetchChange({ dir, timeout })
  return async ({ app, pr, jobs }) => {
    const { diff } = await change({ app, pr, jobs })
    if (!diff.trim()) return unchanged()
    const work = mkdtempSync(dir + 'change-')
    try {
      writeFileSync(work + '/change.diff', diff)
      const { stdout } = await run(
        process.execPath,
        ['server/drift.mjs', '--replay', work + '/change.diff'],
        {
          cwd: studio,
          env: { ...process.env, OAW_PROJECT: app.profilePath },
          maxBuffer: 16 * 1024 * 1024,
          timeout,
        },
      )
      return JSON.parse(stdout.trim().split('\n').at(-1))
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
}

const venv = resolve(studio, '../.venv/bin/python')
const python = existsSync(venv) ? venv : 'python3'
export const sandboxCommand = [python, studio + 'guard/sandbox_check.py']

// The sandbox child gets no guard secrets: only what Docker, git and Chrome need.
function sandboxEnv() {
  const keep = [
    'PATH',
    'HOME',
    'LANG',
    'TMPDIR',
    'DOCKER_HOST',
    'DOCKER_CONTEXT',
  ]
  return Object.fromEntries(
    keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
  )
}

// Ready when Docker answers and the app has saved sandbox setup steps in a
// language the sandbox runs. Any error counts as not ready.
export function sandboxReady({
  command = sandboxCommand,
  timeout = 30000,
} = {}) {
  return async (app) => {
    try {
      const { stdout } = await run(
        command[0],
        [...command.slice(1), 'ready', '--release', studio + app.release],
        { cwd: studio, env: sandboxEnv(), timeout },
      )
      const out = JSON.parse(stdout.trim().split('\n').at(-1))
      return { ready: out.ready === true, reason: String(out.reason ?? '') }
    } catch {
      return { ready: false, reason: 'no-answer' }
    }
  }
}

// Host side of the sandbox run: export the pinned revision and apply the PR's
// changes to it with git. Nothing from the pull request executes here.
export function gitPrepare({
  dir = studio + 'runs/guard/',
  timeout = 600000,
} = {}) {
  const change = fetchChange({ dir, timeout })
  return async ({ app, pr, jobs, work }) => {
    const { diff, git, clone } = await change({ app, pr, jobs })
    if (!diff.trim()) return { unchanged: true }
    if (!/^[0-9a-f]{40}$/.test(app.revision)) throw Error('Invalid revision')
    await git('fetch', '--quiet', clone, app.revision)
    await git(
      'archive',
      '--format=tar',
      '-o',
      work + '/source.tar',
      app.revision,
    )
    const source = work + '/app'
    mkdirSync(source)
    await run('tar', ['-xf', work + '/source.tar', '-C', source], { timeout })
    rmSync(work + '/source.tar')
    writeFileSync(work + '/change.diff', diff)
    // The work folder sits inside this repository: stop git from treating it as one.
    const apply = (...args) =>
      run('git', ['apply', ...args, work + '/change.diff'], {
        cwd: source,
        env: { PATH: process.env.PATH, GIT_CEILING_DIRECTORIES: work },
        timeout,
      })
    try {
      await apply('--check')
    } catch {
      return { applied: false }
    }
    await apply()
    return { applied: true, source }
  }
}

// Stages where the sandbox itself, not the pull request, stopped the run.
const sandboxFaults = new Set([
  'sandbox-error',
  'install-timeout',
  'install-killed',
  'checks-error',
  'unsupported-runtime',
])

export function sandboxResult(out, jobs) {
  if (sandboxFaults.has(out.reason))
    throw Error('Sandbox could not run: ' + out.reason)
  const rows = out.checks ?? []
  const failed = rows.filter((c) => !(c.page && c.tool)).map((c) => c.name)
  const tested = new Set(rows.map((c) => c.name))
  const untested = jobs.map((j) => j.name).filter((n) => !tested.has(n))
  if (out.ok && !failed.length)
    return { applied: true, tools: { ok: true, broken: [] }, untested }
  const detail = rows
    .filter((c) => c.error)
    .map((c) => c.name + ': ' + c.error)
    .join('; ')
  return {
    applied: true,
    tools: {
      ok: false,
      broken: failed,
      error:
        out.reason +
        (out.detail ? ' (' + out.detail + ')' : '') +
        (detail ? ': ' + detail : ''),
    },
    untested,
  }
}

// Sandbox runner: the PR's version of the app is installed, started and checked
// only inside the intake sandbox (conversion/sandbox/runner.py via guard/sandbox_check.py).
export function sandboxRunner({
  dir = studio + 'runs/guard/',
  timeout = 1800000,
  prepare = gitPrepare({ dir }),
  command = sandboxCommand,
} = {}) {
  return async ({ app, pr, jobs }) => {
    mkdirSync(dir, { recursive: true })
    const work = mkdtempSync(dir + 'sandbox-')
    try {
      const ready = await prepare({ app, pr, jobs, work })
      if (ready.unchanged) return unchanged()
      if (!ready.applied) return { applied: false }
      const { stdout } = await run(
        command[0],
        [
          ...command.slice(1),
          'check',
          '--app',
          ready.source,
          '--release',
          studio + app.release,
          '--job-dir',
          work + '/job',
        ],
        {
          cwd: studio,
          env: sandboxEnv(),
          maxBuffer: 16 * 1024 * 1024,
          timeout,
        },
      )
      return sandboxResult(JSON.parse(stdout.trim().split('\n').at(-1)), jobs)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }
}

const sandboxReasons = {
  'docker-unavailable': 'Docker is not running on the checking server',
  'unsupported-runtime': "the sandbox cannot run this app's language yet",
  'no-recipe': 'this app has no saved setup steps for the sandbox',
}

function refuse({ app, pr, jobs, why }) {
  const listed = jobs.map((j) => '- `' + j.name + '`').join('\n')
  return {
    name: checkName,
    head_sha: pr.head.sha,
    status: 'completed',
    conclusion: 'neutral',
    output: {
      title: 'Not tested: a sandbox is needed',
      summary:
        'This pull request changes screens that ' +
        jobs.length +
        ' tools read, but its code was not run. Pull request code runs only inside an isolated sandbox, and none is ready for ' +
        app.repo +
        ': ' +
        (sandboxReasons[why] ?? 'the sandbox did not answer') +
        '. Start Docker on the checking server, or set OAW_GUARD_HOST_RUN=1 to run pull request code on the server itself.',
      text:
        'Reason: sandbox-required (' +
        (why || 'no-answer') +
        ')\n\nTools not tested:\n' +
        listed,
    },
    reason: 'sandbox-required',
  }
}

function conclude({ app, pr, jobs, result, autoDisable }) {
  const base = { name: checkName, head_sha: pr.head.sha, status: 'completed' }
  const job = 'drift-guard'
  const patchSha256 = JSON.parse(
    readFileSync(studio + app.release + '/state.json', 'utf8'),
  ).digest
  if (!jobs.length)
    return {
      ...base,
      conclusion: 'success',
      output: {
        title: 'No release jobs affected',
        summary:
          'None of the changed files render a screen a release tool reads.',
      },
    }
  const names = jobs.map((j) => j.name)
  const listed = jobs
    .map(
      (j) =>
        '- `' +
        j.name +
        '` (' +
        j.reasons.join(', ') +
        ': ' +
        j.files.join(', ') +
        ')',
    )
    .join('\n')
  if (!result.applied)
    return {
      ...base,
      conclusion: 'neutral',
      output: {
        title: 'Change does not apply to the pinned release',
        summary:
          'The changed markup does not apply onto revision ' +
          app.revision +
          '. Re-pin and re-verify the release before relying on these tools.',
        text: 'Affected jobs:\n' + listed,
      },
    }
  const untested = result.untested ?? []
  const untestedNote = untested.length
    ? '\n\nNot tested in the sandbox (no saved test for these tools): ' +
      untested.map((n) => '`' + n + '`').join(', ')
    : ''
  // Absent evidence is not a pass: tools without a sandbox test keep it neutral.
  if (result.tools.ok && untested.length)
    return {
      ...base,
      conclusion: 'neutral',
      output: {
        title: untested.length + ' tools could not be tested',
        summary:
          'The tested tools pass, but ' +
          untested.length +
          ' affected tools have no saved test the sandbox can run.',
        text: 'Affected jobs:\n' + listed + untestedNote,
      },
    }
  if (result.tools.ok)
    return {
      ...base,
      conclusion: 'success',
      output: {
        title: names.length + ' release jobs pass',
        summary: 'Affected jobs rerun against this pull request and pass.',
        text: 'Affected jobs:\n' + listed,
      },
    }
  const broken = result.tools.broken ?? []
  const { text, repair } = failureSummary({
    application: app.repo,
    job,
    tools: broken,
    error: result.tools.error,
    patchSha256,
  })
  // Repairs are never run automatically, so there is never a verified repair here.
  const disable = autoDisable ? (broken.length ? broken : names) : []
  return {
    ...base,
    conclusion: 'failure',
    output: {
      title:
        (broken.length
          ? broken.length + ' tools broke'
          : 'Release check failed') + '; repair needs approval',
      summary:
        'This pull request breaks release jobs on ' +
        app.repo +
        '. A repair needs owner approval before it runs.' +
        (disable.length
          ? ' Auto-disable policy is on: ' +
            disable.join(', ') +
            ' will be turned off until a repair verifies.'
          : ''),
      text:
        text +
        '\n\nAffected jobs:\n' +
        listed +
        (result.plain
          ? '\n\nPlain end-to-end test: ' +
            (result.plain.ok ? 'passed (would not have caught this)' : 'failed')
          : '') +
        untestedNote,
    },
    repair,
    disable,
  }
}

export function createGuard({
  secret,
  client,
  runner,
  hostRun = false,
  hostRunner = gitRunner(),
  sandboxRunner: sandboxRun = sandboxRunner(),
  sandboxReady: ready = sandboxReady(),
  autoDisable = false,
  allowForks = false,
  apps = releases(),
  repos = {},
  log = () => {},
}) {
  if (!secret) throw Error('Webhook secret is required')
  if (!client) throw Error('GitHub client is required')
  const pending = new Set()
  const seen = new Set()
  const results = []

  async function pullRequest(payload) {
    const pr = payload.pull_request
    const full = payload.repository.full_name
    const app = apps.find(
      (a) => a.repo.toLowerCase() === (repos[full] ?? full).toLowerCase(),
    )
    if (!app) return { ignored: 'repository not mapped to a release' }
    const [owner, repo] = full.split('/')
    const where = { owner, repo, installationId: payload.installation?.id }
    const started = await client.createCheckRun({
      ...where,
      body: { name: checkName, head_sha: pr.head.sha, status: 'in_progress' },
    })
    let body
    try {
      if (!allowForks && pr.head.repo?.full_name !== full)
        body = {
          name: checkName,
          head_sha: pr.head.sha,
          status: 'completed',
          conclusion: 'neutral',
          output: {
            title: 'Fork pull request not checked',
            summary:
              'Checks run pull request code. A maintainer must enable fork checks for this repository.',
          },
        }
      else {
        const files = await client.listPullFiles({
          ...where,
          number: pr.number,
        })
        const jobs = affectedJobs(app, files)
        // An explicit runner is used as given. Otherwise PR code runs only in the
        // sandbox, unless the owner opted into host runs.
        let pick = runner ?? (hostRun ? hostRunner : null)
        let refused
        if (jobs.length && !pick) {
          const state = await ready(app)
          if (state.ready) pick = sandboxRun
          else refused = refuse({ app, pr, jobs, why: state.reason })
        }
        body =
          refused ??
          conclude({
            app,
            pr,
            jobs,
            result: jobs.length
              ? await pick({ app, pr, jobs, files })
              : unchanged(),
            autoDisable,
          })
      }
    } catch (e) {
      log('guard check failed', {
        repo: full,
        pr: pr.number,
        error: String(e?.message ?? e).slice(0, 200),
      })
      body = {
        name: checkName,
        head_sha: pr.head.sha,
        status: 'completed',
        conclusion: 'neutral',
        output: {
          title: 'Drift Guard could not run',
          summary: 'The guard failed before a result. No tool state changed.',
        },
      }
    }
    const { repair, disable, reason, ...check } = body
    await client.updateCheckRun({ ...where, id: started.id, body: check })
    return {
      app: app.repo,
      pr: pr.number,
      check,
      repair: repair ?? null,
      disable: disable ?? [],
      ...(reason ? { reason } : {}),
    }
  }

  async function handle(req, res) {
    const reply = (status, value) => {
      res.writeHead(status, { 'content-type': 'application/json' })
      res.end(value === undefined ? '' : JSON.stringify(value))
    }
    if (req.method !== 'POST') return reply(405, { error: 'POST only' })
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > maxBody) return reply(413, { error: 'Payload too large' })
      chunks.push(chunk)
    }
    const raw = Buffer.concat(chunks)
    if (!verifySignature(secret, raw, req.headers['x-hub-signature-256']))
      return reply(401, { error: 'Invalid signature' })
    let payload
    try {
      payload = JSON.parse(raw.toString('utf8'))
    } catch {
      return reply(400, { error: 'Invalid JSON' })
    }
    const event = req.headers['x-github-event']
    const delivery = req.headers['x-github-delivery']
    if (event === 'ping') return reply(200, { ok: true })
    if (event !== 'pull_request' || !actions.has(payload.action))
      return reply(204)
    if (delivery) {
      if (seen.has(delivery)) return reply(204)
      seen.add(delivery)
      if (seen.size > 1000) seen.delete(seen.values().next().value)
    }
    // Acknowledge inside GitHub's timeout; the check runs after the response.
    reply(202, { accepted: true })
    const job = pullRequest(payload)
      .then((r) => (results.push(r), r))
      .catch((e) =>
        log('guard event failed', {
          error: String(e?.message ?? e).slice(0, 200),
        }),
      )
      .finally(() => pending.delete(job))
    pending.add(job)
  }

  return {
    handle,
    pullRequest,
    results,
    settled: () => Promise.all([...pending]),
  }
}

export function listen(guard, port, host = '127.0.0.1') {
  const server = createServer((req, res) =>
    guard.handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500).end()
    }),
  )
  return new Promise((resolve) =>
    server.listen(port, host, () => resolve(server)),
  )
}

if (import.meta.main) {
  const env = process.env
  const key =
    env.OAW_GUARD_PRIVATE_KEY ??
    (env.OAW_GUARD_PRIVATE_KEY_PATH &&
      readFileSync(env.OAW_GUARD_PRIVATE_KEY_PATH, 'utf8'))
  const guard = createGuard({
    secret: env.OAW_GUARD_WEBHOOK_SECRET,
    client: githubClient({ appId: env.OAW_GUARD_APP_ID, privateKey: key }),
    autoDisable: env.OAW_GUARD_AUTO_DISABLE === '1',
    allowForks: env.OAW_GUARD_ALLOW_FORKS === '1',
    hostRun: env.OAW_GUARD_HOST_RUN === '1',
    repos: env.OAW_GUARD_REPOS ? JSON.parse(env.OAW_GUARD_REPOS) : {},
    log: (message, detail) => console.error(message, JSON.stringify(detail)),
  })
  const port = Number(env.OAW_GUARD_PORT ?? 5310)
  await listen(guard, port, env.OAW_GUARD_HOST ?? '127.0.0.1')
  console.log('Drift Guard listening on ' + port)
}
