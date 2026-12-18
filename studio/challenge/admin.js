document.querySelector('#theme').value =
  document.documentElement.dataset.preference
const el = (s) => document.querySelector(s)
const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 8,
})
const deployment = el('#deployment'),
  live = el('#live'),
  cap = el('#cap'),
  notice = el('output')
async function api(route, data) {
  const result = await fetch(
    '/api/admin/' + route,
    data
      ? {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(data),
        }
      : {},
  )
  if (!result.ok) throw Error('Request failed')
  return result.json()
}
async function refresh() {
  try {
    const b = await api('budget')
    for (const field of ['spent', 'reserved', 'remaining'])
      el('#' + field).textContent = money.format(b[field + 'Usd'])
    el('#errors').textContent = b.failedRequests.toLocaleString()
    el('#requests').textContent = b.totalRequests.toLocaleString()
    const rows = el('tbody')
    rows.replaceChildren()
    for (const [source, v] of Object.entries(b.bySource)) {
      const row = rows.insertRow()
      for (const value of [
        source,
        v.totalRequests,
        v.totalInputTokens,
        v.totalCachedTokens,
        v.totalOutputTokens,
        money.format(v.spentUsd),
      ])
        row.insertCell().textContent = value.toLocaleString()
    }
    if (!rows.rows.length) {
      const cell = rows.insertRow().insertCell()
      cell.colSpan = 6
      cell.textContent = 'No requests yet.'
    }
    el('#limit').textContent =
      'Studio and the pilot share this limit. Current limit ' +
      money.format(b.capUsd) +
      '. Maximum $10.00.'
  } catch {
    notice.value = 'Ledger unavailable.'
  }
}
function toggle() {
  live.disabled = !deployment.value
  if (live.disabled) live.checked = false
}
deployment.onchange = toggle
el('#refresh').onclick = refresh
el('form').onsubmit = async (event) => {
  event.preventDefault()
  try {
    await api('settings', {
      activeDeployment: deployment.value,
      liveInferenceEnabled: live.checked,
      budgetCapUsd: cap.valueAsNumber,
    })
    notice.value = 'Saved'
    await refresh()
  } catch {
    notice.value = 'Could not save settings.'
  }
}
try {
  const s = await api('settings')
  deployment.add(new Option('Saved evidence only', ''))
  for (const name of s.deployments) deployment.add(new Option(name, name))
  deployment.value = s.activeDeployment
  live.checked = s.liveInferenceEnabled
  cap.value = s.budgetCapUsd
  toggle()
  el('form button').disabled = false
  await refresh()
} catch {
  notice.value = 'Settings unavailable.'
}
