import { businessCopy } from './business-copy.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { load } from 'cheerio'
import { parsers } from 'prettier/plugins/babel'

const files = [],
  labels = [],
  placeholders = [],
  inputs = []
for (const root of ['src', 'challenge/site']) {
  for (const name of readdirSync(root, { recursive: true }).filter((n) =>
    /\.(jsx?|html)$/.test(n),
  )) {
    const file = root + '/' + name
    const source = readFileSync(file, 'utf8')
    files.push([file, source])
    if (name.endsWith('.html')) {
      const $ = load(source)
      $('script,style').remove()
      labels.push([file, $('body').text()])
      $('[placeholder]').each((_, node) =>
        placeholders.push([file, $(node).attr('placeholder')]),
      )
      $('input,select,textarea').each((_, node) =>
        inputs.push([file, $.html(node)]),
      )
      $('[title],[aria-label],[alt]').each((_, node) =>
        labels.push([file, Object.values(node.attribs).join(' ')]),
      )
      continue
    }
    function visit(node) {
      if (!node || typeof node !== 'object') return
      if (['StringLiteral', 'JSXText'].includes(node.type))
        labels.push([file, node.value])
      if (node.type === 'TemplateElement')
        labels.push([file, node.value.cooked])
      if (node.type === 'JSXAttribute' && node.name.name === 'placeholder')
        placeholders.push([file, source.slice(node.start, node.end)])
      if (
        node.type === 'JSXOpeningElement' &&
        ['input', 'select', 'textarea'].includes(node.name.name)
      )
        inputs.push([file, source.slice(node.start, node.end)])
      for (const value of Object.values(node)) visit(value)
    }
    visit((await parsers.babel.parse(source)).program)
  }
}
function forbid(entries, pattern) {
  assert(entries.length)
  for (const [file, value] of entries)
    assert.doesNotMatch(value, pattern, file + ' · ' + value.slice(0, 100))
}
test('No decorative assistant or outbound icons', () =>
  forbid(
    files,
    /\b(?:Sparkles?|Wand\d*|Bot|Brain|ExternalLink|ArrowUpRight)\b/i,
  ))
test('No exclamation marks in interface copy', () => forbid(labels, /!/))
test('Placeholders use examples', () =>
  forbid(
    placeholders,
    /\?(?!\.)|\b(?:which|what|how|enter|type here|ask a|describe)\b/i,
  ))
test('No credential or provider controls outside administration', () =>
  forbid(
    inputs,
    /api[ _-]?key|provider|azure|deployment|password|secret|token/i,
  ))
test('Flagship retains both WWAW controls', () => {
  const $ = load(readFileSync('challenge/site/index.html', 'utf8'))
  assert.equal($('textarea[data-agent-check="input"]').length, 1)
  assert.equal($('button[data-agent-check="send"]').length, 1)
})
test('Platform navigation and commands use compact labels', () => {
  const source =
    readFileSync('src/CommandPalette.jsx', 'utf8') +
    readFileSync('src/labels.js', 'utf8')
  for (const name of [
    'Summary',
    'Second opinions',
    'Page changes',
    'Safety tests',
    'AI connections',
    'Page-change test',
    'Setup kit',
    'App questions',
    'New app',
  ])
    assert.ok(source.includes("'" + name + "'"))
  forbid(labels, /^\s*(?:Manage|Configure|Explore|View)\s+[A-Za-z]/)
  forbid(labels, /\p{Extended_Pictographic}/u)
})
test('Flagship topology and charter controls are visible by default', () => {
  const $ = load(readFileSync('challenge/site/index.html', 'utf8'))
  for (const id of [
    'graph',
    'issue',
    'download',
    'reject',
    'receipts',
    'filter',
    'all',
  ]) {
    assert.equal($('#' + id).length, 1)
    assert.equal($('#' + id).closest('details,[hidden]').length, 0)
  }
  assert.equal($('#metrics strong').length, 5)
})

test('Control borders and unearned dial ticks clear 3:1 in each theme', async () => {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const page = await browser.newPage()
    await page.addStyleTag({ path: 'src/palette.css' })
    for (const theme of ['light', 'dark']) {
      const ratios = await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme
        const tokens = getComputedStyle(document.documentElement)
        const ctx = document.createElement('canvas').getContext('2d')
        function luminance(token) {
          const color = tokens.getPropertyValue('--' + token).trim()
          if (!CSS.supports('color', color)) throw Error(token)
          ctx.fillStyle = color
          ctx.fillRect(0, 0, 1, 1)
          const [r, g, b] = Array.from(
            ctx.getImageData(0, 0, 1, 1).data,
            (byte) => {
              const c = byte / 255
              return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
            },
          )
          return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const contrast = (ink, ground) => {
          const a = luminance(ink),
            b = luminance(ground)
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        }
        return {
          border: contrast('control-line', 'surface'),
          input: contrast('line-control', 'surface-input'),
          control: contrast('line-control', 'surface-control'),
          dial: contrast('dial-track', 'surface'),
        }
      }, theme)
      console.log(theme, ratios)
      for (const ratio of Object.values(ratios)) assert.ok(ratio >= 3)
    }
  } finally {
    await browser.close()
  }
})

test('Default business views keep technical identifiers behind disclosures', async () => {
  const $ = load(readFileSync('challenge/site/index.html', 'utf8'))
  $(
    'details:not([open]) > :not(summary),dialog:not([open]),script,style,[hidden]',
  ).remove()
  businessCopy($('body').text(), 'Flagship')
  for (const file of [
    'Portfolio.jsx',
    'Release.jsx',
    'main.jsx',
    '../challenge/site/lab.js',
  ]) {
    const source = readFileSync('src/' + file, 'utf8')
    function visit(n) {
      if (!n || typeof n !== 'object') return
      if (
        n.type === 'JSXElement' &&
        n.openingElement.name.name === 'details' &&
        !n.openingElement.attributes.some((a) => a.name?.name === 'open')
      ) {
        n.children
          .filter((c) => c.openingElement?.name.name === 'summary')
          .forEach(visit)
        return
      }
      if (
        file.endsWith('lab.js') &&
        n.type === 'FunctionDeclaration' &&
        n.id?.name === 'verify'
      )
        return
      if (n.type === 'CallExpression' && n.callee.property?.name === 'digest')
        return
      if (['StringLiteral', 'JSXText'].includes(n.type))
        businessCopy(n.value, file)
      if (n.type === 'TemplateElement') businessCopy(n.value.cooked, file)
      for (const v of Object.values(n)) visit(v)
    }
    visit((await parsers.babel.parse(source)).program)
  }
})

test('projected readiness labels stay explicitly qualified without repeating Projected', () => {
  const portfolio = readFileSync('src/Portfolio.jsx', 'utf8')
  const flagship = readFileSync('challenge/site/page.js', 'utf8')
  const discoverability = readFileSync('src/Discoverability.jsx', 'utf8')
  assert.match(portfolio, /current · ' \+ row\.after \+ ' projected/)
  assert.match(flagship, /current · ' \+ a\.uplift \+ ' projected/)
  const statusBlock = discoverability.match(/<div role="status">[\s\S]*?<\/div>/)?.[0] ?? ''
  assert.ok(statusBlock, 'Projected readiness status block must exist')
  const projectedHits = statusBlock.match(/\bProjected\b/g) ?? []
  assert.equal(
    projectedHits.length,
    1,
    `Expected Projected once in projected readiness block, found ${projectedHits.length}`,
  )
})
