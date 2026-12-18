// Inspect only the anonymous entry point we already loaded for verification.
// No crawling beyond the approved preview and no page content in reports.
export async function discoverability(page, response, requiresAccount) {
  const header = (await response.headerValue('x-robots-tag')) || ''
  const status = response.status()
  const restricted =
    requiresAccount ||
    [401, 403].includes(status) ||
    (await page.locator('input[type=password]').count()) > 0
  const facts = await page.evaluate(
    ({ header, restricted, html }) => {
      const source = new DOMParser().parseFromString(html, 'text/html')
      const directives = [
        header,
        ...Array.from(
          source.querySelectorAll(
            'meta[name="robots" i],meta[name="googlebot" i]',
          ),
          (m) => m.content,
        ),
      ].join(', ')
      const exclusion = /\b(noindex|none)\b/i.test(directives)
      if (restricted || exclusion) return { exclusion }
      const canonical = source
        .querySelector('link[rel~="canonical" i]')
        ?.getAttribute('href')
      const ld = [
        ...source.querySelectorAll('script[type="application/ld+json"]'),
      ]
      const parsed = ld.filter((node) => {
        try {
          return !!JSON.parse(node.textContent)
        } catch {
          return false
        }
      })
      const compact = (s) => (s || '').replace(/\s+/g, ' ').trim()
      const count = (selector) => source.querySelectorAll(selector).length
      const rows = [...document.querySelectorAll('table tbody tr')].filter(
        (n) => n.getClientRects().length,
      )
      const columns = [...document.querySelectorAll('table thead th')].filter(
        (n) => n.getClientRects().length && compact(n.innerText),
      )
      const headings = [...document.querySelectorAll('h1,h2,h3')].filter(
        (n) => n.getClientRects().length && compact(n.innerText),
      )
      const links = Array.from(source.querySelectorAll('a[href]')).filter(
        (n) => {
          try {
            const href = n.getAttribute('href').trim()
            return (
              href &&
              !href.startsWith('#') &&
              new URL(href, location.href).origin === location.origin
            )
          } catch {
            return false
          }
        },
      )
      return {
        exclusion,
        title: !!compact(source.title),
        summary: !!compact(
          source.querySelector('meta[name="description" i]')?.content,
        ),
        canonical:
          !!canonical &&
          URL.canParse(canonical, location.href) &&
          /^https?:$/.test(new URL(canonical, location.href).protocol),
        language: !!compact(source.documentElement.lang),
        links: links.length,
        headings: headings.length,
        rows: rows.length,
        columns: columns.length,
        sourceRows: count('table tbody tr'),
        structured: ld.length,
        parsed: parsed.length,
        provenance: count(
          'time[datetime],address,[rel~="author"],meta[name="author" i]',
        ),
      }
    },
    { header, restricted, html: await response.text() },
  )
  const result = {
    at: new Date().toISOString(),
    status,
    scope: restricted
      ? 'restricted'
      : facts.exclusion
        ? 'excluded'
        : response.ok()
          ? 'anonymous'
          : 'unavailable',
    checks: [],
  }
  const check = (label, pass, evidence, advice) =>
    result.checks.push({ label, pass, evidence, advice: pass ? null : advice })
  if (result.scope !== 'anonymous') {
    check(
      'Indexing directive',
      facts.exclusion,
      'Anonymous response ' +
        (facts.exclusion ? 'requests exclusion' : 'has no explicit exclusion'),
      'Review whether the sign-in or error page needs a noindex directive. Keep authorization in place.',
    )
    return result
  }
  check(
    'Page title',
    facts.title,
    facts.title ? 'Present in initial HTML' : 'Missing in initial HTML',
    'Describe the page subject in the title.',
  )
  check(
    'Page summary',
    facts.summary,
    facts.summary ? 'Description present' : 'No description found',
    'Summarize the public purpose and scope without listing private records.',
  )
  check(
    'Canonical URL',
    facts.canonical,
    facts.canonical ? 'Canonical link present' : 'No usable canonical link',
    'Choose a stable public URL for duplicate or filtered views before launch.',
  )
  check(
    'Document language',
    facts.language,
    facts.language ? 'Language declared' : 'No language declared',
    'Declare the document language.',
  )
  check(
    'Discovery links',
    facts.links > 0,
    facts.links + ' internal links in HTML',
    'Link related public pages with ordinary anchors.',
  )
  check(
    'Content structure',
    facts.headings > 0,
    facts.headings + ' visible headings',
    'Name each section with a descriptive heading.',
  )
  if (facts.rows) {
    check(
      'Table labels',
      facts.columns > 0,
      facts.columns + ' visible column headers',
      'Label columns so readers can interpret each value.',
    )
    check(
      'Initial data availability',
      facts.sourceRows >= facts.rows,
      facts.sourceRows + ' HTML rows · ' + facts.rows + ' rendered rows',
      'Review whether important public rows require JavaScript.',
    )
  }
  check(
    'Source context',
    facts.provenance > 0,
    facts.provenance + ' author, contact or date markers',
    'Consider showing the data owner, source and last update when relevant.',
  )
  if (facts.structured)
    check(
      'JSON-LD syntax',
      facts.parsed === facts.structured,
      facts.parsed + ' of ' + facts.structured + ' blocks parsed',
      'Review JSON syntax and ensure markup matches visible information.',
    )
  return result
}

