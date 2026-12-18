import { performance } from 'node:perf_hooks'

// A browser handoff is independent of the model trial. Never infer a successful
// business task from a click, or keep record text in the report.
export function values(value) {
  if (value == null || typeof value === 'boolean') return []
  if (typeof value === 'object') return Object.values(value).flatMap(values)
  return [String(value)]
}
export async function followRecord({
  page,
  cap,
  result,
  expected,
  other = [],
  started,
  checkDetail,
}) {
  const steps = [
    {
      label: cap.label,
      kind: 'WebMCP',
      ms: Math.round(performance.now() - started),
    },
  ]
  const report = { label: cap.label, steps, status: 'unavailable' }
  const evidence = values(result)
  if (!expected.length || !expected.every((v) => evidence.includes(v))) {
    return {
      ...report,
      status: 'failed',
      reason: 'The tool result did not contain the expected record.',
    }
  }
  const start = new URL(page.url())
  const target = await page.evaluate(
    ({ expected, evidence }) => {
      const clean = (s) => s.trim().replace(/\s+/g, ' ')
      const visible = (n) =>
        n.getClientRects().length > 0 &&
        getComputedStyle(n).visibility === 'visible'
      const valid = (a) =>
        visible(a) &&
        a.origin === location.origin &&
        !a.hasAttribute('download') &&
        a.href !== location.href &&
        !a.hash &&
        !a.hasAttribute('onclick')
      const links = Array.from(document.links).filter(valid)
      const exact = links.filter((a) => expected.includes(clean(a.innerText)))
      const rows = Array.from(document.querySelectorAll('tbody tr')).filter(
        (row) => {
          const cells = Array.from(row.cells, (n) => clean(n.innerText))
          return visible(row) && expected.every((v) => cells.includes(v))
        },
      )
      if (rows.length > 1) return null
      const matches =
        rows.length === 1
          ? links.filter(
              (a) =>
                rows[0].contains(a) && evidence.includes(clean(a.innerText)),
            )
          : exact
      const choices = new Set(matches.map((a) => a.href))
      return choices.size === 1 ? matches[0].href : null
    },
    { expected, evidence },
  )
  if (!target || new URL(target).origin !== start.origin)
    return { ...report, reason: 'No unambiguous same-origin detail link.' }
  const detail = await page.context().newPage()
  try {
    await detail.route('**/*', async (r) => {
      const q = r.request()
      if (
        q.method() !== 'GET' ||
        new URL(q.url()).origin !== start.origin ||
        (q.isNavigationRequest() && q.url() !== target)
      )
        return r.abort()
      // Browser redirects otherwise bypass the Playwright route callback.
      try {
        const fetched = await r.fetch({ maxRedirects: 0, timeout: 6000 })
        if (fetched.status() >= 300 && fetched.status() < 400) return r.abort()
        return r.fulfill({ response: fetched })
      } catch {
        return r.abort()
      }
    })
    let t = performance.now()
    const response = await detail.goto(target, { timeout: 8000 })
    if (!response.ok() || detail.url() !== target) throw Error()
    steps.push({
      label: 'Open the linked record',
      kind: 'Browser',
      ms: Math.round(performance.now() - t),
    })
    t = performance.now()
    const ok = await checkDetail(detail, expected, other)
    if (!ok)
      return {
        ...report,
        status: 'failed',
        reason: 'The destination did not identify the expected record.',
      }
    steps.push({
      label: 'Match the detail to the original record',
      kind: 'Evidence',
      ms: Math.round(performance.now() - t),
    })
    return {
      ...report,
      status: 'verified',
      ms: Math.round(performance.now() - started),
    }
  } catch {
    return {
      ...report,
      status: 'failed',
      reason: 'The detail page could not be verified.',
    }
  } finally {
    await detail.close()
  }
}
