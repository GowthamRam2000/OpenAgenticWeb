import {
  confirmAction,
  scenario,
  evidence,
  candidates,
  eligible,
} from './site-actions.js'
import { slideSelection } from './telemetry.js'
document.addEventListener('click', slideSelection, true)
document.getElementById('theme').value =
  document.documentElement.dataset.preference
const boot = document.querySelector('#boot')
const apps = await evidence.catch((error) => {
  boot.querySelector('h1').textContent = 'Evidence unavailable'
  boot.querySelector('svg').remove()
  throw error
})
if (new URLSearchParams(location.search).get('loading') !== '1') {
  boot.remove()
  document.querySelector('#workspace').inert = false
}
const shortlist = candidates(apps)
const rows = apps.flatMap((a) => a.workflows)
const sum = (k) => rows.reduce((n, w) => n + w[k], 0)
function add(parent, tag, text) {
  const node = document.createElement(tag)
  if (tag === 'td')
    node.className =
      parent.closest('table').tHead.rows[0].cells[parent.cells.length].className
  node.textContent = text
  parent.append(node)
  return node
}
const el = (id) => document.getElementById(id)
if (Number.isFinite(apps[0]?.siteReadiness))
  el('site-score').textContent = apps[0].siteReadiness + '/100'
el('coverage').textContent =
  rows.filter((w) => w.effect !== 'manual').length + '/' + rows.length
