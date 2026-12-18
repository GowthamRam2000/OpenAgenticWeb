import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import { inspect } from '../server/portfolio-store.mjs'
import { failureSummary, kit, preview, repairStub } from '../server/pr-kit.mjs'

const app = inspect('kanboard')
const workflow = () => parse(preview(app).workflow)

test('verify workflow carries the patch digest and an approval-only repair stub', () => {
  const text = preview(app).workflow
  assert.doesNotMatch(text, /__[A-Z]+__/)
  assert.deepEqual(workflow().permissions, { contents: 'read' })
  const { env, steps } = workflow().jobs.verify
  assert.equal(env.PATCH_SHA256, app.governance.digest)
  const repair = JSON.parse(env.REPAIR)
  assert.deepEqual(
    repair,
    repairStub({
      application: 'kanboard',
      tools: [env.TOOL],
      patchSha256: app.governance.digest,
    }),
  )
  assert.equal(repair.approval, 'required')
  assert.equal(repair.model, 'not called')
  const report = steps.find((s) => s.id === 'report')
  assert.equal(report.if, 'failure()')
  const upload = steps.at(-1)
  assert.equal(upload.uses, 'actions/upload-artifact@v4')
  assert.equal(upload.with.path, 'oaw-drift-failure.json')
  for (const id of ['patch', 'driver', 'chrome', 'audit'])
    assert(
      steps.some((s) => s.id === id),
      id,
    )
})
test('failure step writes the failing job, summary and repair pointer', (t) => {
  const dir = mkdtempSync('runs/prkit-failure-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const { env, steps } = workflow().jobs.verify
  const run = steps.find((s) => s.id === 'report').run
  const script = run.split("<<'JS'\n")[1].split('\nJS')[0]
  const summary = resolve(dir, 'summary.md')
  const stdout = execFileSync(process.execPath, ['--input-type=module'], {
    cwd: dir,
    input: script,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      TOOL: env.TOOL,
      PATCH_SHA256: env.PATCH_SHA256,
      REPAIR: env.REPAIR,
      STEPS: JSON.stringify({
        patch: { outcome: 'success' },
        driver: { outcome: 'success' },
        chrome: { outcome: 'failure' },
        audit: { outcome: 'skipped' },
      }),
      GITHUB_JOB: 'verify',
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'owner/app',
      GITHUB_RUN_ID: '42',
      GITHUB_STEP_SUMMARY: summary,
    },
  })
  const report = JSON.parse(readFileSync(dir + '/oaw-drift-failure.json'))
  assert.equal(report.job, 'verify')
  assert.deepEqual(report.failedSteps, [
    'Chrome WebMCP and fail-closed DOM drift',
  ])
  assert.equal(report.tool, env.TOOL)
  assert.equal(report.run, 'https://github.com/owner/app/actions/runs/42')
  assert.equal(report.repair.approval, 'required')
  const markdown = readFileSync(summary, 'utf8')
  assert.match(markdown, /Failing job: `verify` · Chrome WebMCP/)
  assert.match(markdown, /Proposed repair \(proposed, required\)/)
  assert.match(markdown, /covers the saved RetailCheck change only/)
  assert.match(stdout, /^::error title=OpenAgenticWeb verify failed::/m)
})

test('failure summary names broken tools or the failing check', () => {
  const named = failureSummary({
    application: 'retailcheck',
    job: 'drift-guard',
    tools: ['read_bill_summary'],
    patchSha256: 'a'.repeat(64),
  })
  assert.match(named.text, /Broken tools: `read_bill_summary`/)
  assert.deepEqual(named.repair.tools, ['read_bill_summary'])
  const unnamed = failureSummary({
    application: 'kanboard',
    job: 'drift-guard',
    tools: [],
    error: 'Timeout waiting for table#board',
    patchSha256: 'b'.repeat(64),
  })
  assert.match(unnamed.text, /release check failed: Timeout waiting/)
})

test('PR kit keeps five files and ships the failure path', () => {
  const bundle = kit(app, 'https://studio.example')
  assert.equal(Object.keys(bundle.files).length, 5)
  assert.match(
    bundle.files['.github/workflows/openagenticweb-verify.yml'],
    /Attach failing job and proposed repair/,
  )
  assert.match(
    bundle.files['PR_DESCRIPTION.md'],
    /openagenticweb-drift-failure/,
  )
})
