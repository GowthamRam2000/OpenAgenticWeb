import { say } from '../src/labels.js'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { profile } from '../server/project.mjs'
const url = 'http://127.0.0.1:' + process.env.OAW_PORT
const state = await (await fetch(url + '/api/state')).json()
assert.equal(state.revision, profile.revision)
const prefix = 'reports/' + state.title.toLowerCase()
const zip = await fetch(url + '/api/bundle')
assert.equal(zip.status, 200)
assert(
  zip.headers
    .get('content-disposition')
    .includes(state.revision.slice(0, 8) + '-source.zip'),
)
assert.equal(
  (await zip.arrayBuffer()).byteLength,
  readFileSync(profile.release + '/converted.zip').length,
)
execFileSync(
  'git',
  ['apply', '--check', resolve(profile.release, 'conversion.patch')],
  { cwd: profile.checkout },
)
const b = await chromium.launch({ channel: 'chrome' })
const issues = [],
  reports = []
try {
  const p = await b.newPage({ viewport: { width: 1440, height: 1000 } })
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => issues.push(e.message))
  await p.goto(url + '/#Workflows')
  const btn = (name) =>
    p.getByRole('button', { name: say(name), exact: typeof name === 'string' })
  await p
    .locator('nav')
    .getByRole('button', { name: say('Workflows'), exact: true })
    .click()
  await p.evaluate(() => document.fonts.ready)
  await p.evaluate(readFileSync('node_modules/axe-core/axe.min.js', 'utf8'))
  async function inspect(view) {
    const report = await p.evaluate(async () => {
      const { violations, passes, incomplete } = await window.axe.run(
        document,
        {
          runOnly: {
            type: 'tag',
            values: [
              'wcag2a',
              'wcag2aa',
              'wcag21aa',
              'wcag22aa',
              'best-practice',
            ],
          },
        },
      )
      return {
        violations: violations.map((v) => [
          v.id,
          v.nodes[0].target,
          v.nodes[0].failureSummary,
        ]),
        passes: passes.length,
        incomplete: incomplete.map((v) => v.id),
      }
    })
    reports.push({ view, ...report })
    console.log(view, report.passes, report.violations)
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    )
  }
  await p.mouse.move(0, 0)
  await p.screenshot({ path: prefix + '.png', fullPage: true })
  const body = await p.locator('body').innerText()
  assert(!/Trade Desk|Copilot|Workspace \/|\bLocal\b|\w+_\w+/i.test(body))
  await inspect('Workflows')
  await btn('Release').click()
  await p
    .locator('.trialSummary dl, .trialSummary p:not([role])')
    .first()
    .waitFor()
  await p.screenshot({ path: prefix + '-release.png', fullPage: true })
  await inspect('Release')
  await p.locator('.brand svg.emblem').waitFor()
  assert.equal(
    await p.locator('nav > div button svg').count(),
    await p.locator('nav > div button').count(),
  )
  assert(await p.getByRole('link', { name: 'Source code ZIP' }).isVisible())
  await p
    .locator('nav')
    .getByRole('button', { name: say('Readiness'), exact: true })
    .click()
  await inspect('Readiness')
  const download = p.waitForEvent('download')
  await btn('Download brief').click()
  const brief = readFileSync(await (await download).path(), 'utf8')
  assert(brief.includes(state.digest))
  assert(state.capabilities.every((c) => brief.includes(c.source)))
  if (profile.account)
    assert(brief.includes('Do not expose restricted content'))
  assert(state.discovery?.checks.length > 0)
  if (profile.account) assert.equal(state.discovery.scope, 'restricted')
  await p.screenshot({ path: prefix + '-discoverability.png', fullPage: true })
  await btn('Outcomes').click()
  await btn('Review trial').waitFor()
  const data = await (await fetch(url + '/api/outcomes/30/download')).json()
  assert.equal(data.digest, state.digest)
  assert.equal(
    data.agent.verified,
    data.events.filter((e) => e.kind === 'goal' && e.status === 'verified')
      .length,
  )
  assert.equal(
    data.workflows.length,
    state.capabilities.filter((c) => c.effect !== 'manual').length,
  )
  await p.screenshot({ path: prefix + '-outcomes.png', fullPage: true })
  await inspect('Outcomes')
  await btn('Review trial').click()
  await btn('Cancel').click()
  await btn('Preview activity').click()
  await inspect('Preview')
  await p.getByLabel('Reporting period').selectOption('7')
  await btn('Agent trials').click()
  await p
    .locator('nav')
    .getByRole('button', { name: say('Workflows'), exact: true })
    .click()
  for (const [prefix, effect] of [
    ['Reading', 'read'],
    ['Form filling', 'draft'],
    ['People only', 'manual'],
  ]) {
    await btn(new RegExp('^' + prefix + ' ')).click()
    assert.equal(
      await p.locator('tbody tr.data').count(),
      state.capabilities.filter((c) => c.effect === effect).length,
    )
  }
  await btn(/^All /).click()
  const first = state.capabilities[0]
  await btn(first.label).press('Enter')
  await btn('Open source').click()
  await p.locator('.sourceBox .highlight').waitFor()
  assert.equal(p.url(), url + '/#Workflows')
  assert(
    (
      await p.getByRole('link', { name: 'Open on GitHub' }).getAttribute('href')
    ).includes(state.revision),
  )
  await inspect('Source')
  await btn('Hide source').click()
  const search = p.getByRole('searchbox')
  await search.fill('zzzzzzzz')
  await btn('Clear filters').click()
  await p.locator('.ask').click()
  await p
    .locator('.drawer')
    .getByRole('button', { name: /^Which tests passed, and who has access/ })
    .click()
  await p
    .locator('.conversation article p', { hasText: 'tests passed' })
    .waitFor()
  assert(
    (await p.locator('.conversation article p').first().innerText()).includes(
      'tests passed',
    ),
  )
  await inspect('Assistant')
  await p.keyboard.press('Escape')
  await p.waitForSelector('.ask:focus')
  assert(await p.locator('.ask').evaluate((n) => n === document.activeElement))
  await btn('Verification').click()
  if (state.journeys?.length) {
    await p.locator('.journeys summary').first().click()
    assert(await p.locator('.journeys ol').first().isVisible())
    await p.screenshot({ path: prefix + '-verification.png', fullPage: true })
  }
  await inspect('Verification')
  await btn('Changes').click()
  if (state.comparison) assert(await p.locator('.comparison').isVisible())
  await p.locator('.patchReview summary').click()
  assert(await p.getByRole('region', { name: 'Source changes' }).isVisible())
  await inspect('Changes')
  await p
    .locator('nav')
    .getByRole('button', { name: say('Workflows'), exact: true })
    .click()
  await btn('Review conversion').click()
  await inspect('Confirmation')
  await p.keyboard.press('Escape')
  await btn(first.label).click()
  for (const width of [320, 390, 720, 900]) {
    await p.setViewportSize({ width, height: 844 })
    if (width === 390) {
      await p.mouse.move(0, 0)
      await p.screenshot({ path: prefix + '-mobile.png', fullPage: true })
      await inspect('Mobile')
    }
    for (const tab of [
      'Release',
      'Outcomes',
      'Readiness',
      'Changes',
      'Verification',
      'Workflows',
    ]) {
      await p
        .locator('nav')
        .getByRole('button', { name: say(tab), exact: true })
        .click()
      if (tab === 'Outcomes') {
        await btn('Review trial').waitFor()
        if (width === 390)
          await p.screenshot({
            path: prefix + '-outcomes-mobile.png',
            fullPage: true,
          })
      }
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        tab + ' overflow ' + width,
      )
    }
  }
  const other = state.catalog.find(
    (a) => a.port !== Number(process.env.OAW_PORT),
  )
  if (other) {
    await p
      .locator('.rail a[href="http://127.0.0.1:' + other.port + '/#Release"]')
      .click()
    await p.locator('.rail a[aria-current]', { hasText: other.title }).waitFor()
  }
  writeFileSync(
    prefix + '-accessibility.json',
    JSON.stringify(reports, null, 2),
  )
  assert.deepEqual(issues, [])
  assert(reports.every((r) => !r.violations.length))
} finally {
  await b.close()
}
