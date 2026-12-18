// This function is also embedded verbatim in a candidate bundle. No project imports.
export function formLinks() {
  const found = []
  for (const link of document.querySelectorAll('a[href]')) {
    if (
      !link.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      }) ||
      !link.getClientRects().length ||
      link.closest('[hidden],[inert],[aria-hidden=true],[aria-disabled=true]')
    )
      continue
    const url = new URL(link.href)
    if (
      url.origin !== location.origin ||
      url.username ||
      url.password ||
      url.hash ||
      link.download ||
      link.target ||
      link.hasAttribute('onclick')
    )
      continue
    const label = (
      link.getAttribute('aria-label') ||
      link.getAttribute('title') ||
      link.innerText
    )
      .trim()
      .replace(/\s+/g, ' ')
    if (!label || label.length > 90 || !/\b(new|add)\b/i.test(label)) continue
    if (
      !/\bmodal\b/i.test(link.className) &&
      link.getAttribute('aria-haspopup') !== 'dialog'
    )
      continue
    const params = [...url.searchParams]
    if (
      new Set(url.searchParams.keys()).size !== params.length ||
      params.some(
        ([k, v]) => !/^[a-z_]+$/i.test(k) || !/^(?:[a-z_]+|[1-9]\d*)$/i.test(v),
      )
    )
      continue
    const route = {
      path: url.pathname,
      params: params.map(([k, v]) => [k, /^[1-9]\d*$/.test(v) ? null : v]),
    }
    const context =
      link.closest('th')?.innerText.trim().split('\n')[0].trim() || ''
    found.push({ label, route, context, href: url.href })
  }
  return found
}

export function discoverForms(capabilities, links) {
  const normalize = (s) =>
    s
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t && !['a', 'an', 'new', 'add', 'form'].includes(t))
      .join(' ')
  const matches = []
  for (const c of capabilities) {
    if (
      c.effect !== 'manual' ||
      !/\bform$/i.test(c.label) ||
      !/\bwithout\b/i.test(c.description)
    )
      continue
    const choices = links.filter(
      (l) => normalize(l.label) === normalize(c.label) && normalize(c.label),
    )
    if (!choices.length) continue
    const { label, route } = choices[0]
    if (
      !choices.every(
        (l) =>
          l.label === label &&
          JSON.stringify(l.route) === JSON.stringify(route),
      )
    )
      continue
    const scoped = choices.some((l) => l.context)
    if (
      (scoped && choices.some((l) => !l.context)) ||
      new Set(choices.map((l) => l.context)).size !== choices.length
    )
      continue
    matches.push({ name: c.name, label, route, scoped })
  }
  return matches.filter(
    (r) => matches.filter((t) => t.label === r.label).length === 1,
  )
}

function inspectTool(recipe, links, guard) {
  const { name, label, route, scoped, fields } = recipe
  const deny = () => ({ ok: false, reason: 'Form unavailable' })
  return {
    name,
    description:
      'List field labels for ' +
      label +
      ' without entering data or saving.' +
      (scoped ? ' Supply the exact visible column heading.' : ''),
    inputSchema: {
      type: 'object',
      properties: scoped
        ? { column: { type: 'string', minLength: 1, maxLength: 100 } }
        : {},
      required: scoped ? ['column'] : [],
      additionalProperties: false,
    },
    async execute(args) {
      if (
        guard() ||
        !args ||
        Object.keys(args).length !== Number(scoped) ||
        (scoped &&
          (!Object.hasOwn(args, 'column') ||
            typeof args.column !== 'string' ||
            !args.column.trim()))
      )
        return deny()
      const current = () =>
        links().filter(
          (l) =>
            l.label === label &&
            l.context === (scoped ? args.column : '') &&
            JSON.stringify(l.route) === JSON.stringify(route),
        )
      const found = current()
      if (found.length !== 1) return deny()
      try {
        const response = await fetch(found[0].href, {
          method: 'GET',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'same-origin',
          mode: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.timeout(4000),
        })
        if (
          !response.ok ||
          !response.headers.get('content-type')?.startsWith('text/html')
        )
          return deny()
        const html = await response.text()
        const now = current()
        if (
          html.length > 500000 ||
          guard() ||
          now.length !== 1 ||
          now[0].href !== found[0].href
        )
          return deny()
        // Inert template, never inserted. Only previously reviewed labels can leave this tool.
        const template = document.createElement('template')
        template.innerHTML = html
        const forms = template.content.querySelectorAll('form')
        if (
          forms.length !== 1 ||
          forms[0].method !== 'post' ||
          forms[0].querySelector('input[type=password]')
        )
          return deny()
        const actual = [...forms[0].querySelectorAll('label[for]')]
          .filter((l) => {
            const field = template.content.getElementById(l.htmlFor)
            return (
              field &&
              forms[0].contains(field) &&
              !['hidden', 'password'].includes(field.type) &&
              ![l, field].some((el) =>
                el.closest('[hidden],[inert],[aria-hidden=true]'),
              )
            )
          })
          .map((l) => l.textContent.trim().replace(/\s+/g, ' '))
        if (
          !fields.length ||
          !fields.every((f) => actual.filter((a) => a === f).length === 1)
        )
          return deny()
        return { ok: true, form: label, fields: [...fields] }
      } catch {
        return deny()
      }
    },
  }
}
export function extendTools(source, recipes) {
  if (
    !source.includes('export default [') ||
    !source.includes('function screenGuard(')
  )
    throw Error('Missing reviewed session guard')
  return (
    source.replace('export default [', 'const existingTools = [') +
    '\nconst readFormLinks=' +
    formLinks.toString() +
    ';\nconst reviewForm=' +
    inspectTool.toString() +
    ';\nexport default [...existingTools,...' +
    JSON.stringify(recipes) +
    '.map(r=>reviewForm(r,readFormLinks,screenGuard))];\n'
  )
}