el('verified').textContent = sum('verified') + '/' + sum('goals')
{
  const enabled = rows.filter((w) => w.effect !== 'manual').length
  const reads = shortlist.reduce((n, a) => n + a.workflows.length, 0)
  el('verdict-enabled').textContent = enabled
  el('verdict-total').textContent = rows.length
  el('verdict-manual').textContent =
    rows.length - enabled + ' stay with people.'
  el('beat-holds').textContent =
    sum('verified') +
    ' of ' +
    sum('goals') +
    ' trial runs worked across ' +
    apps.length +
    ' apps.'
  el('beat-move').textContent =
    'A pilot with the ' +
    reads +
    ' reading-only jobs, through Pilot approval.'
}
for (const a of apps) add(el('application'), 'option', a.title)
async function receipts() {
  const list = el('receipts')
  try {
    const r = await fetch('/api/charters', { cache: 'no-store' })
    if (!r.ok) throw Error()
    const entries = await r.json()
    list.replaceChildren()
    if (!entries.length)
      list.append(
        document.querySelector('#empty-charter').content.cloneNode(true),
      )
    for (const row of entries.reverse()) {
      const item = add(
        list,
        'div',
        row.application + ' · ' + row.scope.replaceAll('_', ' '),
      )
      add(item, 'code', row.receiptHash)
    }
  } catch {
    list.textContent = 'Receipts unavailable'
  }
}
receipts()
const pilot = el('pilot-dialog')
el('issue').onclick = () => {
  document.body.append(pilot)
  pilot.showModal()
}
pilot.onclose = () => pilot.remove()
el('cancel').onclick = () => pilot.close()
el('charter-form').onsubmit = async (e) => {
  e.preventDefault()
  const { title: application, digest } = apps.find(
    (a) => a.title === el('application').value,
  )
  const approve = el('approve'),
    error = el('charter-error')
  approve.disabled = true
  error.textContent = ''
  try {
    const r = await fetch('/api/charters', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        application,
        digest,
        scope: el('scope-select').value,
        requestId: crypto.randomUUID(),
      }),
    })
    if (!r.ok || !(await r.json()).receiptHash) throw Error()
    pilot.close()
    await receipts()
  } catch {
    error.textContent = 'Check receipts before retrying.'
  } finally {
    approve.disabled = false
  }
}
function render(list) {
  const body = document.querySelector('#workflows')
  body.replaceChildren()
  for (const { title, workflows } of list) {
    const group = add(add(body, 'tr', ''), 'th', title)
    group.colSpan = 4
    if (!workflows.length)
      add(add(body, 'tr', ''), 'td', 'No candidates').colSpan = 4
    for (const w of workflows) {
      const tr = add(body, 'tr', '')
      add(tr, 'td', w.label)
      add(
        tr,
        'td',
        { manual: 'People only', read: 'Reading', draft: 'Form filling' }[w.effect],
      )
      add(tr, 'td', w.goals ? w.verified + '/' + w.goals : '—')
      const status = eligible(w)
        ? 'Included'
        : w.effect === 'manual'
          ? 'Excluded: people only'
          : w.effect === 'draft'
            ? 'Excluded: form filling'
            : w.goals
              ? 'Excluded: failed run'
              : 'Untried'
      add(tr, 'td', status).classList.toggle('eligible', eligible(w))
    }
  }
}
pilot.remove()
for (const path of ['/mcp', '/a2a']) {
  const link = document.querySelector('#protocols a[href="' + path + '"]')
  link.onclick = async (event) => {
    event.preventDefault()
    const output = el('discovery')
    output.hidden = false
    output.textContent = 'Loading…'
    try {
      const method = path === '/mcp' ? 'tools/list' : 'agent/card'
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }),
      })
      if (!response.ok) throw Error()
      output.textContent = JSON.stringify(await response.json(), null, 2)
    } catch {
      output.textContent = 'Discovery unavailable'
    }
  }
}
function filter(on) {
  el('filter').setAttribute('aria-pressed', on)
  el('all').setAttribute('aria-pressed', !on)
  render(on ? shortlist : apps)
  el('summary').replaceChildren()
  for (const [i, a] of apps.entries()) {
    const ws = on ? shortlist[i].workflows : a.workflows
    if (!ws.length) continue
    const row = add(el('summary'), 'tr', '')
    const count = (k) => ws.reduce((n, w) => n + w[k], 0)
    for (const value of [
      a.title,
      on ? ws.length + '/' + a.workflows.length : a.coverage,
      count('verified') + '/' + count('goals'),
      a.outcome.payloadReductionPct.toFixed(1) + '%',
    ])
      add(row, 'td', value)
    add(
      add(row, 'td', ''),
      'span',
      a.readiness.scope === 'protected'
        ? a.readiness.score + ' · private'
        : a.uplift == null
          ? a.readiness.score + ' current'
          : a.readiness.score + ' current · ' + a.uplift + ' projected',
    ).className = 'uplift'
    add(
      row,
      'td',
      a.governance?.rbac?.length &&
        a.governance.rbac.every(
          (check) => typeof check === 'string' && /denied/i.test(check),
        )
        ? 'Permissions tested'
        : a.governance?.unchanged === true
          ? 'Test data unchanged'
          : 'Not tested',
    )
  }
}
filter(false)
el('all').onclick = () => filter(false)
el('filter').onclick = () => filter(true)
document.querySelector('#download').onclick = () => {
  const link = document.createElement('a')
  link.download = 'pilot-shortlist.json'
  link.href = URL.createObjectURL(
    new Blob(
      [
        JSON.stringify(
          {
            scope: 'Test reads only',
            releases: shortlist.map((s, i) => ({
              ...s,
              digest: apps[i].digest,
            })),
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    ),
  )
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
for (const [index, { title, workflows }] of shortlist.entries()) {
  const line = add(document.querySelector('#scope'), 'div', '')
  add(line, 'dt', title)
  add(line, 'dd', workflows.length + ' of ' + apps[index].workflows.length)
}
const answer = document.querySelector('#answer')
const send = document.querySelector('#ns-send')
const input = document.querySelector('#ns-input')
function lookup(question) {
  const q = question.toLowerCase()
  const selected = apps.filter((a) => q.includes(a.title.toLowerCase()))
  const pool = selected.length ? selected : apps
  const type = /manual|person|people|human/.test(q)
    ? 'manual'
    : /draft/.test(q)
      ? 'draft'
      : /candidate|shortlist|read|pilot/.test(q)
        ? 'candidate'
        : /verified|passed/.test(q)
          ? 'verified'
          : null
  if (/digest|integrity|provenance|peer/.test(q))
    return 'Peer audits require approval in Network permissions.'
  if (/readiness|remediat|discover/.test(q))
    return pool
      .map(
        (a) =>
          a.title +
          ' · ' +
          a.readiness.score +
          '/100\n' +
          a.readiness.actions.join('\n'),
      )
      .join('\n\n')
  if (/outcome|benchmark|payload|baseline/.test(q))
    return pool
      .map(
        (a) =>
          a.title +
          ' · ' +
          a.outcome.payloadReductionPct.toFixed(1) +
          '% less payload · ' +
          (a.baseline ? 'Verified tasks +' + a.baseline.change : 'No baseline'),
      )
      .join('\n')
  if (!type)
    return pool
      .map(
        (a) =>
          a.title +
          ' · Coverage ' +
          a.coverage +
          ' · Verified ' +
          a.verified +
          '/' +
          a.attempted,
      )
      .join('\n')
  const result =
    type === 'candidate'
      ? candidates(pool)
      : pool.map((a) => ({
          ...a,
          workflows: a.workflows.filter((w) =>
            type === 'verified'
              ? w.goals && w.goals === w.verified
              : w.effect === type,
          ),
        }))
  return result
    .map(
      (a) =>
        a.title +
        ' (' +
        a.workflows.length +
        ')\n' +
        a.workflows.map((w) => w.label).join('\n'),
    )
    .join('\n\n')
}
import { lab, showLoader } from './lab.js'
let engine
try {
  const { Engine } = await import('./runtime/index.js')
  engine = new Engine({ originUrl: location.origin })
  await engine.loadTop()
  engine.onActionConfirm = confirmAction
  engine.onConsent = async (info) =>
    confirm('Contact ' + info.peerOrigin + '?\n' + info.requestText)
      ? 'allow'
      : 'decline'
  lab(engine)
  if (!engine.publisherFundedLLM) throw Error('Invalid routing')
} catch {
  engine = null
}
send.disabled = false
document.querySelector('#ask').onsubmit = async (event) => {
  event.preventDefault()
  const q = input.value.trim()
  if (!q || send.disabled) return
  send.disabled = true
  input.value = ''
  const entry = document.createElement('article')
  answer.prepend(entry)
  add(entry, 'h3', q)
  const result = add(entry, 'div', '')
  showLoader(result, 'Checking evidence')
  if (answer.children.length > 6) answer.lastElementChild.remove()
  try {
    if (!engine) throw Error()
    const text = await engine.run(q)
    if (!text) throw Error()
    result.textContent = text
    await receipts()
  } catch {
    result.replaceChildren()
    add(result, 'strong', 'Local results')
    add(result, 'div', lookup(q))
  } finally {
    send.disabled = false
    input.focus()
  }
}
document.querySelector('#estimate').onsubmit = (event) => {
  event.preventDefault()
  const volume = document.querySelector('#volume').valueAsNumber,
    hourlyRate = document.querySelector('#rate').valueAsNumber
  const output = document.querySelector('#projection')
  output.replaceChildren()
  const enabled = rows.filter((w) => w.effect !== 'manual').length
  if (enabled)
    add(
      output,
      'p',
      'Estimated token reduction · ' +
        Math.round(
          (apps.reduce((sum, a) => sum + a.outcome.bytesSaved, 0) * volume) /
            (4 * enabled),
        ).toLocaleString(),
    )
  for (const { title, measured, illustrativeTimeValue } of scenario(apps, {
    volume,
    hourlyRate,
  })) {
    add(
      output,
      'p',
      title +
        ' · Measured ' +
        measured.manualMs.toFixed(1) +
        ' ms manual, ' +
        measured.agentMs.toFixed(1) +
        ' ms assisted · Estimated time value $' +
        illustrativeTimeValue.toFixed(2),
    )
  }
}
