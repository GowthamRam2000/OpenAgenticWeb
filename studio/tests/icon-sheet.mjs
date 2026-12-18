import { readFileSync } from 'node:fs'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { chromium } from 'playwright-core'
import { icons } from '../src/generated/icons.js'
import assert from 'node:assert/strict'

export async function checkIconSheet(capture = false) {
  const vite = await createServer({
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
  })
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const { Glyph } = await vite.ssrLoadModule('/src/Icons.jsx')
    const page = await browser.newPage({
      viewport: { width: 1320, height: 630 },
      deviceScaleFactor: 2,
    })
    await page.setContent(`<style>
    ${readFileSync('public/fonts.css', 'utf8').replace(/url\('\.\/([^']+)'\)/g, (_, file) => 'url(data:font/woff2;base64,' + readFileSync('public/' + file).toString('base64') + ')')}
    body{background:var(--canvas);color:var(--ink);font:16px 'IBM Plex Sans';margin:48px}
    header{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:32px}
    h1{font-size:31px;letter-spacing:-1px;margin:0}
    main{display:grid;grid-template-columns:repeat(7,1fr);border:1px solid var(--line);gap:1px;background:var(--line);border-radius:16px;overflow:hidden}
    section{background:var(--surface);display:grid;grid-template-columns:1fr 1fr;place-items:center;padding:48px 20px 36px;gap:14px 0}
    strong{grid-column:span 2;margin-top:16px;font-weight:580}
    svg{color:var(--action)}
    small{font-family:'IBM Plex Mono';color:var(--secondary-foreground);font-variant-numeric:tabular-nums}
  </style><header><h1>OpenAgenticWeb</h1>Architectural icons · C++20</header>
  <main>${Object.keys(icons)
    .map(
      (name) =>
        '<section>' +
        [24, 48]
          .map((size) =>
            renderToStaticMarkup(createElement(Glyph, { name, size })),
          )
          .join('') +
        '<small>24 px</small><small>48 px</small><strong>' +
        name +
        '</strong></section>',
    )
    .join('')}</main>`)
    await page.addStyleTag({ path: 'src/palette.css' })
    assert.equal(
      await page
        .locator(
          'svg[stroke="currentColor"][stroke-width="1.65"] path[fill="currentColor"][fill-opacity="0.16"]',
        )
        .count(),
      28,
    )
    assert.ok(
      await page.locator('path').evaluateAll((paths) =>
        paths.every((p) => {
          const b = p.getBBox()
          return (
            b.width > 0 &&
            b.height > 0 &&
            b.x >= 0 &&
            b.y >= 0 &&
            b.x + b.width <= 24 &&
            b.y + b.height <= 24
          )
        }),
      ),
    )
    if (!capture) return
    for (const theme of ['light', 'dark']) {
      await page.evaluate(
        (t) => (document.documentElement.dataset.theme = t),
        theme,
      )
      await page.screenshot({ path: 'reports/ui/icon-sheet-' + theme + '.png' })
    }
  } finally {
    await browser.close()
    await vite.close()
  }
}
if (import.meta.main) await checkIconSheet(true)
