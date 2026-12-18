import { load } from 'cheerio'
import { SaxesParser } from 'saxes'
import robotsParser from 'robots-parser'
import { anonymousFacts } from './discovery.mjs'
import { reader } from './readiness-http.mjs'
import { scoreBand } from '../src/readiness.js'

export const users = ['Claude-User', 'ChatGPT-User', 'Perplexity-User']
export const crawlers = [
  'OAI-SearchBot',
  'Claude-SearchBot',
  'PerplexityBot',
  'meta-webindexer',
]

function object(response) {
  if (response.status !== 200) return null
  try {
    const value = JSON.parse(response.text)
    return value && typeof value === 'object' && !Array.isArray(value)
      ? value
      : null
  } catch {
    return null
  }
}
function sitemap(xml) {
  let root
  try {
    const parser = new SaxesParser()
    parser.on('opentag', (node) => {
      root ??= node.name
    })
    parser.write(xml).close()
    return ['urlset', 'sitemapindex'].includes(root)
  } catch {
    return false
  }
}
const present = (r) =>
  r.status === 200 && !!r.text.trim() && !/^\s*</.test(r.text)
const nonempty = (v) => typeof v === 'string' && !!v.trim()
const registration = (code) =>
  /\b(?:document|navigator)\s*\.\s*modelContext\b/.test(code) &&
  /\b(?:registerTool|provideContext)\s*\(/.test(code)

export async function auditPublicUrl(
  input,
  { allowLoopback = false, markers = [] } = {},
) {
  const signal = AbortSignal.timeout(10000)
  let markerFound = false
  const get = await reader(input, allowLoopback === true, signal, (text) => {
    markerFound ||= markers.some((value) => value && text.includes(value))
  })
  return scoreSite(input, get, signal, () => markerFound)
}
export async function scoreSite(input, get, signal, hasMarker = () => false) {
  const page = await get(input, 'text/html')
  const facts = anonymousFacts(load(page.text), page)
  const protectedSite = facts.auth || facts.noindex
  const empty = { status: 0, headers: {}, text: '' }
  const probe = async (path, accept) => {
    try {
      return await get(path, accept)
    } catch {
      signal.throwIfAborted()
      return empty
    }
  }
  const [manifest, links, actions, ...cards] = await Promise.all(
    [
      '/agent-manifest.json',
      '/links.json',
      '/site-actions.js',
      '/.well-known/agent-card.json',
      '/.well-known/nsdeploy.json',
      '/openapi.json',
    ].map((p) => probe(p)),
  )
  const networks = object(manifest)?.networks
  const valid =
    Array.isArray(networks) &&
    networks.length > 0 &&
    networks.every((n) => nonempty(n?.front_man) && nonempty(n.hocon))
  const cors = manifest.headers['access-control-allow-origin']
  const definition =
    valid && URL.canParse(networks[0].hocon, manifest.url)
      ? await probe(new URL(networks[0].hocon, manifest.url))
      : empty
  let webmcp = registration(facts.inline) || present(actions)
  for (const src of facts.scripts.slice(0, 8)) {
    if (webmcp) break
    if (!URL.canParse(src, page.url)) continue
    const script = await probe(new URL(src, page.url))
    webmcp =
      present(script) &&
      (registration(script.text) ||
        script.url.pathname.endsWith('/site-actions.js'))
  }
  const [robots, map, llms, full, markdown] = protectedSite
    ? Array(5).fill(empty)
    : await Promise.all([
        probe('/robots.txt'),
        probe('/sitemap.xml'),
        probe('/llms.txt'),
        probe('/llms-full.txt'),
        probe(input, 'text/markdown'),
      ])
  signal.throwIfAborted()
  const rules =
    present(robots) &&
    robotsParser(new URL('/robots.txt', page.url).href, robots.text)
  const permitted = (agents) =>
    rules && agents.every((a) => rules.isAllowed(page.url.href, a))
  const checks = []
  let section = 'universal'
  function check(id, points, pass, advice, publicOnly = false) {
    const skip = protectedSite && publicOnly
    checks.push({
      id,
      section,
      points,
      status: skip ? 'not_applicable_protected' : pass ? 'pass' : 'fail',
      pass: skip ? null : !!pass,
      earned: !skip && pass ? points : 0,
      advice: skip || pass ? null : advice,
    })
  }
  // On protected pages the access check tests containment, never crawler access.
  const recordIndicators = facts.leaks || hasMarker()
  const guarded = facts.auth && !recordIndicators && !facts.challenge
  check(
    'page_accessible',
    12,
    protectedSite ? guarded : page.status === 200 && !facts.challenge,
    protectedSite
      ? 'Verify authorization, prevent anonymous record disclosure and retain noindex.'
      : 'Serve the public entry page with HTTP 200 without an interstitial.',
  )
  check(
    'user_agents_allowed',
    6,
    permitted(users),
    'Review robots.txt for user-triggered agents.',
    true,
  )
  check(
    'search_crawlers_allowed',
    4,
    permitted(crawlers),
    'Review robots.txt for answer-engine crawlers.',
    true,
  )
  check(
    'raw_html_content',
    6,
    facts.content,
    'Include meaningful public text in the initial HTML.',
    true,
  )
  check(
    'semantic_html',
    4,
    facts.semantic,
    'Add main, navigation, header and section or article landmarks.',
  )
  check(
    'accessible_icons',
    3,
    facts.icons,
    'Name every link and button, including icon controls.',
  )
  check(
    'labelled_forms',
    3,
    facts.forms,
    'Associate visible inputs with labels.',
  )
  check(
    'image_alt_text',
    3,
    facts.alt,
    'Add alt attributes, empty for decorative images.',
  )
  check('h1_heading', 2, facts.h1, 'Provide a descriptive H1.')
  check(
    'json_ld',
    5,
    facts.schema,
    'Describe the public page with valid Schema.org JSON-LD.',
    true,
  )
  check(
    'meta_og',
    3,
    facts.meta,
    'Add description, og:title and og:description.',
    true,
  )
  check(
    'sitemap_xml',
    3,
    map.status === 200 && sitemap(map.text),
    'Validate sitemap.xml for approved public URLs.',
    true,
  )
  check(
    'llms_txt',
    4,
    present(llms) &&
      /^#\s+\S/m.test(llms.text) &&
      /\[[^\]\n]+\]\((?:https?:\/\/|\/|\.\/)[^\s)]*\)/.test(llms.text),
    'Provide llms.txt with an H1 and verified public links.',
    true,
  )
  check(
    'freshness',
    2,
    facts.fresh,
    'Include a reliable modification date.',
    true,
  )
  section = 'protocol'
  check(
    'wwaw_manifest',
    10,
    valid && (cors === '*' || /^https?:\/\/[^/\s]+$/.test(cors)),
    'Validate WWAW networks, front_man, hocon and approved CORS origins.',
  )
  check(
    'wwaw_network_links',
    8,
    object(links) &&
      present(definition) &&
      (object(definition) || /\w+\s*[={:]/.test(definition.text)),
    'Verify links.json and the referenced same-origin network definition.',
  )
  check(
    'webmcp_or_actions',
    8,
    webmcp,
    'Verify WebMCP registration or a site-actions.js module with existing permissions.',
  )
  check(
    'discovery_cards',
    6,
    cards.some((c) => Object.keys(object(c) ?? {}).length),
    'Validate an authorized A2A, NSDeploy or OpenAPI descriptor.',
  )
  check(
    'canonical_and_markdown',
    8,
    facts.canonical &&
      (present(full) ||
        (present(markdown) &&
          /^text\/markdown\b/i.test(markdown.headers['content-type']))),
    'Declare language and canonical URL and provide a public Markdown representation.',
    true,
  )
  const sections = {}
  let earned = 0,
    possible = 0
  for (const c of checks) {
    const s = (sections[c.section] ??= { earned: 0, possible: 0, max: 0 })
    s.max += c.points
    if (c.pass === null) continue
    s.earned += c.earned
    s.possible += c.points
    earned += c.earned
    possible += c.points
  }
  const score = Math.round((100 * earned) / possible)
  return {
    at: new Date().toISOString(),
    scope: protectedSite ? 'protected' : 'public',
    status: page.status,
    language: /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(facts.language || '')
      ? facts.language
      : null,
    publicUrl:
      !protectedSite && checks[0].pass && !page.url.search
        ? page.url.origin + page.url.pathname
        : null,
    score,
    band: scoreBand(score),
    earned,
    possible,
    sections,
    checks,
    llmsFull: protectedSite ? null : present(full),
    protection: protectedSite
      ? {
          authBoundary: facts.auth,
          noindex: facts.noindex,
          recordIndicators,
          guarded,
        }
      : null,
    summary: protectedSite
      ? 'Protected scope · ' +
        earned +
        '/' +
        possible +
        ' applicable points · ' +
        (guarded
          ? 'Auth boundary observed, no record indicators detected.'
          : 'Review anonymous access and record exposure.')
      : 'Public readiness · ' + score + '/100',
  }
}