// Static, anonymous evidence for the rubric. Never execute an audited site's scripts.
export function anonymousFacts($, response) {
  const attr = (sel, key) => $(sel).first().attr(key)?.trim()
  const meta = (name) =>
    attr(
      'meta[name="' + name + '" i],meta[property="' + name + '" i]',
      'content',
    )
  const noindex = /\b(noindex|none)\b/i.test(
    [
      response.headers['x-robots-tag'],
      ...$('meta[name="robots" i],meta[name="googlebot" i]')
        .toArray()
        .map((n) => $(n).attr('content')),
    ].join(','),
  )
  const challenge =
    !!$('#challenge-form,#cf-challenge-running').length ||
    /just a moment\.\.\.|verify (?:that )?you are human|checking your browser|\/cdn-cgi\/challenge-platform/i.test(
      response.text,
    )
  const auth =
    response.auth ||
    response.status === 401 ||
    (response.status === 403 && !challenge) ||
    !!$('input[type=password i]').length
  const blocks = []
  $('script[type="application/ld+json" i]').each((_, node) => {
    try {
      blocks.push(...[JSON.parse($(node).text())].flat())
    } catch {}
  })
  const schema = blocks.some(
    (b) =>
      /^https?:\/\/schema\.org\/?$/i.test(b?.['@context']) &&
      (b['@type'] || b['@graph']?.length),
  )
  const scripts = $('script[src]')
    .toArray()
    .map((n) => $(n).attr('src'))
    .filter(Boolean)
  const inline = $('script:not([src]):not([type="application/ld+json"])').text()
  const leaks =
    !!$('tbody tr td,[data-record-id],[role=row] [role=cell]').length ||
    /"(?:records|customers|patients|orders)"\s*:\s*\[\s*\{/i.test(response.text)
  $(
    'script,style,template,noscript,[hidden],[aria-hidden=true],input[type=hidden i]',
  ).remove()
  $('[style]')
    .filter((_, n) =>
      /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(
        $(n).attr('style'),
      ),
    )
    .remove()
  const text = (n) => $(n).text().replace(/\s+/g, ' ').trim()
  const ids = new Map(
    $('[id]')
      .toArray()
      .map((n) => [$(n).attr('id'), n]),
  )
  const labels = new Set(
    $('label[for]')
      .toArray()
      .filter(text)
      .map((n) => $(n).attr('for')),
  )
  const named = (n) =>
    $(n).attr('aria-label')?.trim() ||
    $(n)
      .attr('aria-labelledby')
      ?.split(/\s+/)
      .some((id) => text(ids.get(id)))
  const icons = $(
    'button,a[href],[role=button],[role=link],input[type=submit],input[type=button],input[type=image]',
  )
    .toArray()
    .every(
      (n) =>
        named(n) ||
        text(n) ||
        $(n).attr('title')?.trim() ||
        $(n).find('img').attr('alt')?.trim() ||
        (n.name === 'input' && ($(n).attr('alt') || $(n).attr('value'))),
    )
  const forms = $(
    'input:not([type=submit]):not([type=button]):not([type=image]):not([type=reset]),textarea,select',
  )
    .toArray()
    .every(
      (n) =>
        named(n) || labels.has($(n).attr('id')) || text($(n).closest('label')),
    )
  const canonical = attr('link[rel~="canonical" i]', 'href')
  return {
    auth,
    noindex,
    leaks,
    challenge,
    inline,
    scripts,
    icons,
    forms,
    schema,
    language: attr('html', 'lang') || null,
    content: text('body').length >= 50,
    semantic: ['main', 'nav', 'header', 'article,section'].every(
      (s) => $(s).length,
    ),
    alt: !$('img:not([alt])').length,
    h1: !!text('h1'),
    meta: !!(meta('description') && meta('og:title') && meta('og:description')),
    canonical: !!(
      attr('html', 'lang') &&
      canonical &&
      URL.canParse(canonical, response.url) &&
      /^https?:$/.test(new URL(canonical, response.url).protocol)
    ),
    fresh: [
      response.headers['last-modified'],
      meta('article:modified_time'),
      ...blocks.flatMap((b) => [
        b?.dateModified,
        ...(Array.isArray(b?.['@graph'])
          ? b['@graph'].map((n) => n?.dateModified)
          : []),
      ]),
      ...$('time[datetime]')
        .toArray()
        .map((n) => $(n).attr('datetime')),
    ].some((v) => typeof v === 'string' && Number.isFinite(Date.parse(v))),
  }
}
