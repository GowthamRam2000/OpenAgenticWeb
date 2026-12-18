import { say } from '../src/labels.js'
import { checkTheme } from './clip-theme.mjs'
import { businessCopy } from './business-copy.mjs'
import { unzipSync } from 'fflate'
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import axe from 'axe-core'
import assert from 'node:assert/strict'
import { withWorkspace } from './workspace.mjs'
import { copyFileSync, rmSync } from 'node:fs'

const sizes = [
  [1440, 900, 2],
  [1280, 800, 1],
  [1366, 768, 1],
  [1512, 982, 2],
  [1920, 1080, 1],
  [2560, 1440, 1],
  [3840, 2160, 1],
]
await withWorkspace(4591, async ({ env, tmp }) => {
  let checks = 0
  const failures = [],
    metrics = []
  await using browser = await chromium.launch({ channel: 'chrome' })
  const { catalog } = await (
    await fetch('http://127.0.0.1:' + env.OAW_CATALOG_PORT + '/api/state')
  ).json()
  assert.equal(catalog.length, 3)
  for (const port of [env.PILOT_PORT, catalog[0].port]) {
    const origin = 'http://127.0.0.1:' + port
    const admin = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: 'dark',
      httpCredentials: {
        origin,
        username: 'admin',
        password: readFileSync(tmp + '/.admin', 'utf8').trim(),
      },
    })
    await admin.addInitScript({ content: axe.source })
    await admin.goto(origin + '/admin')
    await admin.waitForSelector('html[data-theme=dark] tbody td', {
      state: 'attached',
    })
    for (const mode of ['light', 'dark']) {
      await admin.selectOption('#theme', mode)
      await admin.reload()
      await admin.waitForSelector('html[data-theme=' + mode + '] tbody td', {
        state: 'attached',
      })
      assert.equal(await admin.inputValue('#theme'), mode)
      const alignment = await admin.evaluate(async () => {
        await document.fonts.ready
        const tops = [...document.querySelectorAll('dl dd')].map(
          (el) => el.getBoundingClientRect().top,
        )
        const label = document.querySelector('#live').closest('label')
        const range = document.createRange()
        range.selectNodeContents(label.lastChild)
        return {
          count: tops.length,
          spread: Math.max(...tops) - Math.min(...tops),
          lines: range.getClientRects().length,
          fits: label.scrollWidth <= label.clientWidth,
        }
      })
      assert.equal(alignment.count, 5)
      assert.ok(
        alignment.spread <= 2 && alignment.lines === 1 && alignment.fits,
        JSON.stringify(alignment),
      )
      console.log('admin alignment', alignment)
      assert.deepEqual(
        await admin.evaluate(async () =>
          (await window.axe.run()).violations.map((v) => v.id),
        ),
        [],
      )
      if (port === env.PILOT_PORT)
        await admin.screenshot({ path: 'reports/ui/admin-' + mode + '.png' })
      console.log('admin', port, mode, 'axe passed')
    }
    await admin.close()
  }
  for (const [width, height, dpr] of sizes) {
    const page = await browser.newPage({
      colorScheme: 'light',
      viewport: { width, height },
      deviceScaleFactor: dpr,
      reducedMotion: width === 3840 ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(8000)
    await page.addInitScript({ content: axe.source })
    page.on('pageerror', (err) => failures.push(err.message))
    for (const [surface, port] of [
      ['studio', catalog[0].port],
      ['flagship', env.PILOT_PORT],
    ]) {
      for (const mode of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: mode })
        await page.goto('http://127.0.0.1:' + port + '/?loading=1')
        await page.waitForSelector(
          'html[data-theme=' + mode + '] .loading-content',
        )
        const result = await page.evaluate(async () => {
          await document.fonts.ready
          const pane = document
            .querySelector('.loading-screen')
            .getBoundingClientRect()
          const content = document
            .querySelector('.loading-content')
            .getBoundingClientRect()
          return {
            dx: Math.abs(
              content.x + content.width / 2 - pane.x - pane.width / 2,
            ),
            dy: Math.abs(
              content.y + content.height / 2 - pane.y - pane.height / 2,
            ),
            overflow:
              document.documentElement.scrollWidth > innerWidth ||
              document.documentElement.scrollHeight > innerHeight,
            axe: (await axe.run()).violations.map((v) => v.id),
            width: pane.width,
            height: pane.height,
          }
        })
        console.log(surface, mode, result)
        assert.ok(
          result.dx <= 1 &&
            result.dy <= 1 &&
            !result.overflow &&
            result.width === width &&
            result.height === height,
        )
        assert.deepEqual(result.axe, [])
        if (width === 1440)
          await page.screenshot({
            path: 'reports/ui/loading-' + surface + '-' + mode + '.png',
          })
      }
    }
    await page.emulateMedia({ colorScheme: 'light' })
    async function singleRing(selector) {
      const input = page.locator(selector)
      await input.focus()
      assert.deepEqual(
        await input.evaluate((el) => {
          const outer = getComputedStyle(el.parentElement)
          return [
            getComputedStyle(el).outlineStyle,
            outer.outlineStyle,
            outer.boxShadow,
          ]
        }),
        ['none', 'solid', 'none'],
      )
    }
    async function check(name, capture = false) {
      console.log(width, name)
      if (
        name === 'overview' ||
        name === 'flagship-wwaw' ||
        name.endsWith('-release')
      )
        businessCopy(await page.locator('body').innerText(), name)
      await page.mouse.move(0, 0)
      await page.evaluate(() => document.fonts.ready)
      // Inspect the settled view, including any interaction-triggered transitions.
      await page.evaluate(() =>
        Promise.all(
          document.getAnimations().map((a) => a.finished.catch(() => {})),
        ),
      )
      const audit = () =>
        page.evaluate(async () => {
          const tableErrors = []
          let clearance = Infinity,
            columns = 0
          for (const table of document.querySelectorAll('table')) {
            if (!table.offsetWidth) continue
            const headers = [...table.tHead.rows[0].cells]
            const edges = new Map()
            for (const row of table.rows) {
              let right = -Infinity
              for (const cell of row.cells) {
                if (cell.colSpan > 1) continue
                const head = headers[cell.cellIndex]
                if (Boolean(cell.offsetWidth) !== Boolean(head.offsetWidth))
                  tableErrors.push('visibility ' + head.textContent)
                if (!cell.offsetWidth) continue
                columns++
                if (
                  getComputedStyle(cell).textAlign !==
                  getComputedStyle(head).textAlign
                )
                  tableErrors.push('alignment ' + head.textContent)
                const walker = document.createTreeWalker(
                  cell,
                  NodeFilter.SHOW_TEXT,
                )
                const range = document.createRange(),
                  rects = []
                while (walker.nextNode()) {
                  if (
                    !walker.currentNode.textContent.trim() ||
                    walker.currentNode.parentElement.closest('.sr,[hidden]')
                  )
                    continue
                  range.selectNodeContents(walker.currentNode)
                  rects.push(
                    ...[...range.getClientRects()].filter((r) => r.width),
                  )
                }
                if (!rects.length) continue
                const gap = Math.min(...rects.map((r) => r.left)) - right
                clearance = Math.min(clearance, gap)
                if (
                  gap <
                  (cell.matches('.comparison .col-num + .col-badge') ? 32 : 24)
                )
                  tableErrors.push([cell.textContent, gap])
                right = Math.max(...rects.map((r) => r.right))
                if (
                  cell.matches('tbody td') &&
                  getComputedStyle(cell).textAlign === 'right'
                ) {
                  const bounds = edges.get(head) ?? { min: right, max: right }
                  bounds.min = Math.min(bounds.min, right)
                  bounds.max = Math.max(bounds.max, right)
                  edges.set(head, bounds)
                  if (bounds.max - bounds.min > 1.5)
                    tableErrors.push(['right edge', head.textContent, bounds])
                }
              }
            }
          }
          const violations = (await window.axe.run()).violations.map((v) => [
            v.id,
            v.nodes.map((n) => [n.target, n.failureSummary]),
          ])
          const clipped = [...document.querySelectorAll('body *')]
            .filter((e) => {
              // SVG text scroll metrics mix viewBox units and CSS pixels in Chromium.
              if (e instanceof SVGTextElement) {
                const box = e.getBoundingClientRect()
                const frame = (
                  e.closest('[role=button]')?.querySelector('rect') ??
                  e.ownerSVGElement
                ).getBoundingClientRect()
                return (
                  box.left < frame.left - 1 ||
                  box.right > frame.right + 1 ||
                  box.top < frame.top - 1 ||
                  box.bottom > frame.bottom + 1
                )
              }
              if (
                !e.clientWidth ||
                e.closest(
                  '.sr, [hidden], dialog:not([open]), details:not([open]) > :not(summary)',
                )
              )
                return false
              const s = getComputedStyle(e),
                r = e.getBoundingClientRect()
              return (
                r.left < -1 ||
                r.right > innerWidth + 1 ||
                (e.scrollWidth > e.clientWidth + 1 &&
                  !['scroll', 'auto'].includes(s.overflowX)) ||
                (e.scrollHeight > e.clientHeight + 1 &&
                  ['hidden', 'clip'].includes(s.overflowY))
              )
            })
            .map((e) => [e.tagName, e.className, e.scrollWidth, e.clientWidth])
          const rail = document.querySelector('.rail')?.getBoundingClientRect()
          const main = document.querySelector('main')
          const content = main.getBoundingClientRect()
          const paneStart = rail?.right ?? 0
          const paneEnd =
            document
              .querySelector('.assistantDock[open]')
              ?.getBoundingClientRect().left ?? innerWidth
          if (content.right > paneEnd) throw Error('Dock overlaps main')
          const sections = [
            ...main.querySelectorAll(
              ':scope > *, :scope > .portfolio > *, :scope > section:has(nav) > *',
            ),
          ]
            .filter(
              (e) =>
                !e.matches('.portfolio, section:has(nav), [hidden]') &&
                getComputedStyle(e).position !== 'fixed',
            )
            .map((e) => e.getBoundingClientRect())
            .filter((r) => r.height && r.width)
            .sort((a, b) => a.top - b.top)
          // Adjacent columns share a row. Track the bottom of their union.
          let bottom = sections[0]?.top,
            maxInterSectionGapPx = 0
          for (const r of sections) {
            maxInterSectionGapPx = Math.max(
              maxInterSectionGapPx,
              r.top - bottom,
            )
            bottom = Math.max(bottom, r.bottom)
          }
          const values = [
            ...document.querySelectorAll(
              'main dd, main b, main small[role=status], main .pill, main td, main strong',
            ),
          ].filter(
            (e) =>
              e.getClientRects().length &&
              (/^[$+−-]?\d[\d., /×%→$+-]*(?:ms|s|KB|MB|tokens)?(?: parallel)?$/i.test(
                e.textContent.trim(),
              ) ||
                /^\d+ ((checked|signed) answers|of \d+) · [\d.]+ ms$|^\d+\/\d+ passed · \$/.test(
                  e.textContent.trim(),
                )),
          )
          const wrapped = values.filter((e) => {
            // Compare glyphs only. A nested badge or coverage bar has its own box.
            const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
            const range = document.createRange()
            let top = -Infinity,
              bottom = Infinity
            while (walker.nextNode()) {
              if (!walker.currentNode.textContent.trim()) continue
              range.selectNodeContents(walker.currentNode)
              for (const rect of range.getClientRects()) {
                if (!rect.width) continue
                top = Math.max(top, rect.top)
                bottom = Math.min(bottom, rect.bottom)
              }
            }
            return top >= bottom
          })
          const inspector = document.querySelector('.inspector')
          const card = inspector?.getBoundingClientRect()
          const last = inspector?.lastElementChild.getBoundingClientRect()
          const railBottom = document
            .querySelector('main > aside')
            ?.getBoundingClientRect().bottom
          const occupancy = (edge) =>
            Math.min(1, (edge + scrollY) / innerHeight)
          return {
            verticalOccupancy: occupancy(bottom),
            railOccupancy: railBottom && occupancy(railBottom),
            inspectorUtilization:
              card && (last.bottom - card.top) / card.height,
            tableErrors,
            columns,
            minClearance: Number.isFinite(clearance) ? clearance : null,
            railLeftPx: rail?.left ?? null,
            mainContentWidth: content.width,
            mainPaneWidth: paneEnd - paneStart,
            horizontalFillRatio: content.width / (paneEnd - paneStart),
            leftGap: content.left - paneStart,
            rightGap: paneEnd - content.right,
            sectionCount: sections.length,
            maxInterSectionGapPx,
            metricCount: values.length,
            wrappedMetricCount: wrapped.length,
            wrapped: wrapped.map((e) => e.textContent),
            cutoff: clipped.length > 0,
            axeViolations: violations.length,
            scale: devicePixelRatio,
            overflow: document.documentElement.scrollWidth > innerWidth,
            violations,
            clipped,
          }
        })
      async function theme(value) {
        await page.selectOption('#theme', value, { force: true })
        await page.evaluate(async (value) => {
          if (document.documentElement.dataset.theme !== value)
            throw Error('Theme bootstrap failed')
          await new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(resolve)),
          )
          document.getAnimations().forEach((a) => a.finish())
        }, value)
      }
      const result = await audit()
      await theme('dark')
      const dark = await audit()
      if (
        width === 1440 &&
        [
          'overview',
          'federation',
          'drift',
          'flagship-wwaw',
          'guards',
          'kanboard-release',
          'command-palette',
          'assistant-agui',
        ].includes(name)
      )
        await page.screenshot({
          path:
            'reports/ui/' +
            name
              .replace('-wwaw', '')
              .replace('guards', 'flagship-guards')
              .replace('assistant-agui', 'assistant-active') +
            '-dark.png',
        })
      if (
        width >= 2560 &&
        ['overview', 'federation', 'flagship-wwaw'].includes(name)
      ) {
        for (const view of [result, dark]) {
          console.log(
            'occupancy',
            name,
            width,
            view.verticalOccupancy,
            view.railOccupancy,
            view.inspectorUtilization,
          )
          assert.ok(view.verticalOccupancy >= 0.85)
          if (name === 'flagship-wwaw') assert.ok(view.railOccupancy >= 0.85)
          if (name === 'federation')
            assert.ok(
              view.inspectorUtilization >= 0.85 &&
                view.inspectorUtilization <= 1,
            )
        }
      }
      result.darkVerticalOccupancy = dark.verticalOccupancy
      result.darkRailOccupancy = dark.railOccupancy
      result.darkInspectorUtilization = dark.inspectorUtilization
      await theme('light')
      result.darkAxeViolations = dark.axeViolations
      result.darkMinClearance = dark.minClearance
      if (
        dark.violations.length ||
        dark.clipped.length ||
        dark.tableErrors.length ||
        dark.overflow ||
        dark.wrappedMetricCount
      ) {
        console.error('dark', width, name, JSON.stringify(dark).slice(0, 1700))
        failures.push([name, width, dark])
      }
      metrics.push({ name, width, height, ...result })
      checks++
      const wideScreen = width >= 2560
      const isStudio = new URL(page.url()).port !== env.PILOT_PORT
      if (
        result.tableErrors.length ||
        result.scale !== dpr ||
        (isStudio && result.railLeftPx !== 0) ||
        result.horizontalFillRatio <
          (width === 3840 ? 0.8 : wideScreen ? 0.7 : 0.72) ||
        Math.abs(result.leftGap - result.rightGap) > 4 ||
        !result.sectionCount ||
        result.maxInterSectionGapPx > (wideScreen ? 64 : 48) ||
        (name === 'federation' && result.metricCount < 3) ||
        result.wrappedMetricCount ||
        result.overflow ||
        result.violations.length ||
        result.clipped.length
      ) {
        console.error(name, width, JSON.stringify(result).slice(0, 1500))
        failures.push([name, width, result])
      }
      const wide =
        (width === 2560 && ['overview', 'flagship-wwaw'].includes(name)) ||
        (width === 3840 && name === 'federation')
      if (wide) name = name.replace('-wwaw', '') + '-' + width

      if (wide || (capture && width === 1440))
        await page.screenshot({ path: 'reports/ui/' + name + '.png' })
      if (name === 'overview' && width === 1440)
        copyFileSync('reports/ui/overview.png', 'reports/ui/portfolio.png')
    }
    rmSync(env.OAW_CHARTER_LEDGER, { force: true })
    await page.goto('http://127.0.0.1:' + env.PILOT_PORT + '/')
    await page.waitForSelector('#ns-send:enabled')
    assert.equal(await page.textContent('#site-score'), '100/100')
    await page.waitForSelector('#graph g')
    assert.equal(await page.locator('#graph g').count(), 9)
    if (width === 1440) {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.waitForSelector('html[data-theme=dark]')
      await page.selectOption('#theme', 'light')
      await page.reload()
      await page.waitForSelector('#graph g')
      assert.equal(
        await page.locator('html').getAttribute('data-theme'),
        'light',
      )
      await page.emulateMedia({ colorScheme: 'light' })
    }
    await check('flagship-wwaw', true)
    async function playback() {
      await page.locator('.stage .peer').first().hover()
      await page.waitForSelector('.stage .peer.quiet')
      await page.getByRole('button', { name: 'Run replay' }).click()
      await page.waitForSelector('.stage[data-phase=done]')
      // Studio replays saved, hash-chained answers, which stay "checked".
      if (!(await page.locator('#simulation').count()))
        return await page
          .locator('[role=status]', { hasText: '6 checked answers' })
          .waitFor()
      // The Flagship says "signed" only when live peer receipts verified;
      // without reachable peers the saved six answers stay "checked".
      const status = page.locator('#simulation[data-signatures]')
      await status.waitFor()
      const text = await status.textContent()
      if ((await status.getAttribute('data-signatures')) === 'unverified')
        assert.match(text, /^6 checked answers · /)
      else assert.match(text, /^4 signed answers · [\d.]+ ms$/)
    }
    if (width === 1440 || width === 3840) await playback()
    await page.click('#issue')
    await check('charter')
    await page.click('#approve')
    await page.waitForSelector('#receipts code')
    for (const [path, key] of [
      ['/mcp', 'fleet_overview'],
      ['/a2a', 'skills'],
    ]) {
      await page.click('#protocols a[href="' + path + '"]')
      await page.locator('#discovery', { hasText: key }).waitFor()
    }
    await page.click('#filter')
    assert.equal(
      await page.locator('#workflows td.eligible').count(),
      await page.locator('#workflows tr:has(td)').count(),
    )
    await page.click('#all')
    await page.click('#reject')
    await page.getByText('4 safeguards passed').waitFor()
    assert.equal(await page.locator('#audit details[open]').count(), 0)
    assert.doesNotMatch(
      await page.innerText('#audit'),
      /127\.0\.0\.1|composition cycle detected/,
    )
    await page.evaluate(() => scrollTo(0, 0))
    await check('guards')
    for (const app of catalog) {
      const url = 'http://127.0.0.1:' + app.port
      const state = await (await fetch(url + '/api/state')).json()
      const prefix = app.title.toLowerCase()
      const click = (name) =>
        page.getByRole('button', { name: say(name), exact: true }).first().click()
      await page.goto(url + '/#Release')
      await page.waitForSelector('.version')
      await page.waitForSelector('.trialSummary dl,.trialSummary p:not([role])')
      await check(prefix + '-release', prefix !== 'datasette')
      await page.getByRole('button', { name: /^People only / }).click()
      assert.equal(
        await page.locator('.coverageList li').count(),
        state.capabilities.filter((c) => c.effect === 'manual').length,
      )
      await click('Clear filters')
      if (prefix === 'kanboard') {
        await click('Overview')
        await page.waitForSelector('.fleet')
        await page.getByText(/sent back \d+ checked answers/).waitFor()
        await check('overview', true)
        if (width === 1440) {
          const result = page.locator('.impact footer b')
          const before = await result.textContent()
          await page.locator('.impact input').first().press('ArrowRight')
          assert.notEqual(await result.textContent(), before)
          await page.locator('.impact input').first().press('ArrowLeft')
        }
        if (width === 1440)
          copyFileSync('reports/ui/overview.png', 'reports/ui/portfolio.png')
        await page.keyboard.press('Control+k')
        await page.waitForSelector('.palette[open]')
        await page.focus('.palette input')
        assert.deepEqual(
          await page
            .locator('.palette label')
            .evaluate((label) => [
              getComputedStyle(label.querySelector('input')).outlineStyle,
              getComputedStyle(label).borderBottomWidth,
              getComputedStyle(label).borderTopLeftRadius,
            ]),
          ['none', '2px', '8px'],
        )
        await check('command-palette', true)
        await page.keyboard.press('ArrowDown')
        assert.equal(
          await page.locator('.palette [aria-selected=true]').count(),
          1,
        )
        assert.equal(
          await page
            .locator('.palette input')
            .getAttribute('aria-activedescendant'),
          'cmd-1',
        )
        await page.keyboard.press('Enter')
        await page.waitForSelector('.vertex')
        await page.locator('.rail button[aria-current]').click()
        await check('federation', true)
        if (width === 1440 || width === 3840) await playback()
        await page.getByRole('button', { name: 'Kanboard peer' }).click()
        await page
          .locator('.inspector')
          .getByText('kanboard_rbac', { exact: true })
          .waitFor()
        await click('Drift')
        await page.waitForSelector('.diffs')
        await check('drift', true)
        assert.deepEqual(
          await page
            .locator('.diffs pre')
            .evaluateAll((panes) =>
              panes.map(
                (pane) =>
                  getComputedStyle(pane).overflowX === 'auto' &&
                  [...pane.children].every(
                    (line) => getComputedStyle(line).whiteSpace === 'pre',
                  ),
              ),
            ),
          [true, true],
        )
        if (width === 3840) {
          await click('Next change')
          const phase = page.locator('.stages button[aria-pressed=true]')
          for (const [key, label] of [
            ['ArrowRight', 'Break'],
            ['End', 'Recovery'],
            ['Home', 'Before'],
            ['ArrowLeft', 'Before'],
          ]) {
            await phase.press(key)
            assert.ok((await phase.textContent()).includes(label))
          }
        }
        if (width === 1440) {
          await page.locator('.stages button').nth(1).click()
          await page.waitForSelector('.spotlight:first-child [data-edit=true]')
          await click('Replay changes')
          await page.waitForSelector('.spotlight:last-child [data-edit=true]')
          await page.waitForSelector(
            '.stages div:last-child [aria-pressed=true]',
          )
        }
        if (width === 1280) {
          await click('Replay check')
          await page.getByText(/Replay passed/).waitFor({ timeout: 90000 })
        }
        await click('Security')
        await page.waitForSelector('.containment')
        await check('security', true)
        if (width === 1440) {
          await page.route(
            '**/api/security/safety',
            async (route) => {
              const data = await (await route.fetch()).json()
              data.checks[0].passed = false
              delete data.checks[1].after
              data.checks = [
                { key: 'new', name: 'New control', passed: false },
                ...data.checks
                  .reverse()
                  .map((c) => ({ ...c, id: c.name, name: undefined })),
              ]
              await route.fulfill({ json: data })
            },
            { times: 1 },
          )
          await click('Drift')
          await page.waitForSelector('.diffs')
          await click('Security')
          await page.waitForSelector('.containment .failed')
          assert.equal(await page.locator('.failed svg').count(), 2)
          await page.locator('.containment .unconfirmed').waitFor()
          for (const value of ['dark', 'light']) {
            await page.selectOption('#theme', value)
            assert.deepEqual(
              await page.evaluate(async () => {
                document.getAnimations().forEach((a) => a.finish())
                return (
                  await window.axe.run(document.querySelector('main'))
                ).violations.map((v) => v.id)
              }),
              [],
            )
          }
          assert.match(
            await page.locator('.rule').first().innerText(),
            /New control/,
          )
          assert.match(
            await page.locator('.rule').nth(1).innerText(),
            /Login privacy/,
          )
          assert.match(
            await page.locator('.rule').last().innerText(),
            /Typing protection/,
          )
          assert.ok(
            await page.locator('.rule .failed').evaluate((el) => {
              const good = getComputedStyle(
                  document.querySelector('.rule .passed'),
                ),
                bad = getComputedStyle(el)
              return (
                good.color !== bad.color &&
                good.backgroundColor !== bad.backgroundColor
              )
            }),
          )
        }
        await click('Protocols')
        await page.waitForSelector('.box pre')
        await check('protocols', true)
        for (const [name, key] of [
          ['MCP', 'sha256'],
          ['A2A', 'completed'],
        ]) {
          await page.getByLabel('Protocol', { exact: true }).selectOption(name)
          await click('Run tool')
          await page.locator('.response', { hasText: key }).waitFor()
          await check(name)
        }
        await page.keyboard.press('Meta+k')
        await page.locator('.palette input').fill('new app')
        assert.equal(await page.locator('.palette [role=option]').count(), 1)
        await page.keyboard.press('Escape')
        await click('Add repository')
        await page.locator('.onboard input').fill('kanboard')
        await click('Inspect')
        await click('Run check')
        await page.locator('.onboard .outcome').waitFor()
        await check('onboard')
        await click('Close')
        await click('Overview')
        await page.locator('.fleet a', { hasText: 'Kanboard' }).click()
        await page.waitForSelector('.version')
        let requests = 0
        page.on('request', (r) => {
          if (/rollback|remediation.zip/.test(r.url())) requests++
        })
        await click('Roll back')
        await page.locator('.proposal summary').click()
        await page
          .locator('.proposal')
          .getByText(state.history.find((v) => !v.active).digest, {
            exact: true,
          })
          .waitFor()
        assert.equal(
          await page.locator('.proposal .proofSeal path').getAttribute('d'),
          await page
            .locator('.releaseDocs .provenance:last-child path')
            .first()
            .getAttribute('d'),
        )
        await click('Dismiss')
        await page.evaluate(() => scrollTo(0, 0))
        await click('Ask')
        await page.waitForSelector(
          'dialog[aria-label="Questions"] input:focus',
        )
        await singleRing('.assistantDock input')
        assert.equal(await page.locator('.assistantDock:modal').count(), 0)
        await check('assistant-docked')
        if (width === 1440) {
          await page.screenshot({
            path: 'reports/ui/assistant-docked-light.png',
          })
          await page.selectOption('#theme', 'dark', { force: true })
          await page.evaluate(() =>
            document.getAnimations().forEach((a) => a.finish()),
          )
          assert.deepEqual(
            await page.evaluate(async () =>
              (await window.axe.run()).violations.map((v) => v.id),
            ),
            [],
          )
          await page.screenshot({ path: 'reports/ui/assistant-dark.png' })
          copyFileSync(
            'reports/ui/assistant-dark.png',
            'reports/ui/assistant-docked-dark.png',
          )
          await page.selectOption('#theme', 'light', { force: true })
        }
        await page
          .getByRole('button', { name: /^Go back to the last version/ })
          .click()
        await page.waitForSelector('.drawer .proposal')
        await check('assistant-agui', true)
        await page.locator('.trace summary').click()
        assert.equal(await page.locator('.trace li').count(), 6)
        await page.locator('.trace summary').click()
        await click('Dismiss')
        assert.equal(requests, 0)
        await click('New')
        await page
          .getByRole('button', { name: /^Download the recommended fixes/ })
          .click()
        await page.waitForSelector('.drawer .proposal')
        assert.equal(requests, 0)
        const download = page.waitForEvent('download')
        await click('Download')
        assert.equal((await download).suggestedFilename(), 'remediation.zip')
        assert.equal(await (await download).failure(), null)
        await click('Close questions')
        // Inspect the approved POST without switching the active release.
        const rollback = '**/api/releases/rollback'
        await page.route(rollback, (r) => r.fulfill({ json: state }), {
          times: 1,
        })
        await click('Roll back')
        const posted = page.waitForRequest(rollback)
        await click('Approve')
        const request = await posted
        assert.equal(request.method(), 'POST')
        assert.deepEqual(request.postDataJSON(), {
          id: state.id,
          digest: state.digest,
          targetDigest: state.history.find((v) => !v.active).digest,
        })
        await page.evaluate(() => scrollTo(0, 0))
      }
      for (const [tab, selector] of Object.entries({
        Outcomes: '.outcomes .stats:nth-of-type(3)',
        Workflows: '.data',
        Readiness: '.files pre',
        Verification: '.check',
        Changes: '.patchReview',
      })) {
        await page
          .locator('nav[aria-label="Application"]')
          .getByRole('button', { name: say(tab), exact: true })
          .click()
        await page.waitForSelector(selector)
        const name = prefix + '-' + tab.toLowerCase()
        await check(
          name,
          [
            'kanboard-outcomes',
            'kanboard-workflows',
            'datasette-readiness',
          ].includes(name),
        )
        if (tab === 'Workflows') await singleRing('.search input')
        if (tab === 'Readiness') await singleRing('#url')
        if (tab === 'Outcomes' && prefix === 'kanboard') {
          const bar = page.locator('.volume rect').last()
          const total = await bar.getAttribute('width')
          await page.locator('.xray > div').first().hover()
          assert.notEqual(await bar.getAttribute('width'), total)
          await page.mouse.move(0, 0)
          assert.equal(await bar.getAttribute('width'), total)
        }
        if (tab === 'Workflows')
          assert.equal(
            await page.locator('.data').count(),
            state.capabilities.length,
          )
        if (tab === 'Workflows' && prefix === 'kanboard') {
          if (width === 1440) {
            await page.setViewportSize({ width: 390, height: 844 })
            assert.deepEqual(
              await page.locator('thead th:visible').allTextContents(),
              ['Job', 'AI limit', 'Switch'],
            )
            assert.deepEqual(
              await page
                .locator('tr.data')
                .first()
                .locator(':scope > :visible')
                .evaluateAll((cells) => cells.map((c) => c.classList[0])),
              ['workflow', 'ceiling', 'policy-control'],
            )
            await page.setViewportSize({ width, height })
          }
          const row = page.locator('.segments').first()
          await row.getByText('Off').click()
          await row
            .locator('button[aria-pressed=true]', { hasText: 'Off' })
            .waitFor()
          await row.locator('button').last().click()
          await row
            .locator('button[aria-pressed=true]')
            .last()
            .filter({ hasNotText: 'Off' })
            .waitFor()
          await click('Policy audit')
          await page.waitForSelector('.policy pre')
          await check('policy-audit')
          await click('Close')
        }
        if (tab === 'Readiness') {
          if (prefix !== 'kanboard') {
            const measured = await page.locator('.gauge text').textContent()
            await click('Projected')
            assert.equal(
              await page.locator('.gauge text').textContent(),
              measured,
            )
            const statusText = await page
              .locator('.scorePair [role=status]')
              .innerText()
            assert.match(statusText, /^Projected after fixes\n/)
            assert.match(
              statusText,
              prefix === 'datasette'
                ? /93 \/ 100 · \+59 pts/
                : /97 \/ 100 · \+57 pts/,
            )
            assert.match(statusText, /Requires applying recommended fixes/)
            assert.equal((statusText.match(/\bProjected\b/g) ?? []).length, 1)
            assert.equal(await page.locator('.gauge path[d]').count(), 100)
            if (width === 1440 && prefix === 'datasette') {
              await page.evaluate(() =>
                document.getAnimations().forEach((a) => a.finish()),
              )
              await page.screenshot({
                path: 'reports/ui/datasette-projected.png',
              })
            }
            await click('Current')
          }
          const saved = page.waitForEvent('download')
          await click('Export ZIP')
          const zip = unzipSync(readFileSync(await (await saved).path()))
          assert.equal(Object.keys(zip).length, 6)
          assert.ok(zip['remediation-checklist.md'])
          await click('robots-ai-stanza.txt')
          assert.match(
            await page.locator('.files pre').innerText(),
            /agent|protected|robots/i,
          )
        }
      }
      if (width === 1280) {
        await click('Release')
        await page.waitForSelector(
          '.trialSummary dl,.trialSummary p:not([role])',
        )
        for (const status of [200, 503]) {
          await page.route(
            '**/api/outcomes/30',
            (r) =>
              r.fulfill({
                status,
                json: {
                  digest: state.digest,
                  agent: { goals: 0 },
                  workflows: [],
                },
              }),
            { times: 1 },
          )
          await page.reload()
          await page
            .getByText(
              status === 200 ? /No trial runs in the last 30 days/ : /Results unavailable/,
            )
            .waitFor()
          assert.equal(await page.locator('.verifiedLabel').count(), 0)
        }
      }
    }
    console.log(
      width,
      height,
      dpr,
      'checks',
      checks,
      'failures',
      failures.length,
    )
    await page.close()
  }
  for (const name of ['studio', 'flagship', 'assistant-readiness'])
    checkTheme(name)
  assert.equal(failures.length, 0)
  writeFileSync(
    'reports/layout-metrics.json',
    JSON.stringify(metrics, null, 2) + '\n',
  )
})
