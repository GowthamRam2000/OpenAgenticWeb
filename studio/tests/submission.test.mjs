import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  mkdtempSync,
  readFileSync,
  existsSync,
  rmSync,
  readdirSync,
} from 'node:fs'
import { resolve, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { get } from 'node:http'
import { chromium } from 'playwright-core'
import { load } from 'cheerio'
import { releases } from '../challenge/project.mjs'
import { validateManifestBundle } from '../../packages/wwaw-webmcp-bridge/index.mjs'

const deck = '../docs/EXECUTIVE_DECK.html'
const docs = [
  '../README.md',
  '../docs/DEVPOST_SUBMISSION.md',
  '../docs/COMPLIANCE_MATRIX.md',
  deck,
]
const read = (p) => readFileSync(p, 'utf8')
const json = (p) => JSON.parse(read(p))
test('Submission figures agree with sealed releases, baselines, Azure ledger and local logs', () => {
  const apps = releases()
  const db = new DatabaseSync('runs/budget.sqlite', { readOnly: true })
  const { spent, held } = db
    .prepare('select sum(spent)/1e8 spent,sum(held) held from totals')
    .get()
  const totals = db.prepare('select * from totals').all()
  const latest = db.prepare('select * from recent limit 1').get()
  db.close()
  assert.equal(latest.source, 'challenge')
  assert.equal(latest.deployment, 'oaw-sol')
  assert.equal(latest.state, 'settled')
  assert.ok(latest.costUsd > 0 && latest.costUsd <= 0.2)
  assert.equal(json('runs/admin-settings.json').liveInferenceEnabled, false)
  const repair = json('reports/drift-repair.json')
  assert.equal(repair.ledger.beforeUsd, 1.255587)
  const safety = json('reports/safety-eval.json')
  assert.equal(
    Math.round(safety.spentUsd * 1e8),
    Math.round(repair.ledger.afterUsd * 1e8) +
      Math.round(safety.summary.costUsd * 1e8),
  )
  assert.equal(
    Math.round(spent * 1e8),
    Math.round(safety.spentUsd * 1e8) + Math.round(latest.costUsd * 1e8),
  )
  const budget = json('reports/final-budget.json')
  assert.deepEqual(budget.recentEntries[0], { ...latest })
  assert.equal(budget.totalRequests, 97)
  assert.equal(
    budget.totalRequests,
    totals.reduce((sum, row) => sum + row.totalRequests, 0),
  )
  for (const { source, spent, held, ...usage } of totals)
    assert.deepEqual(budget.bySource[source], {
      ...usage,
      spentUsd: spent / 1e8,
      reservedUsd: held / 1e8,
    })
  assert.equal(budget.spentUsd, spent)
  assert.equal(budget.reservedUsd, held)
  assert.equal(held, 0)
  let raw = 0,
    structured = 0,
    cost = 0,
    manual = 0,
    agent = 0,
    enabled = 0,
    total = 0,
    base = 0,
    prior = 0,
    verified = 0,
    attempted = 0
  const federation = json('reports/federation-bench.json')
  const geo = json('reports/geo-uplift.json').summary.filter(
    (a) => a.scope === 'public',
  )
  assert.equal(new Set(Object.values(federation.peers)).size, 4)
  assert.equal(safety.checks.filter((c) => c.passed).length, 6)
  assert.equal(safety.summary.liveCalls, 3)
  assert.equal(geo.length, 2)
  const figures = [
    '$' + spent,
    '$' + spent.toFixed(2),
    repair.mttrSeconds.toFixed(2) + ' s',
    '$' + repair.costUsd.toFixed(2),
    safety.summary.passed + '/' + safety.summary.total,
    ...geo.map((a) => a.before + ' → ' + a.after),
    federation.parallel.ms + ' ms',
    federation.sequential.ms + ' ms',
    '4 independent',
    'MCP',
    'WebMCP',
    'A2A',
    'AG-UI',
    'WWAW',
    'OpenAPI 3.1',
    'GitHub Actions',
    'PASS P2 page.model',
    'PASS P4 page.asks',
    'PASS P5 page.partner',
  ]
  for (const dir of readdirSync('releases')) {
    const root = 'releases/' + dir + '/'
    const trial = json(root + 'trial-report.json')
    const app = apps.find((a) => a.title === trial.title)
    assert.equal(trial.activeDeployment, 'oaw-sol')
    const b = json(root + 'benchmarks.json')
    const bytes = b.capabilities.reduce((n, c) => n + c.rawHtmlBytes, 0)
    const payload = b.capabilities.reduce(
      (n, c) => n + c.webmcpResponseBytes + c.webmcpCatalogBytes,
      0,
    )
    if (app.title === 'Kanboard')
      figures.push((bytes / payload).toFixed(1) + '×')
    raw += bytes
    structured += payload
    manual += b.scenario.manualSteps
    agent += b.scenario.agentSteps
    cost += trial.tasks.reduce((n, t) => n + Math.round(t.costUsd * 1e8), 0)
    verified += app.verified
    attempted += app.attempted
    enabled += app.workflows.filter((w) => w.effect !== 'manual').length
    total += app.workflows.length
    let coverage = app.coverage
    if (app.baseline) {
      const c = json('releases-baseline/' + dir + '/state.json').capabilities
      const n = c.filter((w) => w.effect !== 'manual').length
      base += n
      prior += c.length
      coverage = n + '/' + c.length + ' → ' + coverage
    }
    figures.push(coverage)
  }
  figures.push(
    enabled + '/' + total,
    base + '/' + prior,
    verified + '/' + attempted,
    manual + ' → ' + agent,
    (100 * (1 - structured / raw)).toFixed(1) + '%',
    '$' + (cost / 1e8 / verified).toFixed(4),
  )
  const matrix = read('../docs/COMPLIANCE_MATRIX.md')
  const proof = read('reports/sprint5.md')
  for (const score of ['100/100', '7/7']) {
    assert.ok(proof.includes(score))
    figures.push(score)
  }
  for (const suffix of ['-scripted', '-live']) {
    const log = read('reports/final-conformance' + suffix + '.txt')
    assert.match(log, /Result: PASS/)
    for (const [peer, origin] of Object.entries(federation.peers))
      assert.ok(log.includes(peer + ' → ' + origin + '/' + peer))
    assert.match(log, /WARN +S2 /)
    assert.match(
      log,
      /^PASS +P4 page\.asks:.*\n +website_issue_pilot_charter .*nothing was sent\./m,
    )
    assert.match(log, /^PASS +P5 page\.partner:.*\n +.*sent it nothing\./m)
    if (suffix === '-live') {
      assert.match(
        log,
        /PASS +P2 .*\n +http:\/\/127\.0\.0\.1:4514 answered 200/,
      )
    } else assert.match(log, /INFO +P2 /)
    const rows = [...log.matchAll(/^(PASS|INFO|WARN) +([A-Z]\d+) ([\w.]+):/gm)]
    assert.equal(rows.length, 28)
    for (const match of rows) {
      const [, status, id, rule] = match
      const lineNo = log.slice(0, match.index).split('\n').length
      const row = matrix
        .split('\n')
        .find((line) => line.startsWith('| ' + id + ' | ' + rule + ' |'))
      assert.ok(
        row?.includes(
          `[${status}](../studio/reports/final-conformance${suffix}.txt#L${lineNo})`,
        ),
        id,
      )
    }
  }
  const slides = load(read(deck))
  assert.deepEqual(
    slides('section img')
      .toArray()
      .map((i) => slides(i).attr('src')),
    [
      'overview',
      'kanboard-outcomes',
      'drift',
      'security',
      'datasette-readiness',
      'protocols',
      'federation',
      'flagship-wwaw',
    ].map((n) => '../studio/reports/ui/' + n + '.png'),
  )
  assert.match(
    slides('section header').text(),
    /Platform.*Drift.*Security and interoperability.*Pilot decision/,
  )
  for (const file of docs) {
    const text = (
      file === deck
        ? load(read(file))('section')
            .text()
            .replace(/(\d) to (?=\d)/g, '$1 → ')
        : read(file)
    ).replace(/\s+/g, ' ')
    for (const figure of [
      ...figures,
      'Stage 1',
      'scripted PASS',
      'live PASS',
      'S2',
    ])
      assert.ok(text.includes(figure), file + ' missing ' + figure)
    for (const m of text.matchAll(
      /\$\d+\.\d+|\d+\.\d+[%×]|(?<!\/)\b\d+ → \d+\b(?!\/)/g,
    ))
      assert.ok(figures.includes(m[0]), file + ' unexpected ' + m[0])
  }
})
test('Saved spatial evidence covers all views at seven display sizes', () => {
  const metrics = json('reports/layout-metrics.json')
  const displays = [
    '1280x800@1',
    '1366x768@1',
    '1440x900@2',
    '1512x982@2',
    '1920x1080@1',
    '2560x1440@1',
    '3840x2160@1',
  ]
  const views = new Set(metrics.map((m) => m.name))
  assert.equal(views.size, 33)
  assert.ok(views.has('assistant-docked') && views.has('assistant-agui'))
  assert.equal(metrics.length, displays.length * views.size)
  for (const display of displays) {
    const rows = metrics.filter(
      (m) => m.width + 'x' + m.height + '@' + m.scale === display,
    )
    assert.deepEqual(new Set(rows.map((m) => m.name)), views)
    for (const m of rows) {
      const flagship = ['flagship-wwaw', 'charter', 'guards'].includes(m.name)
      assert.equal(m.railLeftPx, flagship ? null : 0)
      assert.equal(m.horizontalFillRatio, m.mainContentWidth / m.mainPaneWidth)
      assert.ok(
        m.horizontalFillRatio >=
          (m.width === 3840 ? 0.8 : m.width >= 2560 ? 0.7 : 0.72),
      )
      assert.ok(Math.abs(m.leftGap - m.rightGap) <= 4)
      assert.ok(
        m.sectionCount > 0 &&
          m.maxInterSectionGapPx <= (m.width >= 2560 ? 64 : 48),
      )
      assert.equal(m.wrappedMetricCount, 0)
      assert.equal(m.overflow, false)
      assert.equal(m.cutoff, false)
      assert.equal(m.axeViolations, 0)
      assert.equal(m.darkAxeViolations, 0)
      assert.deepEqual(m.tableErrors, [])
      if (m.columns) assert.ok(m.minClearance >= 18 && m.darkMinClearance >= 18)
    }
  }
  assert.deepEqual(
    readFileSync('reports/ui/overview.png'),
    readFileSync('reports/ui/portfolio.png'),
  )
})
test('All submission links, images and local font resolve', () => {
  for (const file of [
    ...docs,
    '../docs/ATTRIBUTION_AND_RIGHTS.md',
    '../deploy/README.md',
  ]) {
    for (const [, url] of read(file).matchAll(
      /(?:\]\(|(?:src|href)="|url\(')([^"')\s]+)/g,
    )) {
      if (/^(https?:|#)/.test(url)) continue
      assert.ok(
        existsSync(
          resolve(dirname(file), decodeURIComponent(url.split('#')[0])),
        ),
        file + ' → ' + url,
      )
    }
  }
})
const env = {
  ...process.env,
  PUBLIC_ORIGIN: 'https://hub.example.com',
  PEER_ORIGIN: 'https://verifier.example.com',
  HOST: '0.0.0.0',
  PORT: '0',
}
function request(port, host, path) {
  return new Promise((ok, fail) =>
    get(
      { hostname: '127.0.0.1', port, path, headers: { Host: host } },
      (res) => {
        res.resume()
        ok(res.statusCode)
      },
    ).on('error', fail),
  )
}
test('Public deployment emits two HTTPS bundles and serves them on injected ports', async (t) => {
  const dirs = execFileSync('npm', ['run', '--silent', 'build:public'], {
    env,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
  assert.equal(dirs.length, 2)
  const privateDir = mkdtempSync('runs/submission-')
  t.after(() => rmSync(privateDir, { recursive: true, force: true }))
  for (const [i, dir] of dirs.entries()) {
    assert.match(dir, /^runs\/(pilot|peer)-\w+$/)
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const origin = i ? env.PEER_ORIGIN : env.PUBLIC_ORIGIN
    const file = (name) => read(dir + '/' + name)
    for (const name of readdirSync(dir, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!name.isFile()) continue
      // The reference runtime has its own loopback guards and localhost defaults.
      // Verify byte identity and reject any 127.0.0.1 URL even in bundled JS.
      if (name.parentPath.includes('/runtime')) {
        const path = name.parentPath + '/' + name.name
        assert.ok(
          readFileSync(path).equals(
            readFileSync(
              path.replace(
                dir,
                '../benchmark/upstream/skills/agentify-website',
              ),
            ),
          ),
        )
        assert.doesNotMatch(read(path), /https?:\/\/127\.0\.0\.1/)
        continue
      }
      assert.doesNotMatch(
        read(name.parentPath + '/' + name.name),
        /127\.0\.0\.1|localhost|SITE_ORIGIN/,
        name.name,
      )
    }
    const manifest = JSON.parse(file('agent-manifest.json')),
      links = JSON.parse(file('links.json'))
    validateManifestBundle({
      manifest,
      links,
      network: JSON.parse(file(manifest.networks[0].hocon)),
    })
    assert.equal(manifest.llm_router.base_url, origin + '/inference/v1')
    if (i) assert.deepEqual(manifest.actions.callerOrigins, [env.PUBLIC_ORIGIN])
    else
      assert.equal(
        links.networks.openagenticweb_hub.governance_verifier,
        env.PEER_ORIGIN + '/governance_verifier',
      )
    assert.equal(
      load(file('index.html'))('link[rel=canonical]').attr('href'),
      origin + '/',
    )
    assert.equal(
      load(file('sitemap.xml'), { xml: true })('loc').text(),
      origin + '/',
    )
    assert.ok(file('robots.txt').includes(origin + '/sitemap.xml'))
    assert.ok(file('llms.txt').includes(origin + '/agent-manifest.json'))
    assert.equal(
      JSON.parse(file('.well-known/nsdeploy.json')).manifest,
      origin + '/agent-manifest.json',
    )
    assert.ok(
      JSON.parse(file('.well-known/agent-card.json')).url.startsWith(
        origin + '/',
      ),
    )
    const child = spawn(
      process.execPath,
      ['challenge/' + (i ? 'peer-' : '') + 'server.mjs', dir],
      {
        env: {
          ...env,
          OAW_ADMIN_SETTINGS: resolve(privateDir, 'settings.json'),
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      },
    )
    try {
      const [line] = await Promise.race([
        once(child.stdout, 'data'),
        once(child, 'exit').then(() => {
          throw Error('startup failed')
        }),
      ])
      const port = Number(String(line).trim().split(' ').at(-1))
      assert.ok(port > 0)
      for (const path of [
        '/',
        '/agent-manifest.json',
        '/sitemap.xml',
        '/.well-known/nsdeploy.json',
        '/admin',
      ])
        assert.equal(
          await request(port, new URL(origin).host, path),
          path === '/admin' ? 404 : 200,
          path,
        )
    } finally {
      if (child.kill()) await once(child, 'exit')
    }
  }
})
test('Public builds reject insecure, incomplete or identical origins', () => {
  for (const peer of [
    '',
    env.PUBLIC_ORIGIN,
    'http://example.com',
    'https://127.0.0.1',
    'https://example.com/path',
  ]) {
    assert.throws(() =>
      execFileSync(process.execPath, ['challenge/public.mjs'], {
        env: { ...env, PEER_ORIGIN: peer },
        stdio: 'pipe',
      }),
    )
  }
})
test('All ten slides fit 1440×900, keyboard controls work and print produces ten pages', async () => {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    })
    await page.goto(pathToFileURL(resolve(deck)).href)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((i) => i.decode()))
    })
    assert.equal(await page.locator('section').count(), 10)
    const manifestPath = 'reports/ui/deck-captures.json'
    const digest = (path) =>
      createHash('sha256').update(readFileSync(path)).digest('hex')
    const manifest = { html: digest(deck), slides: [] }
    const captures = {
      1: ['OpenAgenticWeb', null],
      4: ['One renamed element broke the bill summary', 'drift'],
      5: ['What if a record tells the agent to write a draft?', 'security'],
      8: ['Four peers checked the same release', 'federation'],
    }
    await page.locator('#next').press('Space')
    assert.equal(await page.locator('output').textContent(), '02 / 10')
    await page.locator('#prev').press('Space')
    assert.equal(await page.locator('output').textContent(), '01 / 10')
    await page.evaluate(() => document.activeElement.blur())
    for (let i = 1; i <= 10; i++) {
      if (i > 1) await page.keyboard.press(i === 2 ? 'Space' : 'ArrowRight')
      assert.equal(
        await page.locator('output').textContent(),
        String(i).padStart(2, '0') + ' / 10',
      )
      const errors = await page.evaluate(() => {
        const nav = document.querySelector('nav').getBoundingClientRect()
        const els = [
          ...document.querySelectorAll(
            'section.current,section.current *,nav,nav *',
          ),
        ]
        return els
          .filter((e) => {
            const r = e.getBoundingClientRect()
            return (
              r.left < 0 ||
              r.top < 0 ||
              r.right > innerWidth + 0.1 ||
              r.bottom > (e.closest('nav') ? innerHeight : nav.top) + 0.1 ||
              (e.clientWidth && e.scrollWidth > e.clientWidth + 1) ||
              (e.clientHeight && e.scrollHeight > e.clientHeight + 1)
            )
          })
          .map((e) => e.outerHTML.slice(0, 90))
      })
      assert.deepEqual(errors, [], 'slide ' + i + ' ' + errors.join(','))
      if (captures[i]) {
        const slide = page.locator('section.current')
        const [title, src] = captures[i]
        assert.ok(
          (await slide.locator('header span').textContent()).endsWith('0' + i),
        )
        assert.equal(await slide.locator('h1,h2').textContent(), title)
        assert.deepEqual(
          await slide
            .locator('img')
            .evaluateAll((images) =>
              images.map((img) => img.getAttribute('src')),
            ),
          src ? ['../studio/reports/ui/' + src + '.png'] : [],
        )
        const path = 'reports/ui/deck-slide-0' + i + '.png'
        if (process.env.CAPTURE_DECK) await page.screenshot({ path })
        manifest.slides.push({
          number: i,
          title,
          image: src,
          source: src && digest('reports/ui/' + src + '.png'),
          capture: digest(path),
        })
      }
    }
    for (const [key, n] of [
      ['Home', '01'],
      ['End', '10'],
      ['ArrowLeft', '09'],
    ]) {
      await page.keyboard.press(key)
      assert.equal(await page.locator('output').textContent(), n + ' / 10')
    }
    if (process.env.CAPTURE_DECK)
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
    assert.deepEqual(
      json(manifestPath),
      manifest,
      'Refresh stale deck captures with CAPTURE_DECK=1',
    )
    const pdf = await page.pdf({ preferCSSPageSize: true })
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 10)
  } finally {
    await browser.close()
  }
})
