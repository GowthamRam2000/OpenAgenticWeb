import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

process.chdir(fileURLToPath(new URL('../../', import.meta.url)))
const read = (file) => readFileSync(file, 'utf8')
const generate = (mode, input) =>
  execFileSync('tools/oaw-art/oaw_art', ['--' + mode], {
    input,
    encoding: 'utf8',
  })
const hashes = globSync('studio/{releases,releases-baseline}/*/state.json').map(
  (file) => JSON.parse(read(file)).digest,
)
const drift = JSON.parse(read('studio/reports/drift-repair.json'))
hashes.push(drift.originalPatchSha256, drift.repairedPatchSha256)
if (hashes.some((hash) => !/^[0-9a-f]{64}$/i.test(hash)))
  throw Error('Missing or malformed release digest')
writeFileSync(
  'studio/src/generated/seals.js',
  generate('batch', hashes.join('\n')),
)
writeFileSync('studio/src/generated/artwork.js', generate('art'))
// One seat per discovered workflow, in catalog order, for the stage map.
const stageInput = globSync('studio/releases/*/state.json')
  .sort()
  .flatMap((file) => {
    const state = JSON.parse(read(file))
    return state.capabilities.map((c) =>
      [state.title, c.effect, c.label].join('\t'),
    )
  })
  .join('\n')
writeFileSync('studio/src/generated/stage.js', generate('stage', stageInput))
// The flagship is static HTML, so it gets the same seating chart as inline SVG.
const { stage } = await import(
  pathToFileURL(process.cwd() + '/studio/src/generated/stage.js') + '?v=' + Date.now()
)
const esc = (text) =>
  text.replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';')
const [cx, cy] = stage.centre
const stageSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
  stage.viewBox +
  '" role="img" aria-label="' +
  esc(
    ['read', 'draft', 'manual']
      .map(
        (k) =>
          stage.seats.filter((s) => s.effect === k).length +
          ' ' +
          { read: 'agent reads', draft: 'agent drafts', manual: 'people only' }[k],
      )
      .join(', '),
  ) +
  '">' +
  stage.apps
    .map(
      (a) =>
        '<path class="wedge" d="' + a.d + '"/><text class="appName" x="' +
        a.label[0] + '" y="' + a.label[1] + '" text-anchor="' +
        (a.label[0] < cx - 40 ? 'start' : a.label[0] > cx + 40 ? 'end' : 'middle') +
        '">' + esc(a.title) + '</text>',
    )
    .join('') +
  stage.rings.map((r) => '<g class="ring"><path d="' + r.d + '"/></g>').join('') +
  '<path class="apron" d="M' + (cx - 78) + ' ' + cy + 'A78 78 0 0 1 ' + (cx + 78) + ' ' + cy + 'Z"/>' +
  '<text class="apronLabel" x="' + cx + '" y="' + (cy - 30) + '" text-anchor="middle">Your applications</text>' +
  '<text class="apronSub" x="' + cx + '" y="' + (cy - 12) + '" text-anchor="middle">closer = agent does more</text>' +
  stage.seats
    .map(
      (s, i) =>
        '<circle class="seat ' + s.effect + '" style="--i:' + i + '" cx="' + s.x + '" cy="' + s.y +
        '" r="7.5"><title>' + esc(s.app + ' · ' + s.label) + '</title></circle>',
    )
    .join('') +
  '</svg>'
inline('studio/challenge/site/index.html', 'stageMap', stageSvg)
for (const kind of ['platform', 'tilt', 'resolution'])
  inline(
    'studio/challenge/site/index.html',
    'beat-' + kind,
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="' +
      stage.beats[kind] +
      '"/></svg>',
  )
writeFileSync('studio/src/generated/icons.js', generate('icons'))
writeFileSync('studio/public/mark.svg', generate('mark'))
const loader = generate('loader')
writeFileSync('studio/src/generated/loader.svg', loader)
inline('studio/challenge/site/index.html', 'loader', loader)
const cover = generate('cover')
writeFileSync('docs/assets/deck-cover-art.svg', cover)
function inline(file, name, svg) {
  const start = '<!-- ' + name + ' -->',
    end = '<!-- /' + name + ' -->'
  const html = read(file)
  if (!html.includes(start) || !html.includes(end))
    throw Error('Missing ' + name)
  writeFileSync(
    file,
    html.slice(0, html.indexOf(start) + start.length) +
      svg +
      html.slice(html.indexOf(end)),
  )
}
inline('docs/EXECUTIVE_DECK.html', 'coverArt', cover)
inline(
  'studio/challenge/site/index.html',
  'emptyCharterSeal',
  generate('charter'),
)

// Keep the audited image references in the source deck. Package an offline copy
// without committing a second set of Retina screenshots or a binary font.
const data = (file, type) =>
  'data:' + type + ';base64,' + readFileSync(file).toString('base64')
const standalone = read('docs/EXECUTIVE_DECK.html')
  .replaceAll(/\.\.\/(studio\/reports\/ui\/[a-z-]+\.png)/g, (_, file) =>
    data(file, 'image/png'),
  )
  .replace(
    "@import url('../studio/public/fonts.css');",
    read('studio/public/fonts.css').replace(/\.\/([\w-]+\.woff2)/g, (_, name) =>
      data('studio/public/' + name, 'font/woff2'),
    ),
  )
  .replace(
    '</head>',
    '<!-- ' +
      globSync('studio/public/*-LICENSE.txt').map(read).join('\n') +
      ' --></head>',
  )
mkdirSync('studio/runs', { recursive: true })
writeFileSync('studio/runs/EXECUTIVE_DECK.html', standalone)
