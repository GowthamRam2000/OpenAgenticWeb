import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { invokeBrowser, rowsMatch, exactAnswer } from '../server/evidence.mjs'
import { followRecord } from '../server/journeys.mjs'
import { readEvidence as projects } from '../projects/acceptance.mjs'
import { readEvidence as tables } from '../server/recipe-checks.mjs'

test('IDs, duplicates, row association and field order matter', () => {
  const rows = [
    ['item1', 'north', '12'],
    ['item2', 'south', '1'],
  ]
  assert(
    rowsMatch(
      [
        ['2', ...rows[1]],
        ['4', ...rows[0]],
      ],
      rows,
    ),
  )
  for (const actual of [
    [rows[1], rows[1]],
    [
      ['item1', 'south', '12'],
      ['item2', 'north', '1'],
    ],
    [['item1', '12', 'north'], rows[1]],
    [rows[0]],
  ])
    assert.equal(rowsMatch(actual, rows), false)
  assert(!exactAnswer('{"ok":true,"count":1}', '{"ok":true,"count":11}'))
  assert(!exactAnswer('{"ok":true}', 'invalid'))
})
test('wrong project, wrong column totals and unrelated numbers fail', () => {
  const fixture = { project: 'Orders', titles: ['First', 'Second'] }
  const score = (data, reply = data) =>
    projects({
      fixture,
      visible: 'Orders First Second',
      output: JSON.stringify({ ok: true, ...data }),
      answer: JSON.stringify({ ok: true, ...reply }),
    })
  const totals = (title, n) => ({
    projects: [{ title, columns: [{ column: 'New', openTasks: n }] }],
    unrelated: 2,
  })
  assert.equal(score(totals('Orders', 2)), 1)
  assert.equal(score(totals('Orders', 1)), 0)
  assert.equal(score(totals('Orders', 2), totals('Orders', 7)), 0)
  assert.equal(
    score({ groups: [{ project: 'Another', tasks: fixture.titles }] }),
    0,
  )
  assert.equal(score({ tasks: ['First', 'Second extra'] }), 0)
  assert.equal(score({ tasks: fixture.titles }), 2)
})
test('record values must stay associated in the tool, answer and UI', () => {
  const rows = [
      ['A', '4'],
      ['B', '9'],
    ],
    swapped = [
      ['A', '9'],
      ['B', '4'],
    ]
  const fixture = {
    token: 'A',
    recipe: {
      tables: [
        {
          rows: [
            ['{token}', '4'],
            ['B', '9'],
          ],
        },
      ],
      checks: [{ name: 'read', contains: '{token}' }],
    },
  }
  const data = (rows) => JSON.stringify({ ok: true, rows })
  const score = (payload, shown, reply) =>
    tables({
      cap: { name: 'read' },
      fixture,
      output: data(payload),
      answer: data(reply),
      visible: shown.map((r) => r.join('\t')).join('\n'),
    })
  assert.equal(score(rows, rows, rows), 2)
  assert.equal(score(swapped, rows, swapped), 0)
  assert.equal(score(rows, swapped, rows), 0)
  assert.equal(score(rows, rows, swapped), 0)
})
test('ignore stale callbacks, accept early replies and release listeners on timeout', async () => {
  const cdp = new EventEmitter(),
    event = 'WebMCP.toolResponded'
  cdp.send = async () => {
    cdp.emit(event, { invocationId: 'old' })
    cdp.emit(event, { invocationId: 'new' })
    return { invocationId: 'new' }
  }
  assert.equal((await invokeBrowser(cdp, {}, 100)).invocationId, 'new')
  for (const send of [
    async () => ({ invocationId: 'other' }),
    () => new Promise(() => {}),
  ]) {
    cdp.send = send
    await assert.rejects(invokeBrowser(cdp, {}, 20), /timed out/)
    assert.equal(cdp.listenerCount(event), 0)
  }
})
test('record handoffs reject ambiguous links, incorrect detail pages and redirects before following them', async () => {
  let escaped = false
  const server = createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/wrong' })
      res.end()
      return
    }
    if (req.url === '/wrong') escaped = true
    res.writeHead(200, { 'Content-Type': 'text/html' })
    res.end('<h1>' + (req.url === '/correct' ? 'A' : 'B') + '</h1>')
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome' })
    const ctx = await browser.newContext(),
      page = await ctx.newPage()
    await page.goto('http://127.0.0.1:' + server.address().port)
    for (const [paths, status] of [
      [['correct'], 'verified'],
      [['correct', 'other'], 'unavailable'],
      [['other'], 'failed'],
      [['redirect'], 'failed'],
    ]) {
      await page.setContent(
        paths.map((path) => '<a href="/' + path + '">A</a>').join(''),
      )
      const r = await followRecord({
        page,
        result: { records: ['A'] },
        cap: { label: 'Lookup' },
        expected: ['A'],
        started: performance.now(),
        checkDetail: async (p) => (await p.locator('h1').innerText()) === 'A',
      })
      assert.equal(r.status, status)
      assert.equal(ctx.pages().length, 1)
    }
    assert(!escaped)
  } finally {
    await browser?.close()
    server.close()
  }
})

import { snapshotReview, compareReviews } from '../server/comparison.mjs'
test('review flags lost handoffs, changes in access and search regressions', () => {
  const state = {
    verified: '2026-12-16',
    digest: 'original',
    revision: 'same',
    capabilities: [
      { name: 'r', label: 'Lookup', effect: 'read', access: 'Member' },
    ],
    evidence: { r: 'List' },
    checks: ['Matches'],
    journeys: [{ label: 'Lookup', status: 'verified' }],
    discovery: {
      scope: 'restricted',
      checks: [{ label: 'Privacy', pass: true }],
    },
  }
  const base = snapshotReview(state)
  assert.equal(compareReviews(base, state).differences.length, 0)
  const next = structuredClone(state)
  next.digest = 'updated'
  next.capabilities[0].access = 'Everyone'
  next.journeys[0].status = 'failed'
  next.discovery.scope = 'anonymous'
  next.discovery.checks[0].pass = false
  delete next.evidence.r
  const diff = compareReviews(base, next)
  assert(diff.patchChanged)
  assert.equal(diff.attention, 5)
  next.verified = null
  assert.equal(compareReviews(base, next).differences.length, 1)
  next.revision = 'other'
  assert.equal(compareReviews(base, next), null)
})
