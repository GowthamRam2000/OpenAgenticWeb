import { say } from '../src/labels.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { withWorkspace } from './workspace.mjs'

test('Pending actions stay centered in their panels with reduced motion', async () => {
  await withWorkspace(5191, async ({ env }) => {
    await using browser = await chromium.launch({ channel: 'chrome' })
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    const studio = 'http://127.0.0.1:' + env.OAW_CATALOG_PORT + '/'
    const flagship = 'http://127.0.0.1:' + env.PILOT_PORT + '/'
    const click = (name) =>
      page.getByRole('button', { name: say(name), exact: true }).click()
    async function check(path, action) {
      const hold = Promise.withResolvers()
      await page.route(
        '**/' + path,
        async (route) => {
          await hold.promise
          await route.abort()
        },
        { times: 1 },
      )
      try {
        await action()
        const panel = page.locator('.loading-screen:not(.fullscreen)')
        await panel.waitFor()
        const result = await panel.evaluate((el) => {
          const pane = el.getBoundingClientRect()
          const box = el
            .querySelector('.loading-content')
            .getBoundingClientRect()
          return [
            Math.abs(box.left + box.right - pane.left - pane.right) / 2,
            Math.abs(box.top + box.bottom - pane.top - pane.bottom) / 2,
            el.getAnimations({ subtree: true }).length,
          ]
        })
        assert.ok(
          result[0] <= 2 && result[1] <= 2 && result[2] === 0,
          path + ' ' + result,
        )
      } finally {
        hold.resolve()
      }
      await page.locator('.loading-screen').waitFor({ state: 'hidden' })
    }
    await page.goto(studio + '#Verification')
    await check('api/verify', () => click('Run checks'))
    await click('Readiness')
    await page.fill('#url', 'https://example.com/')
    await check('api/readiness/scan', () => click('Run audit'))
    await click('Drift')
    await check('api/drift/verify', () => click('Replay check'))
    await click('Add repository')
    await page.fill('.onboard input', 'kanboard')
    await click('Inspect')
    await check('api/onboard/dry-run', () => click('Run check'))
    await click('Close')
    await click('Ask')
    await check('api/agent', () =>
      page.locator('.reviewRows button').first().click(),
    )
    await page.goto(flagship)
    await page.fill('#ns-input', 'Kanboard workflows')
    await check('inference/v1/chat/completions', () => click('Ask'))
    await page.click('#lab summary')
    await check('mode', () => click('Verify digest'))
  })
})
