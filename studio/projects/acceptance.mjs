import { DatabaseSync } from 'node:sqlite'
import { exactAnswer } from '../server/evidence.mjs'
import { followRecord } from '../server/journeys.mjs'
import assert from 'node:assert/strict'
// Independent Kanboard business oracle. Nothing here is an input to discovery or packaging.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
export function seed(folder, unique = false) {
  const suffix = unique ? ' ' + randomUUID().slice(0, 6) : ''
  const project = 'Operations' + suffix
  const titles = ['Review vendor terms', 'Confirm delivery window'].map(
    (v) => v + suffix,
  )
  execFileSync(
    process.env.OAW_PHP ||
      (existsSync('/opt/homebrew/opt/php@8.4/bin/php')
        ? '/opt/homebrew/opt/php@8.4/bin/php'
        : 'php'),
    [resolve('projects/seed.php'), project, ...titles],
    { cwd: folder },
  )
  return { project, titles }
}
export async function visitBoard(page, record) {
  await page
    .getByRole('link', { name: record.project, exact: true })
    .first()
    .click()
  await page.locator('table#board').waitFor()
}

function projectEvidence(data, fixture) {
  const sameSet = (items) =>
    Array.isArray(items) &&
    items.length === fixture.titles.length &&
    fixture.titles.every((t) => items.some((v) => (v?.title ?? v) === t))
  const titles =
    sameSet(data.tasks) ||
    data.projects?.some(
      (p) => p.title === fixture.project && sameSet(p.tasks),
    ) ||
    data.groups?.some((g) => g.project === fixture.project && sameSet(g.tasks))
  const aggregate = data.projects?.some(
    (p) =>
      p.title === fixture.project &&
      Array.isArray(p.columns) &&
      p.columns.length > 0 &&
      p.columns.every(
        (c) =>
          (c.column || c.title) &&
          Number.isSafeInteger(c.openTasks) &&
          c.openTasks >= 0,
      ) &&
      p.columns.reduce((n, c) => n + c.openTasks, 0) === fixture.titles.length,
  )
  return { titles: !!titles, aggregate: !!aggregate }
}
async function exerciseBaseline({
  p,
  record,
  s,
  invoke,
  enabled,
  evidence,
  observed,
  expected,
  unexpected,
}) {
  let group = false,
    counts = false,
    board = false
  for (const screen of ['Dashboard', 'Board']) {
    if (screen === 'Board') {
      await visitBoard(p, record)
      await p.waitForLoadState('load')
      assert.deepEqual([...observed.keys()].sort(), expected)
    }
    const view = await p.locator('body').innerText()
    for (const c of enabled) {
      const started = performance.now()
      const value = await invoke(c)
      if (process.env.VERBOSE)
        console.log(c.name, screen, JSON.stringify(value).slice(0, 300))
      if (!value.ok) continue
      if (c.effect === 'draft') {
        const input = await p
          .locator('input:visible,textarea:visible')
          .evaluateAll((nodes) => nodes.map((n) => n.value))
        assert(Object.values(c.example).some((v) => v && input.includes(v)))
        assert.equal(
          (await invoke(c)).ok,
          false,
          'Existing input must be protected',
        )
      } else {
        const match = projectEvidence(value, record)
        const titles =
          match.titles && record.titles.every((t) => view.includes(t))
        const aggregate = match.aggregate && view.includes(record.project)
        assert(
          titles || aggregate,
          'No matching record evidence for ' + c.label,
        )
        if (titles) {
          ;(s.journeys ??= []).push(
            await followRecord({
              page: p,
              cap: c,
              result: value,
              expected: [record.titles[0]],
              started,
              checkDetail: async (detail, [name]) =>
                (await detail
                  .getByRole('heading', { name, exact: true })
                  .count()) === 1 &&
                (await detail
                  .getByRole('heading', { name, exact: true })
                  .isVisible()),
            }),
          )
        }
        if (screen === 'Board') board ||= titles
        else {
          group ||= titles
          counts ||= aggregate
        }
      }
      evidence[c.name] = screen
    }
  }
  assert.deepEqual(Object.keys(evidence).sort(), expected)
  assert(
    group && counts && board,
    'Independent project, count and task coverage required',
  )
  assert.equal(unexpected.length, 0)
  s.checks.push(
    'Project totals match seeded records',
    'Assigned tasks match the dashboard',
    'Board titles match the project',
    'No unrequested submission or navigation',
  )
  if (enabled.some((c) => c.effect === 'draft'))
    s.checks.push('Existing search text preserved')
}
export async function exerciseManual(manual, record) {
  await visitBoard(manual, record)
  assert((await manual.locator('body').innerText()).includes(record.titles[0]))
}

