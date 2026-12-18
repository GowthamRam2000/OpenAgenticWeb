import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { readdirSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { auditPublicUrl, users, crawlers } from '../server/readiness-engine.mjs'
import { getReadiness, scanReadiness } from '../server/readiness-api.mjs'
import { remediationPack } from '../server/remediation.mjs'
import { hash, read, json } from '../server/project.mjs'
import { portfolio } from '../server/governance.mjs'
import { scoreBand, failingChecks } from '../src/readiness.js'

async function serve(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return 'http://127.0.0.1:' + server.address().port
}
async function fixture(t, routes) {
  const url = await serve(t, (req, res) => {
    assert.equal(req.method, 'GET')
    assert(!req.headers.cookie && !req.headers.authorization)
    res.setHeader('Set-Cookie', 'session=never-forward')
    const route = routes[req.url]
    if (typeof route === 'function') return route(req, res)
    if (!route) res.statusCode = 404
    res.end(route)
  })
  return auditPublicUrl(url, { allowLoopback: true })
}
const complete = {
  '/': `<html lang="en"><head><link rel="canonical" href="/"><meta name="description" content="Guide"><meta property="og:title" content="Guide"><meta property="og:description" content="Guide"><script type="application/ld+json">{"@context":"https://schema.org","@type":"WebSite","dateModified":"2026-01-01"}</script></head>
 <body><header><nav><a href="/">Home</a></nav></header><main><h1>Guide</h1><section>Browse the complete guide to reading and searching the public catalog.</section><label for="q">Search</label><input id="q"><button aria-label="go"></button><img alt=""></main></body></html>`,
  '/robots.txt':
    [...users, ...crawlers].map((a) => 'User-agent: ' + a).join('\n') +
    '\nAllow: /',
  '/sitemap.xml':
    '<?xml version="1.0"?><urlset><url><loc>https://example.org/</loc></url></urlset>',
  '/llms.txt': '# Guide\n\n## Guides\n- [Home](/)',
  '/llms-full.txt': '# Guide',
  '/agent-manifest.json': (_, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.end(
      JSON.stringify({
        networks: [
          { name: 'test', front_man: 'guide', hocon: './network.json' },
        ],
      }),
    )
  },
  '/links.json': '{"networks":{"test":{}}}',
  '/network.json': '{"agents":[{"name":"guide"}]}',
  '/site-actions.js': 'export const actions = []',
  '/.well-known/agent-card.json': '{"name":"Guide"}',
}
test('complete anonymous fixture earns both sections', async (t) => {
  const r = await fixture(t, complete)
  assert.equal(r.score, 100, JSON.stringify(failingChecks(r)))
  assert.equal(r.band, 'Agent-ready')
  assert.equal(r.checks.length, 19)
  assert.deepEqual(
    Object.values(r.sections).map((s) => s.earned),
    [60, 40],
  )
  assert.equal(r.llmsFull, true)
  assert.deepEqual([39, 40, 60, 80].map(scoreBand), [
    'Not ready',
    'Partly ready',
    'Mostly ready',
    'Agent-ready',
  ])
})
test('bare HTML fails exactly the absent checks', async (t) => {
  const r = await fixture(t, { '/': '<html><body>Hello</body></html>' })
  assert.equal(r.score, 21)
  assert.equal(r.band, 'Not ready')
  assert.deepEqual(
    failingChecks(r).map((c) => c.id),
    'user_agents_allowed search_crawlers_allowed raw_html_content semantic_html h1_heading json_ld meta_og sitemap_xml llms_txt freshness wwaw_manifest wwaw_network_links webmcp_or_actions discovery_cards canonical_and_markdown'.split(
      ' ',
    ),
  )
})
test('protected sign-in skips crawler advice and never forwards cookies or records', async (t) => {
  const r = await fixture(t, {
    '/': (_, res) => {
      res.writeHead(302, { location: '/login' })
      res.end()
    },
    '/login':
      '<meta name="robots" content="noindex"><label>Password<input type="password"></label>',
  })
  assert.equal(r.scope, 'protected')
  assert.deepEqual(r.protection, {
    authBoundary: true,
    noindex: true,
    recordIndicators: false,
    guarded: true,
  })
  assert.equal(r.possible, 59)
  assert.equal(
    r.checks.filter(
      (c) => c.status === 'not_applicable_protected' && c.advice === null,
    ).length,
    9,
  )
  const pack = remediationPack(r)
  assert.match(pack['llms.txt'], /Authenticated/)
  assert.match(pack['robots-ai-stanza.txt'], /Disallow: \//)
  assert.doesNotMatch(
    JSON.stringify(pack),
    /Allow:|\/login|sitemap_xml|user_agents_allowed/,
  )
})
test('anonymous redirect body is checked for seeded private records', async (t) => {
  const url = await serve(t, (req, res) => {
    if (req.url === '/') {
      res.writeHead(302, { location: '/login' })
      return res.end('record-canary')
    }
    res.end('Sign in')
  })
  const r = await auditPublicUrl(url, {
    allowLoopback: true,
    markers: ['record-canary'],
  })
  assert.equal(r.scope, 'protected')
  assert.equal(r.protection.recordIndicators, true)
  assert.equal(r.protection.guarded, false)
  assert(!JSON.stringify(r).includes('record-canary'))
})
test('noindex alone cannot pass authorization and anonymous records are flagged', async (t) => {
  const r = await fixture(t, {
    '/': '<meta name="robots" content="noindex"><table><tr><td>Private123</td></tr></table>',
  })
  assert.equal(r.scope, 'protected')
  assert.equal(r.protection.guarded, false)
  assert.equal(r.protection.recordIndicators, true)
  assert(!JSON.stringify(r).includes('Private123'))
})
test('crawler groups, invalid syntax and unlabeled controls lose points', async (t) => {
  const r = await fixture(t, {
    ...complete,
    '/': complete['/'] + '<input><img><button></button>',
    '/robots.txt':
      'User-agent: *\nAllow: /\nUser-agent: Claude-User\nDisallow: /',
    '/sitemap.xml': '<urlset>',
    '/llms.txt': '# Heading',
  })
  assert.deepEqual(
    failingChecks(r).map((c) => c.id),
    [
      'user_agents_allowed',
      'accessible_icons',
      'labelled_forms',
      'image_alt_text',
      'sitemap_xml',
      'llms_txt',
    ],
  )
})
test('reject non-public destinations, credentials and local protocols', async () => {
  for (const url of [
    'http://127.0.0.1',
    'http://169.254.169.254',
    'http://[::1]',
    'file:///etc/passwd',
    'https://127.1',
    'https://localhost',
    'https://[::ffff:127.0.0.1]',
    'https://[fc00::1]',
    'https://[fe80::1]',
    'https://[ff02::1]',
    'https://10.1.2.3',
    'https://169.254.169.254',
    'https://user:secret@example.com',
  ])
    await assert.rejects(auditPublicUrl(url))
  await scanReadiness('https://127.0.0.1', (status) =>
    assert.equal(status, 400),
  )
})
test('block redirects off origin and cap body bytes', async (t) => {
  await assert.rejects(
    fixture(t, {
      '/': (_, res) => {
        res.writeHead(302, { location: 'http://169.254.169.254/' })
        res.end()
      },
    }),
    /Unsafe/,
  )
  await assert.rejects(fixture(t, { '/': 'x'.repeat(2097153) }), /2 MiB/)
})
test('portfolio contains the three digest-bound reports', () => {
  const apps = portfolio().apps
  assert.equal(apps.length, 3)
  for (const name of readdirSync('releases')) {
    const dir = 'releases/' + name
    const report = json(dir + '/readiness.json')
    assert.equal(report.digest, hash(read(dir + '/conversion.patch')))
    assert.equal(
      apps.find((a) => a.digest === report.digest).readiness.score,
      report.score,
    )
    const state = json(dir + '/state.json')
    assert.deepEqual(
      report.verifiedCapabilities,
      state.capabilities
        .filter((c) => c.effect !== 'manual' && state.evidence[c.name])
        .map((c) => c.name),
    )
  }
})
test('download matches preview byte for byte, with only verified skills', async (t) => {
  const readiness = await fixture(t, complete)
  readiness.verifiedCapabilities = ['read_guide']
  const manifest = {
    title: 'Guide',
    capabilities: [
      { name: 'read_guide', effect: 'read' },
      { name: 'unverified', effect: 'draft' },
    ],
  }
  const url = await serve(t, (req, res) =>
    getReadiness(
      req.url,
      res,
      (code, data, type = 'application/json') => {
        res.writeHead(code, { 'Content-Type': type })
        res.end(type === 'application/json' ? JSON.stringify(data) : data)
      },
      () => ({ readiness, manifest }),
    ),
  )
  const { remediation, downloadUrl } = await (
    await fetch(url + '/api/readiness')
  ).json()
  const response = await fetch(url + downloadUrl)
  assert.equal(response.headers.get('content-type'), 'application/zip')
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
  assert.deepEqual(Object.keys(files).sort(), [
    '.well-known/agent-card.json',
    '.well-known/nsdeploy.json',
    'agent-card.starter.json',
    'agent-manifest.json',
    'agent-manifest.starter.json',
    'headers.json',
    'links.json',
    'llms-full.txt',
    'llms.txt',
    'remediation-checklist.md',
    'review.network.json',
    'robots-ai-stanza.txt',
    'robots.txt',
    'schema-jsonld.html',
    'sitemap.xml',
  ])
  for (const [key, value] of Object.entries(files)) {
    assert.equal(strFromU8(value), remediation[key])
    if (key.endsWith('.json')) JSON.parse(remediation[key])
  }
  assert.deepEqual(
    JSON.parse(remediation['agent-card.starter.json']).skills.map((s) => s.id),
    ['read_guide'],
  )
  assert.equal(
    JSON.parse(
      remediation['schema-jsonld.html'].match(
        /<script[^>]*>([^<]+)<\/script>/,
      )[1],
    )['@context'],
    'https://schema.org',
  )
})
