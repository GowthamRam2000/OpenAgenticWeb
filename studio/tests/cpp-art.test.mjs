import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { SaxesParser } from 'saxes'
import { seals, sealPath } from '../src/generated/seals.js'
import { brand, onboardBlueprint } from '../src/generated/artwork.js'
import { checkIconSheet } from './icon-sheet.mjs'
import { icons } from '../src/generated/icons.js'

test('Production glyphs render both planes at 24 and 48 px within the shared grid', async () => {
  await checkIconSheet()
})

const read = (file) => readFileSync(file, 'utf8')
function validate(svg, limit = 6144) {
  assert.ok(Buffer.byteLength(svg) < limit)
  assert.doesNotMatch(svg, /#[a-f0-9]{3,8}\b|\b(?:white|black)\b/i)
  assert.match(svg, /currentColor|var\(--/)
  assert.match(svg, /^<svg\b/)
  new SaxesParser({ xmlns: true }).write(svg).close()
}

test('Native C++20 artwork is deterministic, compact and matches deployed geometry', (t) => {
  const dir = mkdtempSync(tmpdir() + '/oaw-art-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const bin = dir + '/oaw_art'
  execFileSync('clang++', [
    '-std=c++20',
    '-O2',
    '-Wall',
    '-Wextra',
    '-Werror',
    '../tools/oaw-art/oaw_art.cpp',
    '-o',
    bin,
  ])
  function run(args, input) {
    const invoke = () =>
      execFileSync(bin, args, { encoding: 'utf8', input, stdio: 'pipe' })
    const output = invoke()
    assert.equal(invoke(), output)
    return output
  }
  const loader = run(['--loader'])
  validate(loader)
  assert.equal(loader, read('src/generated/loader.svg'))
  assert.ok(read('challenge/site/index.html').includes(loader))
  const mark = run(['--mark']),
    cover = run(['--cover']),
    charter = run(['--charter'])
  for (const svg of [mark, cover, charter]) validate(svg, 4096)
  assert.equal(mark, read('public/mark.svg'))
  assert.equal(cover, read('../docs/assets/deck-cover-art.svg'))
  assert.ok(read('../docs/EXECUTIVE_DECK.html').includes(cover))
  assert.ok(read('challenge/site/index.html').includes(charter))
  assert.equal(run(['--art']), read('src/generated/artwork.js'))
  assert.equal(run(['--icons']), read('src/generated/icons.js'))
  const stageInput = globSync('releases/*/state.json')
    .sort()
    .flatMap((file) => {
      const state = JSON.parse(read(file))
      return state.capabilities.map((c) =>
        [state.title, c.effect, c.label].join('\t'),
      )
    })
    .join('\n')
  const stage = run(['--stage'], stageInput)
  assert.equal(stage, read('src/generated/stage.js'))
  assert.equal(
    (stage.match(/\{ app: /g) || []).length,
    stageInput.split('\n').length,
  )
  assert.deepEqual(
    Object.keys(icons),
    'Overview Federation Drift Security Protocols Release Outcomes Workflows Readiness Verification Changes Datasette Kanboard RetailCheck'.split(
      ' ',
    ),
  )
  for (const key of ['edges', 'facet']) {
    const paths = Object.values(icons).map((icon) => icon[key])
    assert.equal(new Set(paths).size, 14)
    for (const d of paths) assert.match(d, /^M[MaALHVZlhvzm0-9. -]+$/)
  }
  const pathSvg = (d) =>
    '<svg xmlns="http://www.w3.org/2000/svg" stroke="currentColor"><path d="' +
    d +
    '"/></svg>'
  for (const d of [brand, onboardBlueprint]) validate(pathSvg(d), 4096)
  const hashes = globSync('{releases,releases-baseline}/*/state.json').map(
    (file) => JSON.parse(read(file)).digest,
  )
  const drift = JSON.parse(read('reports/drift-repair.json'))
  hashes.push(drift.originalPatchSha256, drift.repairedPatchSha256)
  assert.deepEqual(Object.keys(seals).sort(), [...new Set(hashes)].sort())
  assert.equal(
    run(['--batch'], hashes.join('\n')),
    read('src/generated/seals.js'),
  )
  assert.equal(new Set(Object.values(seals)).size, Object.keys(seals).length)
  for (const hash of hashes) {
    const svg = run(['--seal', hash])
    validate(svg)
    assert.ok(svg.includes('d="' + sealPath(hash) + '"'))
    assert.equal(sealPath(hash.toUpperCase()), seals[hash])
  }
  const zero = '0'.repeat(64)
  const variants = Array.from({ length: 256 }, (_, i) =>
    (1n << BigInt(i)).toString(16).padStart(64, '0'),
  )
  const batch = run(['--batch'], [zero, ...variants].join('\n'))
  const paths = [...batch.matchAll(/': '([^']+)'/g)].map((m) => m[1])
  assert.equal(new Set(paths).size, 257)
  assert.equal(sealPath(zero), sealPath(zero))
  assert.notEqual(sealPath(zero), sealPath(variants[0]))
  validate(pathSvg(sealPath(zero)))
  for (const invalid of ['abc', zero + '0', 'g' + zero.slice(1)]) {
    assert.throws(() => run(['--seal', invalid]))
    assert.throws(() => sealPath(invalid))
  }
})
