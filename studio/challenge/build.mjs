import { portfolio } from '../server/governance.mjs'
import { card } from '../server/a2a.mjs'
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { build, origin } from './network.mjs'
import { releases } from './project.mjs'
import { users, crawlers, scoreSite } from '../server/readiness-engine.mjs'
const report = (name) => JSON.parse(readFileSync('reports/' + name + '.json'))
const uplift = report('geo-uplift').summary
const data = releases(),
  out = build()
cpSync('challenge/site', out, { recursive: true })
cpSync('../packages/wwaw-webmcp-bridge/index.mjs', out + '/bridge.mjs')
cpSync('src/palette.css', out + '/palette.css')
cpSync('src/stage.css', out + '/stage.css')
cpSync('public', out, { recursive: true })
cpSync('src/loading.css', out + '/loading.css')
const save = (path, data) =>
  writeFileSync(out + '/' + path, JSON.stringify(data, null, 2) + '\n')
save('.well-known/agent-card.json', card(origin))
const put = (name, text) => writeFileSync(out + '/' + name, text)
put(
  'index.html',
  readFileSync(out + '/index.html', 'utf8')
    .replaceAll('SITE_ORIGIN', origin)
    .replaceAll('RUN_MS', report('federation-bench').parallel.ms)
    .replaceAll('RUN_COUNT', report('federation-bench').parallel.chainLength)
    .replace('DRIFT_TIME', report('drift-repair').mttrSeconds.toFixed(2))
    .replace('PAYLOAD_CUT', portfolio().totals.payloadReductionPct.toFixed(1)),
)
put(
  'robots.txt',
  [...users, ...crawlers, '*']
    .map(
      (n) =>
        'User-agent: ' +
        n +
        '\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /inference/\n',
    )
    .join('\n') +
    '\nSitemap: ' +
    origin +
    '/sitemap.xml\n',
)
put(
  'llms-full.txt',
  readFileSync(out + '/llms.txt', 'utf8') +
    '\nSynthetic trial evidence\n' +
    JSON.stringify(data, null, 2),
)
// Score only published build artifacts. The HTTP interop test independently checks delivery.
const site = await scoreSite(
  origin + '/',
  async (path) => {
    const url = new URL(path, origin)
    if (url.origin !== origin) throw Error('Unexpected origin')
    const file = out + (url.pathname === '/' ? '/index.html' : url.pathname)
    return {
      url,
      status: 200,
      text: readFileSync(file, 'utf8'),
      headers: {
        'access-control-allow-origin': '*',
        'last-modified': new Date().toUTCString(),
      },
    }
  },
  AbortSignal.timeout(10000),
)
save(
  'evidence.json',
  data.map((app) => ({
    ...app,
    siteReadiness: site.score,
    uplift: uplift.find((u) => u.digest === app.digest)?.after,
  })),
)
console.log(out)