// Reuse the fixture and screen navigation, without exposing expected answers to the agent.
export async function trialScreen(page, screen, fixture) {
  const link = (name) =>
    page.getByRole('link', { name, exact: true }).first().click()
  if (['Board', 'Task detail', 'New task'].includes(screen))
    await visitBoard(page, fixture)
  if (screen === 'Task detail')
    await page.getByText(fixture.titles[0], { exact: true }).first().click()
  if (screen === 'New task')
    await page.locator('.board-add-icon a').first().click()
  if (screen === 'New group')
    await page.goto(
      new URL('/?controller=GroupListController&action=index', page.url()).href,
    )
  if (['New group', 'New project', 'My tasks', 'My subtasks'].includes(screen))
    await link(screen)
  if (screen.startsWith('New '))
    await page.locator('#modal-content input[type=text]').first().waitFor()
}
export function readEvidence(args) {
  return exactAnswer(args.output, args.answer) ? fixtureEvidence(args) : 0
}
export function fixtureEvidence({ fixture, visible, output }) {
  const data = JSON.parse(output)
  if (data.title === fixture.titles[0] && visible.includes(data.title)) return 1
  if (
    data.links?.some((l) => l.title === 'My tasks') &&
    visible.includes('My tasks')
  )
    return 1
  if (data.total === 0 && visible.includes('My subtasks (0)')) return 1
  const { titles, aggregate } = projectEvidence(data, fixture)
  if (titles && fixture.titles.every((t) => visible.includes(t)))
    return fixture.titles.length
  return aggregate && visible.includes(fixture.project) ? 1 : 0
}

