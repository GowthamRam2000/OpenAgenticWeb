import { zipSync, strToU8 } from 'fflate'
import { users, crawlers } from './readiness-engine.mjs'
import { failingChecks } from '../src/readiness.js'

const json = (value) =>
  JSON.stringify(value, null, 2).replaceAll('<', '\\u003c') + '\n'
const escapeHtml = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const clean = (s) =>
  s
    .replace(/[^\p{L}\p{N} ._-]/gu, ' ')
    .trim()
    .slice(0, 100)

export function remediationPack(report, manifest = {}, origin) {
  const restricted = report.scope === 'protected'
  const route = restricted ? null : report.publicUrl
  const name =
    clean(manifest.title || '') ||
    (route ? new URL(route, 'https://example.invalid').hostname : 'Application')
  const description = restricted
    ? 'Authenticated access only. Keep private records behind sign-in.'
    : 'Public entry page for ' + name + '.'
  const verified = new Set(report.verifiedCapabilities)
  const capabilities = (manifest.capabilities ?? []).filter(
    (c) =>
      verified.has(c.name) &&
      /^[a-z][a-z0-9_]*$/.test(c.name) &&
      ['read', 'draft'].includes(c.effect),
  )
  const skills = (restricted ? [] : capabilities).map((c) => ({
    id: c.name,
    name: clean(c.label || c.name),
    description: clean(c.label || c.name) + ' (' + c.effect + ')',
    tags: [c.effect],
  }))
  const llms = ['# ' + name, '', '> ' + description]
  if (route)
    llms.push(
      '',
      '## Public pages',
      '',
      '- [Entry page](' +
        route.replaceAll('(', '%28').replaceAll(')', '%29') +
        ')',
    )
  if (!restricted && skills.length)
    llms.push(
      '',
      '## Verified workflows',
      '',
      ...skills.map((s) => '- ' + s.description),
    )
  const robots =
    [...users, ...crawlers].map((a) => 'User-agent: ' + a).join('\n') +
    '\n' +
    (restricted || !route
      ? 'Disallow: /'
      : 'Disallow: /\nAllow: ' +
        new URL(route, 'https://example.invalid').pathname.replaceAll(
          '*',
          '%2A',
        ) +
        '$') +
    '\n'
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    description,
    ...(route ? { url: route } : {}),
  }
  const head = [
    '<!-- Review the language and merge these attributes and head elements. -->',
    '<html lang="' + escapeHtml(report.language || 'en') + '"><head>',
    ...(restricted ? ['<meta name="robots" content="noindex, nofollow">'] : []),
    '<meta name="description" content="' + escapeHtml(description) + '">',
    '<meta property="og:title" content="' + escapeHtml(name) + '">',
    '<meta property="og:description" content="' +
      escapeHtml(description) +
      '">',
    ...(route
      ? ['<link rel="canonical" href="' + escapeHtml(route) + '">']
      : []),
    '<script type="application/ld+json">' + json(schema) + '</script>',
    '</head></html>',
  ]
  const checklist = [
    '# Readiness review',
    report.summary,
    report.digest ? 'Patch SHA-256 ' + report.digest : 'Live anonymous scan',
    '',
    '## Failed checks · ' +
      (report.possible - report.earned) +
      ' applicable points recoverable',
    ...failingChecks(report).map(
      (c) => '- [ ] ' + c.id + ' (+' + c.points + ') — ' + c.advice,
    ),
    '',
    '## Human approval',
    restricted
      ? '- [ ] Keep all artifacts internal. Preserve authentication and noindex. Verify anonymous responses contain no private records.'
      : '- [ ] Confirm rights to each public route. Merge robots rules without widening existing access.',
    '- [ ] Verify language, canonical host, capabilities and permissions. Review network links, resolve relative URLs and verify the /a2a endpoint before use.',
    '- [ ] Retest in staging. Obtain explicit owner and security approval before publishing any change.',
  ]
  const files = {
    'llms.txt': llms.join('\n') + '\n',
    'robots-ai-stanza.txt': robots,
    'schema-jsonld.html': head.join('\n') + '\n',
    'agent-manifest.starter.json': json({
      brand: name,
      networks: [
        {
          name: 'review',
          front_man: 'reviewer',
          hocon: './review.network.json',
          description,
        },
      ],
      allowed_peers: [],
      peer_policy: { mode: 'closed' },
      actions: { version: 1, agentTools: skills.map((s) => s.id) },
    }),
    'agent-card.starter.json': json({
      name,
      description,
      version: '0.1.0',
      url: origin
        ? origin + '/a2a'
        : route && /^https?:\/\//.test(route)
          ? new URL('/a2a', route).href
          : '/a2a',
      capabilities: {},
      defaultInputModes: ['text'],
      defaultOutputModes: ['text'],
      skills,
    }),
    'remediation-checklist.md': checklist.join('\n') + '\n',
  }
  if (route) {
    Object.assign(files, {
      'llms-full.txt':
        [
          ...llms,
          '',
          '## Access',
          '',
          'Use the visible page with existing permissions. Drafts require manual submission.',
          ...skills.map((s) => '- ' + s.id + ' — ' + s.description),
        ].join('\n') + '\n',
      'robots.txt': robots,
      'sitemap.xml':
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
        escapeHtml(route) +
        '</loc></url></urlset>\n',
      'agent-manifest.json': files['agent-manifest.starter.json'],
      'links.json': json({ networks: { review: {} } }),
      'review.network.json': json({
        agents: [
          { name: 'reviewer', description, tools: skills.map((s) => s.id) },
        ],
      }),
      '.well-known/agent-card.json': files['agent-card.starter.json'],
      '.well-known/nsdeploy.json': json({
        manifest: '/agent-manifest.json',
        links: '/links.json',
      }),
      'headers.json': json({
        'Last-Modified': new Date(report.at).toUTCString(),
        'Access-Control-Allow-Origin': new URL(route, 'https://example.invalid')
          .origin,
      }),
    })
  }
  return files
}

export function remediationZip(files) {
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([k, v]) => [k, strToU8(v)]),
      ),
    ),
  )
}
