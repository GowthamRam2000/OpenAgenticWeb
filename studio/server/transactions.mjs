import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { seed, records } from '../projects/acceptance.mjs'
import {
  apply,
  hash,
  json,
  launch,
  profile,
  read,
  snapshot,
} from './project.mjs'
import { policy, commitAction } from './policy.mjs'
const digest = (value) => hash(JSON.stringify(value))

// Only the fixture owner supplies review. Neither the token nor the session
// cookie is exposed to a model or accepted from caller-provided arguments.
function activeRelease() {
  const pointer = 'runs/' + profile.revision + '.active'
  if (!existsSync(pointer)) return profile.release
  const path = read(pointer)
  if (!/^runs\/\d+$/.test(path)) throw Error('Invalid active release')
  return path
}
export async function taskSandbox(
  { review, root, release = activeRelease() },
  run,
) {
  const state = json(release + '/state.json')
  assert.equal(state.title, 'Kanboard')
  assert.equal(state.revision, profile.revision)
  assert.equal(state.digest, hash(read(release + '/conversion.patch')))
  const folder = 'runs/transaction-' + randomUUID()
  let app, browser
  try {
    snapshot(folder)
    apply(folder, release)
    app = await launch(folder)
    const fixture = seed(folder, true)
    const origin = app.url
    browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage()
    page.setDefaultTimeout(8000)
    await page.goto(origin)
    await page.fill('input[name=username]', 'member')
    await page.fill('input[name=password]', 'local-member-fixture')
    await Promise.all([
      page.waitForNavigation(),
      page.press('input[name=password]', 'Enter'),
    ])
    const snapshotDB = () => records(folder)
    const initial = snapshotDB()
    const member = initial.users.find((u) => u.username === 'member')
    assert.equal(member.role, 'app-user')
    const projectId = initial.projects.find(
      (p) => p.name === fixture.project,
    ).id
    const privateId = initial.projects.find(
      (p) => p.name === 'Restricted workspace',
    ).id
    const route = (action, id) =>
      origin +
      '/?controller=TaskCreationController&action=' +
      action +
      '&project_id=' +
      id
    const approvals = new Map()
    const allowed = () => {
      if (activeRelease() !== release) return false
      const { matrix } = policy(state, undefined, root)
      return (
        matrix.some(
          (c) => c.name === commitAction && c.tier === 'approved_write',
        ) &&
        matrix.some((c) => c.name === 'draft_task_title' && c.tier === 'draft')
      )
    }
    function plan(args) {
      const { project_id, title } = args
      assert.deepEqual(args, { project_id, title })
      assert(
        [projectId, privateId].includes(project_id) &&
          typeof title === 'string' &&
          title.trim() === title &&
          title.length > 0,
      )
      return {
        origin,
        action: commitAction,
        destination: route('save', project_id),
        argsHash: digest(args),
      }
    }
    async function approve(input) {
      const args = structuredClone(input)
      const details = plan(args)
      if (
        !allowed() ||
        (await review?.({ ...details, arguments: args })) !== true
      )
        return null
      const token = randomUUID()
      approvals.set(token, digest(details))
      return token
    }
    async function commit_approved_task_draft(input, token) {
      const args = structuredClone(input)
      const details = plan(args)
      const grant = approvals.get(token)
      approvals.delete(token)
      if (grant !== digest(details))
        return { ok: false, reason: 'approval_required' }
      if (!allowed()) return { ok: false, reason: 'policy_denied' }
      const before = snapshotDB()
      // Use the member's own form for a valid CSRF token, even when testing
      // the server's permission check on the private project's save endpoint.
      const form = await page.goto(route('show', projectId))
      assert.equal(form.status(), 200)
      const csrf_token = await page
        .locator('input[name=csrf_token]')
        .first()
        .inputValue()
      const column_id = before.columns.find(
        (c) => c.project_id === args.project_id,
      ).id
      const requestId = randomUUID()
      if (!allowed()) return { ok: false, reason: 'policy_denied' }
      const response = await page.request.post(details.destination, {
        form: { ...args, csrf_token, column_id },
        maxRedirects: 0,
      })
      if (response.status() === 403) {
        assert.deepEqual(snapshotDB(), before)
        return { ok: false, reason: 'denied', status: 403 }
      }
      assert(
        [302, 303].includes(response.status()),
        'Unexpected save status ' + response.status(),
      )
      const after = snapshotDB().tasks
      assert.equal(after.length, before.tasks.length + 1)
      assert.deepEqual(after.slice(0, -1), before.tasks)
      const row = after.at(-1)
      assert.equal(row.title, args.title)
      assert.equal(row.project_id, args.project_id)
      assert.equal(row.column_id, column_id)
      assert.equal(row.creator_id, member.id)
      const record = {
        requestId,
        ...details,
        releaseDigest: state.digest,
        rowId: row.id,
        rowHash: digest(row),
        status: 'committed',
        verified: true,
      }
      return { ok: true, receipt: { ...record, receiptHash: digest(record) } }
    }
    return await run({
      approve,
      commit_approved_task_draft,
      snapshotDB,
      projectId,
      privateId,
    })
  } finally {
    await browser?.close()
    app?.child.kill()
    rmSync(folder, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const { createInterface } = await import('node:readline/promises')
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  })
  try {
    const review = async (plan) => {
      console.log(JSON.stringify(plan, null, 2))
      return (
        (await terminal.question(
          'Type APPROVE to create this disposable task > ',
        )) === 'APPROVE'
      )
    }
    await taskSandbox(
      { review },
      async ({ projectId, approve, commit_approved_task_draft }) => {
        const args = {
          project_id: projectId,
          title: process.argv[2] || 'Pilot approval check',
        }
        const token = await approve(args)
        console.log(
          JSON.stringify(
            await commit_approved_task_draft(args, token),
            null,
            2,
          ),
        )
      },
    )
  } finally {
    terminal.close()
  }
}
