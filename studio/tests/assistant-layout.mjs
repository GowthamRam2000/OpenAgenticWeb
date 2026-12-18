import { say } from '../src/labels.js'
import { withWorkspace } from './workspace.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import axe from 'axe-core'

await withWorkspace(4791, async ({ env }) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({
      viewport: { width: 1100, height: 800 },
    })
    page.setDefaultTimeout(5000)
    await page.addInitScript({ content: axe.source })
    await page.goto('http://127.0.0.1:' + env.OAW_CATALOG_PORT + '/#Release')
    await page.locator('.rail a', { hasText: 'RetailCheck' }).click()
    await page.locator('.version').first().waitFor()
    await page.locator('.ask').click()
    await page.locator('.reviewRows').waitFor()
    await page.getByText('No earlier version').waitFor()
    for (const view of ['Workflows', 'Outcomes', 'Changes', 'Release']) {
      await page.locator('nav button', { hasText: say(view) }).click()
      await page.waitForTimeout(300)
      const metrics = await page.evaluate(() => {
        const pane = document.querySelector('.desk')
        return [
          pane.clientWidth,
          pane.scrollWidth,
          document.documentElement.scrollWidth,
        ]
      })
      console.log(view, metrics)
      assert.deepEqual(metrics, [488, 488, 1100])
    }
    const question = page.locator('.assistantDock input')
    await question.fill('Manual boundaries')
    await question.press('Enter')
    await page
      .locator('.conversation article p', { hasText: 'Jobs only people do' })
      .waitFor()
    await page.getByRole('button', { name: 'New', exact: true }).click()
    await page.locator('.reviewRows').waitFor()
    for (const width of [1099, 390, 1100]) {
      await page.setViewportSize({ width, height: 800 })
      await page.waitForSelector(
        width < 1100
          ? '.assistantDock:modal'
          : '.assistantDock[open]:not(:modal)',
      )
      for (const theme of ['light', 'dark']) {
        console.log('checking', width, theme)
        await page.selectOption('#theme', theme, { force: true })
        const result = await page.evaluate(async () => {
          document.getAnimations().forEach((a) => a.finish())
          return (await window.axe.run()).violations.map((v) => [
            v.id,
            v.nodes.map((n) => n.target),
          ])
        })
        console.log(width, theme, result)
        assert.deepEqual(result, [])
      }
    }
    await page.keyboard.press('Escape')
    await page.waitForSelector('.assistantDock', { state: 'hidden' })
  } finally {
    await browser.close()
  }
})