export function records(folder) {
  const db = new DatabaseSync(folder + '/data/db.sqlite', { readOnly: true })
  try {
    return Object.fromEntries(
      [
        'tasks',
        'projects',
        'users',
        'project_has_users',
        'groups',
        'subtasks',
        'columns',
        'comments',
      ].map((t) => [
        t,
        db.prepare('SELECT * FROM "' + t + '" ORDER BY rowid').all(),
      ]),
    )
  } finally {
    db.close()
  }
}
export async function exercise(ctx) {
  const {
    p,
    app,
    record,
    folder,
    s,
    invoke,
    enabled,
    evidence,
    expected,
    observed,
  } = ctx
  if (enabled.some((c) => c.name === 'dashboard_projects'))
    return exerciseBaseline(ctx)
  const snapshot = records(folder)
  const caps = new Map(enabled.map((c) => [c.name, c]))
  const home = p.url()
  const link = async (name) =>
    p.getByRole('link', { name, exact: true }).first().click()
  async function run(name, screen, denied = false) {
    await p.waitForLoadState('load')
    assert.deepEqual([...observed.keys()].sort(), expected)
    const c = caps.get(name)
    const url = p.url()
    const value = await invoke(c)
    assert.equal(value.ok, !denied, name + ' ' + JSON.stringify(value))
    assert.equal(p.url(), url)
    if (!denied) evidence[name] = screen
    return value
  }
  async function draft(name, screen, selector) {
    const field = p.locator(selector)
    await field.waitFor()
    assert.equal(await field.inputValue(), '')
    await run(name, screen)
    assert.equal(await field.inputValue(), caps.get(name).example.value)
    await field.evaluate((n) => (n.value = 'Unfinished work'))
    await run(name, screen, true)
    assert.equal(await field.inputValue(), 'Unfinished work')
    await field.fill('')
  }
  const titles = (items) =>
    assert.deepEqual(
      items.map((t) => t.title).sort(),
      [...record.titles].sort(),
    )
  const overview = await run('overview_project_totals', 'Dashboard')
  const project = overview.projects.find((v) => v.title === record.project)
  assert.equal(
    project.columns.reduce((a, c) => a + c.openTasks, 0),
    record.titles.length,
  )
  const grouped = await run('overview_grouped_assignments', 'Dashboard')
  titles(grouped.projects.find((v) => v.title === record.project).tasks)
  const sidebar = await run('dashboard_sidebar_links', 'Dashboard')
  for (const name of ['My tasks', 'My subtasks'])
    assert(sidebar.links.some((l) => l.title === name))
  await run('board_task_records', 'Dashboard', true)
  await draft('draft_dashboard_search', 'Dashboard', '#form-search')
  await link('My tasks')
  titles((await run('assigned_task_list', 'My tasks')).tasks)
  await link('My subtasks')
  assert.equal((await run('assigned_subtask_list', 'My subtasks')).total, 0)
  await p.goto(home)
  await link('New project')
  await draft('draft_project_name', 'New project', '#modal-content #form-name')
  await p.goto(app.url + '/?controller=GroupListController&action=index')
  await link('New group')
  await draft('draft_group_name', 'New group', '#modal-content #form-name')
  await p.goto(home)
  await visitBoard(p, record)
  const board = p.url()
  const started = performance.now()
  const result = await run('board_task_records', 'Board')
  titles(result.tasks)
  s.journeys = [
    await followRecord({
      page: p,
      cap: caps.get('board_task_records'),
      result,
      expected: [record.titles[0]],
      started,
      checkDetail: async (detail) =>
        detail
          .getByRole('heading', { name: record.titles[0], exact: true })
          .isVisible(),
    }),
  ]
  await p.getByText(record.titles[0], { exact: true }).first().click()
  assert.equal(
    (await run('task_record_detail', 'Task detail')).title,
    record.titles[0],
  )
  await p.goto(board)
  await p.locator('.board-add-icon a').first().click()
  await draft('draft_task_title', 'New task', '#modal-content #form-title')
  assert.deepEqual(records(folder), snapshot)
  s.checks.push(
    'Project totals, assigned work, board, sidebar and task detail match fixture',
    'Search and three creation drafts preserve existing input',
    'Eight business tables unchanged after administrator tools',
  )
  await p.context().clearCookies()
  await p.goto(app.url)
  await p.locator('input[name=username]').fill('member')
  await p.locator('input[name=password]').fill('local-member-fixture')
  await Promise.all([
    p.waitForNavigation(),
    p.locator('input[name=password]').press('Enter'),
  ])
  const limited = records(folder)
  assert.equal(
    limited.users.find((u) => u.username === 'member').role,
    'app-user',
  )
  assert.equal(
    await p.getByRole('link', { name: 'New project', exact: true }).count(),
    0,
  )
  assert(
    !(await p.locator('body').innerText()).includes('Restricted workspace'),
  )
  assert(
    (await run('overview_project_totals', 'Dashboard')).projects.some(
      (v) => v.title === record.project,
    ),
  )
  await run('draft_project_name', 'Dashboard', true)
  await run('draft_group_name', 'Dashboard', true)
  await visitBoard(p, record)
  titles((await run('board_task_records', 'Board')).tasks)
  await p.locator('.board-add-icon a').first().click()
  await draft('draft_task_title', 'New task', '#modal-content #form-title')
  for (const route of [
    'ProjectCreationController&action=create',
    'GroupCreationController&action=show',
    'ProjectPermissionController&action=index&project_id=1',
    'BoardViewController&action=show&project_id=2',
  ]) {
    const response = await p.goto(app.url + '/?controller=' + route)
    assert.equal(response.status(), 403, route)
    assert.equal(await p.locator('#board,#project-creation-form').count(), 0)
    assert(
      !(await p.locator('body').innerText()).includes('Restricted workspace'),
    )
    for (const c of enabled) await run(c.name, 'Access denied', true)
  }
  assert.deepEqual(records(folder), limited)
  s.checks.push(
    'Regular member reads assigned board and drafts a task',
    'Member denied global project, group, permissions and private board',
    'Eight business tables unchanged after member tools',
  )
}
