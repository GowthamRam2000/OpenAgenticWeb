import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === 'http://127.0.0.1:4514'
      ? route.continue()
      : route.abort(),
  )
  await page.goto('http://127.0.0.1:4514/')
  await page.locator('#ns-input').waitFor({ state: 'attached', timeout: 5000 })
  await page.evaluate(() => document.fonts.ready)
  await page.addScriptTag({ path: 'node_modules/axe-core/axe.min.js' })
  const issues = await page.evaluate(async () =>
    (await axe.run()).violations.map((v) => v.id),
  )
  assert.deepEqual(issues, [])
  for (const width of [1280, 1440, 1512, 1920, 2560, 1366]) {
    await page.setViewportSize({ width, height: 768 })
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.querySelector('#ns-send').getBoundingClientRect().bottom <=
            innerHeight,
      ),
    )
  }
  await page.screenshot({ path: 'reports/pilot.png' })
  const rows = page.locator('#workflows tr:has(td)')
  const count = await rows.count()
  await page.getByRole('button', { name: 'Ready for pilot' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Shortlist', exact: true }).click(),
  ])
  const { releases } = JSON.parse(readFileSync(await download.path()))
  const candidates = releases.flatMap((s) => s.workflows)
  assert(candidates.length > 0 && candidates.length < count)
  assert.equal(await rows.count(), candidates.length)
  assert(
    candidates.every(
      (w) => w.effect === 'read' && w.goals > 0 && w.goals === w.verified,
    ),
  )
  await page.getByRole('button', { name: 'All', exact: true }).click()
  assert.equal(await rows.count(), count)
  assert.deepEqual(errors, [])
  console.log({ count, candidates: candidates.length })
} finally {
  await browser.close()
}
