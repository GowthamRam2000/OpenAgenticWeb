import { mkdirSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import {
  formLinks,
  discoverForms,
  extendTools,
} from '../conversion/form-review.mjs'
import {
  snapshot,
  launch,
  profile,
  read,
  json,
  hash,
  apply,
  assemble,
} from '../server/project.mjs'
import { seed, visitBoard } from '../projects/acceptance.mjs'
import { signIn } from '../server/session.mjs'
import { invokeBrowser } from '../server/evidence.mjs'
import { createInterface } from 'node:readline/promises'
const id = String(Date.now()),
  dir = 'runs/' + id
const manifest = json(profile.release + '/manifest.json')
const baseline = json(profile.release + '/state.json')
assert.equal(hash(read(profile.release + '/conversion.patch')), baseline.digest)
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-blink-features=WebMCP,ModelContextTesting'],
})
const write = (name, data) =>
  writeFileSync(
    dir + '/' + name + '.json',
    JSON.stringify(data, null, 2) + '\n',
  )
const recipes = [],
  results = []
let runner
async function instance(kind) {
  const folder = dir + '-' + kind
  snapshot(folder)
  if (kind !== 'original') apply(folder, dir)
  runner = await launch(folder)
  const fixture = seed(folder, true)
  const records = () => {
    const db = new DatabaseSync(folder + '/data/db.sqlite', { readOnly: true })
    try {
      return hash(
        JSON.stringify(
          ['projects', 'tasks'].map((t) =>
            db.prepare('SELECT * FROM ' + t + ' ORDER BY id').all(),
          ),
        ),
      )
    } finally {
      db.close()
    }
  }
  return { fixture, records, url: runner.url }
}
async function screen(app, board, guest = false) {
  const p = await browser.newPage()
  p.setDefaultTimeout(5000)
  let locked = false
  const cdp = await p.context().newCDPSession(p)
  const tools = new Map()
  cdp.on('WebMCP.toolsAdded', ({ tools: list }) =>
    list.forEach((t) => tools.set(t.name, t)),
  )
  await cdp.send('WebMCP.enable')
  await p.route('**/*', (r) => {
    if (
      new URL(r.request().url()).origin !== app.url ||
      (locked &&
        (r.request().method() !== 'GET' || r.request().isNavigationRequest()))
    )
      return r.abort()
    return r.continue()
  })
  if (guest) await p.goto(app.url)
  else await signIn(p, app.url)
  if (board) await visitBoard(p, app.fixture)
  await p.waitForLoadState('load')
  locked = true
  async function invoke(name, input) {
    const tool = tools.get(name)
    assert(tool, 'Missing browser registration ' + name)
    const reply = await invokeBrowser(cdp, {
      frameId: (await cdp.send('Page.getFrameTree')).frameTree.frame.id,
      toolId: tool.toolId,
      input,
    })
    const data =
      typeof reply.output === 'string' ? JSON.parse(reply.output) : reply.output
    return JSON.parse(data.content[0].text)
  }
  return { p, tools, invoke }
}
async function observe(p, link) {
  await p.evaluate(
    (href) =>
      [...document.links]
        .find(
          (a) =>
            a.href === href &&
            a.checkVisibility({
              opacityProperty: true,
              visibilityProperty: true,
            }) &&
            a.getClientRects().length,
        )
        .click(),
    link.href,
  )
  await p.locator('#modal-overlay form:visible').waitFor()
  return await p
    .locator('#modal-overlay form label[for]:visible')
    .evaluateAll((labels) =>
      labels
        .filter(
          (l) =>
            l.control &&
            !['password', 'hidden'].includes(l.control.type) &&
            l.control.checkVisibility(),
        )
        .map((l) => l.innerText.trim().replace(/\s+/g, ' '))
        .filter((s) => /^[A-Za-z][A-Za-z ()*:/.-]{0,64}$/.test(s)),
    )
}
try {
  const original = await instance('original')
  const before = original.records()
  for (const board of [false, true]) {
    const { p } = await screen(original, board)
    const links = await p.evaluate(formLinks)
    const found = discoverForms(manifest.capabilities, links)
    console.log(
      'Discovered',
      found.map((r) => r.label),
    )
    for (const recipe of found) {
      const link = links.find((l) => l.label === recipe.label)
      const fields = await observe(p, link)
      assert(fields.length && new Set(fields).size === fields.length)
      recipes.push({ ...recipe, fields, board })
      await p.keyboard.press('Escape')
      await p.locator('#modal-overlay').waitFor({ state: 'hidden' })
    }
    await p.close()
  }
  assert.equal(before, original.records())
  runner.child.kill()
  assert.equal(
    recipes.length,
    manifest.capabilities.filter(
      (c) => c.effect === 'manual' && c.label.endsWith(' form'),
    ).length,
  )
  assert(recipes.length > 0)
  mkdirSync(dir, { mode: 0o700 })
  for (const c of manifest.capabilities) {
    const recipe = recipes.find((r) => r.name === c.name)
    if (recipe)
      Object.assign(c, {
        effect: 'read',
        description:
          'Inspect field labels without opening or submitting the form.',
        operation: 'form-inspection',
        example: recipe.scoped ? { column: '<visible heading>' } : {},
      })
  }
  write('manifest', manifest)
  write('run', {
    id,
    revision: profile.revision,
    seconds: (Date.now() - Number(id)) / 1000,
    sourceDigest: baseline.digest,
    method: 'browser-discovery',
  })
  write('recipes', recipes)
  writeFileSync(
    dir + '/tools.js',
    extendTools(read(profile.release + '/tools.js'), recipes),
  )
  const candidate = assemble(dir)
  const app = await instance('candidate')
  const start = app.records()
  console.log('Candidate', dir, candidate.digest)
  const guest = await screen(app, false, true)
  console.log('Guest tools', guest.tools.size)
  for (const r of recipes)
    if (guest.tools.has(r.name))
      assert.equal(
        (await guest.invoke(r.name, r.scoped ? { column: 'unavailable' } : {}))
          .ok,
        false,
      )
  await guest.p.close()
  for (const recipe of recipes) {
    const { p, invoke } = await screen(app, recipe.board)
    const link = (await p.evaluate(formLinks)).find(
      (l) => l.label === recipe.label,
    )
    const input = recipe.scoped ? { column: link.context } : {}
    const url = p.url()
    const started = performance.now()
    const value = await invoke(recipe.name, input)
    const ms = Math.round(performance.now() - started)
    console.log(recipe.name, value)
    assert.deepEqual(value, {
      ok: true,
      form: recipe.label,
      fields: recipe.fields,
    })
    assert.equal(p.url(), url)
    assert.equal(await p.locator('#modal-overlay:visible').count(), 0)
    if (recipe.scoped)
      assert.equal((await invoke(recipe.name, { column: 'missing' })).ok, false)
    await p.evaluate((href) => {
      const a = [...document.links].find(
        (a) =>
          a.href === href &&
          a.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }) &&
          a.getClientRects().length,
      )
      a.after(a.cloneNode(true))
    }, link.href)
    assert.equal(
      (await p.evaluate(formLinks)).filter((l) => l.href === link.href).length,
      2,
    )
    assert.equal((await invoke(recipe.name, input)).ok, false)
    await p.evaluate((href) => {
      const a = [...document.links].find(
        (a) =>
          a.href === href &&
          a.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }) &&
          a.getClientRects().length,
      )
      a.nextElementSibling.remove()
      a.href = 'https://invalid.example/'
    }, link.href)
    assert.equal((await invoke(recipe.name, input)).ok, false)
    await p.close()
    const independent = await screen(app, recipe.board)
    const actual = await observe(
      independent.p,
      (await independent.p.evaluate(formLinks)).find(
        (l) => l.label === recipe.label,
      ),
    )
    assert.deepEqual(value.fields, actual)
    assert.equal((await independent.invoke(recipe.name, input)).ok, false)
    await independent.p.close()
    results.push({
      name: recipe.name,
      labels: value.fields.length,
      ms,
      negativeChecks: [
        'signed out',
        'duplicate link',
        'changed origin',
        'open modal',
        ...(recipe.scoped ? ['unknown column'] : []),
      ],
    })
  }
  assert.equal(start, app.records())
  const report = {
    kind: 'WebMCP browser verification',
    revision: profile.revision,
    baseline: baseline.digest,
    candidate: candidate.digest,
    folder: dir,
    results,
    unchanged: ['tasks', 'projects'],
    activated: false,
  }
  write('verification', report)
  writeFileSync(
    'reports/form-review.json',
    JSON.stringify(report, null, 2) + '\n',
  )
  if (process.argv.includes('--interactive')) {
    const interactions = []
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    for (const board of [false, true]) {
      const { p, invoke, tools } = await screen(app, board)
      console.log(
        'Current controls',
        (await p.evaluate(formLinks)).map((l) => [l.label, l.context]),
        [...tools.keys()],
      )
      while (true) {
        const line = await rl.question('Invocation or next: ')
        if (line === 'next') break
        try {
          const [name, args] = JSON.parse(line)
          const recipe = recipes.find((r) => r.name === name)
          assert(recipe, 'Only candidate forms')
          const output = await invoke(name, args)
          console.log(output)
          interactions.push({
            name,
            board,
            ok: output.ok,
            fieldsMatch:
              JSON.stringify(output.fields) === JSON.stringify(recipe.fields),
          })
        } catch (e) {
          console.log(e.message)
        }
      }
      await p.close()
    }
    rl.close()
    assert.equal(start, app.records())
    const record = {
      candidate: candidate.digest,
      source: 'Interactive WebMCP session',
      interactions,
      unchanged: ['tasks', 'projects'],
    }
    write('session', record)
    writeFileSync(
      'reports/form-session.json',
      JSON.stringify(record, null, 2) + '\n',
    )
  }
  console.log('Unchanged tasks and projects')
} finally {
  runner?.child.kill()
  await browser.close()
}
