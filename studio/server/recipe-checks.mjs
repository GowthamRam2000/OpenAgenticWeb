import { exactAnswer, rowsMatch, containsRow } from './evidence.mjs'
import { followRecord, values } from './journeys.mjs'
import assert from 'node:assert/strict'
export async function visit(page, app, check) {
  const path = check.path ?? app.recipe.path
  if (!/^\/(?!\/)[a-zA-Z0-9_./%-]*$/.test(path))
    throw Error('Unsafe screen path')
  await page.goto(new URL(path, app.url).href)
  if (check.open) {
    const opener = page.locator(check.open)
    assert(
      await opener.evaluate(
        (n) =>
          !n.form &&
          !n.closest('form') &&
          (!n.href || n.getAttribute('href').startsWith('#')),
      ),
    )
    await opener.click()
  }
  await page
    .locator(check.ready ?? check.field ?? app.recipe.ready)
    .first()
    .waitFor({ timeout: 6000 })
}
export async function exerciseManual(page, app, before, original, visible) {
  for (const check of app.recipe.checks) {
    await Promise.all([visit(page, app, check), visit(before, original, check)])
    assert.equal(await visible(page), await visible(before))
    if (check.field) assert(await page.locator(check.field).isVisible())
  }
}
export async function exercise({
  p,
  app,
  enabled,
  denials,
  invoke,
  s,
  evidence,
  before,
  original,
  visible,
}) {
  const { recipe, token } = app
  const text = await p.locator('body').innerText()
  assert(text.includes(token), 'Randomized record is not visible')
  assert.deepEqual(
    recipe.checks.map((t) => t.name).sort(),
    enabled.map((t) => t.name).sort(),
  )
  let dynamic = false

  for (const c of enabled) {
    const check = recipe.checks.find((t) => t.name === c.name)
    await Promise.all([visit(p, app, check), visit(before, original, check)])
    const url = p.url()
    const other = recipe.checks.find(
      (t) => (t.path ?? recipe.path) !== (check.path ?? recipe.path),
    )
    if (other)
      assert.equal(
        (await invoke(enabled.find((t) => t.name === other.name))).ok,
        false,
        'Wrong page accepted',
      )
    const text = await visible(p),
      baseline = await visible(before)
    assert.equal(text, baseline)
    const expected = check.contains.replaceAll('{token}', token)
    assert(expected.length)
    const started = performance.now()
    const value = await invoke(c)
    if (denials && value.ok === false) {
      assert.deepEqual(Object.keys(value).sort(), ['ok', 'reason'])
      assert.equal(typeof value.reason, 'string')
      assert(value.reason.trim())
      assert.equal(p.url(), url)
      assert.equal(await visible(p), baseline)
      denials[c.name] = value
      continue
    }
    assert.equal(
      value.ok,
      true,
      c.label + ' ' + JSON.stringify(value).slice(0, 120),
    )
    if (c.effect === 'read') {
      assert(
        text.includes(expected) && baseline.includes(expected),
        'Read missing from original or converted UI',
      )
      assert(
        JSON.stringify(value).includes(expected),
        'Read does not match the UI',
      )
      dynamic ||= expected.includes(token)
      if (expected.includes(token) && recipe.runtime === 'python') {
        const samples = recipe.tables.flatMap((t) =>
          t.rows.map((r) =>
            r.map((v) => String(v).replaceAll('{token}', token)),
          ),
        )
        const responseRows = Object.values(value).filter(
          (a) => Array.isArray(a) && a.every(Array.isArray),
        )
        assert(
          responseRows.some((rows) => rowsMatch(rows, samples)),
          'Record values changed or moved between rows',
        )
        const row = samples.find((r) => r.includes(expected))
        if (row)
          (s.journeys ??= []).push(
            await followRecord({
              page: p,
              cap: c,
              result: value,
              expected: row,
              started,
              checkDetail: async (detail, fields) => {
                const rows = await detail
                  .locator('tbody tr:visible')
                  .evaluateAll((nodes) =>
                    nodes.map((n) =>
                      Array.from(n.cells, (c) => c.innerText.trim()),
                    ),
                  )
                return rows.length === 1 && containsRow(rows[0], fields)
              },
            }),
          )
      }
    } else {
      const field = p.locator(check.field)
      assert(await field.isVisible())
      assert.equal(await field.inputValue(), expected)
      await field.fill(token)
      assert.equal((await invoke(c)).ok, false, 'Manual input not protected')
      assert.equal(await field.inputValue(), token)
      await field.fill('')
    }
    assert.equal(p.url(), url)
    evidence[c.name] = check.path ?? recipe.path
  }
  if (new Set(recipe.checks.map((c) => c.path ?? recipe.path)).size > 1)
    s.checks.push('Off-screen tools declined')
  assert(dynamic, 'No validated randomized read')
  s.checks.push(
    'Public records match the original application',
    'Randomized record returned through WebMCP',
  )
  if (enabled.some((c) => c.effect === 'draft'))
    s.checks.push('Existing user input preserved')
  s.checks.push('No submission or navigation during tool calls')
}

export function readEvidence(args) {
  return exactAnswer(args.output, args.answer) ? fixtureEvidence(args) : 0
}
export function fixtureEvidence({ fixture, visible, output, cap }) {
  const marker = fixture.recipe.checks.find((c) => c.name === cap.name).contains
  const result = JSON.parse(output)
  if (
    fixture.recipe.runtime === 'node' ||
    (!marker.includes('{token}') && fixture.recipe.checks.some((c) => c.path))
  ) {
    const expected = marker.replaceAll('{token}', fixture.token)
    return visible.includes(expected) &&
      values(result).some((v) => v.includes(expected))
      ? 1
      : 0
  }
  if (!marker.includes('{token}')) {
    if (!visible.split(/\r?\n/).some((line) => line.trim() === marker)) return 0
    return Object.values(result).includes(marker) ? 1 : 0
  }
  const samples = fixture.recipe.tables.flatMap((t) =>
    t.rows.map((r) =>
      r.map((v) => String(v).replaceAll('{token}', fixture.token)),
    ),
  )
  const screen = visible
    .split(/\r?\n/)
    .map((line) => line.split('\t').map((v) => v.trim()))
  if (!samples.every((row) => screen.some((cells) => containsRow(cells, row))))
    return 0
  const matches = Object.values(result).some(
    (v) => Array.isArray(v) && v.every(Array.isArray) && rowsMatch(v, samples),
  )
  return matches ? samples.length : 0
}
