import { say } from '../src/labels.js'
import { checkTheme, firstPaint } from './clip-theme.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { withWorkspace } from './workspace.mjs'

const viewport = { width: 1440, height: 900 }
const output = 'reports/clips'
mkdirSync(output, { recursive: true })
await withWorkspace(4691, async ({ env, tmp }) => {
  const browser = await chromium.launch({ channel: 'chrome' })
  const origin = (port) => 'http://127.0.0.1:' + port + '/'
  const { catalog } = await (
    await fetch(origin(env.OAW_CATALOG_PORT) + 'api/state')
  ).json()
  const studio = origin(catalog.find((a) => a.title === 'Kanboard').port)
  async function clip(name, url, ready, play) {
    const theme = name === 'assistant-readiness' ? 'light' : 'dark'
    const context = await browser.newContext({
      viewport,
      colorScheme: theme,
      recordVideo: { dir: tmp, size: viewport },
    })
    await context.addInitScript(
      (value) => localStorage.setItem('oaw-theme', value),
      theme,
    )
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const video = page.video()
    if (name !== 'assistant-readiness') {
      const loading = new URL(url)
      loading.searchParams.set('loading', '1')
      await page.goto(loading.href)
      await page.waitForSelector('.oaw-loader-mark')
      await page.waitForTimeout(1250)
    }
    await page.goto(url)
    await page.waitForSelector(ready)
    await page.evaluate(() => document.fonts.ready)
    const hold = (ms) => page.waitForTimeout(ms)
    const click = (name) =>
      page
        .getByRole('button', { name: say(name), exact: typeof name === 'string' })
        .click()
    await hold(650)
    await play(page, click, hold)
    await context.close()
    const file = output + '/' + name + '-motion.mp4'
    const raw = await video.path()
    // Chromium can record an initial about:blank before the first document paints.
    const first = firstPaint(raw)
    assert.ok(first >= 0)
    execFileSync('ffmpeg', [
      '-loglevel',
      'error',
      '-y',
      '-i',
      raw,
      '-vf',
      'trim=start_frame=' + first + ',setpts=PTS-STARTPTS',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      '-crf',
      '20',
      file,
    ])
    const {
      streams: [stream],
    } = JSON.parse(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'stream=width,height,duration,codec_name,pix_fmt',
        '-of',
        'json',
        file,
      ]),
    )
    console.log(file, stream)
    checkTheme(name)
    assert.equal(stream.width, viewport.width)
    assert.equal(stream.height, viewport.height)
    assert.equal(stream.codec_name, 'h264')
    assert.equal(stream.pix_fmt, 'yuv420p')
    assert.ok(Number(stream.duration) >= 8 && Number(stream.duration) <= 12)
  }
  try {
    await clip(
      'studio',
      studio + '#Overview',
      '.fleet',
      async (p, click, hold) => {
        await hold(650)
        await p.keyboard.press('Meta+k')
        await hold(650)
        await p.keyboard.press('ArrowDown')
        await hold(550)
        await p.keyboard.press('Enter')
        await hold(650)
        await click('Play run')
        await p.waitForSelector('.stage[data-phase=done]')
        await hold(450)
        await click('Drift')
        await hold(600)
        await click('Replay changes')
        await hold(2700)
      },
    )
    await clip(
      'assistant-readiness',
      studio + '#Release',
      '.version',
      async (p, click, hold) => {
        await click('Ask')
        await p.waitForSelector('.reviewRows')
        await hold(1550)
        await click(/^Go back to the last version/)
        await p.waitForSelector('.assistantDock .proposal')
        await hold(750)
        await p.locator('.trace summary').click()
        await hold(1700)
        await p.locator('.rail a', { hasText: 'Datasette' }).click()
        await p.locator('nav button', { hasText: say('Readiness') }).click()
        await p.waitForSelector('[aria-label="34 of 100"]')
        await hold(1150)
        await click('Projected')
        await p.waitForSelector('[aria-label="93 of 100"]')
        await p.waitForSelector('[aria-label="34 of 100"]')
        await hold(2350)
      },
    )
    await clip(
      'flagship',
      origin(env.PILOT_PORT),
      '#graph g',
      async (p, click, hold) => {
        await hold(1100)
        await click('Play run')
        await p.waitForSelector('.stage[data-phase=done]')
        await hold(700)
        await click('Test guards')
        await p.getByText('4 safeguards passed').waitFor()
        await hold(2150)
        await p.click('#issue')
        await p.waitForSelector('#approve')
        await hold(2050)
      },
    )
  } finally {
    await browser.close()
  }
})
