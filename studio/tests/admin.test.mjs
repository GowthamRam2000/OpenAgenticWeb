import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
const dir = mkdtempSync(tmpdir() + '/admin-')
process.env.OAW_ADMIN_SETTINGS = dir + '/settings'
process.env.OAW_BUDGET_DB = dir + '/budget'
delete process.env.OAW_BUDGET_CAP_USD
process.env.PILOT_AZURE_KEY = 'placeholder-secret-key'
const { initAdmin, handleAdmin, passwordPath, getSettings } =
  await import('../server/admin.mjs')
const { reserve, settle } = await import('../server/budget.mjs')
const { responses } = await import('../server/azure.mjs')
initAdmin()
const password = readFileSync(passwordPath, 'utf8').trim()
const authorization =
  'Basic ' + Buffer.from('admin:' + password).toString('base64')
const server = createServer((req, res) => handleAdmin(req, res, origin))
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
after(() => {
  server.close()
  rmSync(dir, { recursive: true })
})
const settings = '/api/admin/settings',
  budget = '/api/admin/budget'
async function api(route, patch, status = 200, from = origin) {
  const r = await fetch(origin + route, {
    headers: {
      authorization,
      origin: from,
      'content-type': 'application/json',
    },
    method: patch ? 'POST' : 'GET',
    body: JSON.stringify(patch),
  })
  assert.equal(r.status, status)
  const text = await r.text()
  for (const secret of [
    password,
    authorization,
    process.env.PILOT_AZURE_KEY,
    'placeholder-bearer',
  ])
    assert(!text.includes(secret))
  return route.startsWith('/api/') ? JSON.parse(text) : text
}
test('Every admin resource requires Basic Auth and owner-only files', async () => {
  for (const path of [passwordPath, process.env.OAW_ADMIN_SETTINGS])
    assert.equal(statSync(path).mode & 0o777, 0o600)
  for (const route of ['/admin', '/admin.js', settings, budget]) {
    for (const headers of [{}, { authorization: 'Basic bad' }]) {
      const result = await fetch(origin + route, { headers })
      assert.equal(result.status, 401)
      assert.match(result.headers.get('www-authenticate'), /^Basic/)
    }
    await api(route)
  }
})
test('Settings persist, reject invalid changes and keep live inference off by default', async () => {
  const initial = await api(settings)
  assert.equal(initial.liveInferenceEnabled, false)
  assert.equal(initial.budgetCapUsd, 8)
  await assert.rejects(responses('test', {}, 'fake'), /disabled/)
  for (const patch of [
    { budgetCapUsd: 10.01 },
    { budgetCapUsd: 0 },
    { budgetCapUsd: '9' },
    { activeDeployment: 'invalid' },
    { deployments: ['invalid'] },
    { liveInferenceEnabled: 'yes' },
    { key: 'placeholder-secret-key' },
  ])
    await api(settings, patch, 400)
  await api(settings, { budgetCapUsd: 2 }, 403, 'https://example.invalid')
  assert.deepEqual(await api(settings), initial)
  await api(settings, { budgetCapUsd: 10, activeDeployment: '' })
  initAdmin()
  assert.equal(getSettings().activeDeployment, '')
  assert.equal((await api(budget)).capUsd, 10)
})
test('Live ledger returns counts and costs without private metadata', async () => {
  await api(settings, { budgetCapUsd: 4, activeDeployment: 'oaw-sol' })
  const id = reserve({
    source: 'trial',
    deployment: 'oaw-sol',
    estimatedInputTokens: 1000000,
    maxOutputTokens: 0,
    meta: { token: 'placeholder-bearer' },
  })
  assert.equal((await api(budget)).reservedUsd, 3)
  settle(id, { inputTokens: 1000000, outputTokens: 0 })
  const b = await api(budget)
  assert.equal(b.remainingUsd, 1)
  assert.equal(b.bySource.trial.totalInputTokens, 1000000)
})

test('Responses uses the selected deployment, releases a 429 and settles actual tokens', async (t) => {
  await api(settings, {
    activeDeployment: 'gpt-6-luna',
    liveInferenceEnabled: true,
  })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(JSON.parse(options.body).model, 'gpt-6-luna')
    assert.equal(options.headers.Authorization, 'Bearer fake')
    if (!calls++) return new Response('', { status: 429 })
    return Response.json({
      output: [],
      usage: {
        input_tokens: 1000,
        input_tokens_details: { cached_tokens: 400 },
        output_tokens: 100,
      },
    })
  })
  const payload = { max_output_tokens: 100, input: 'test' }
  await assert.rejects(responses('assistant', payload, 'Bearer fake'), {
    status: 429,
  })
  const result = await responses('assistant', payload, 'Bearer fake')
  assert.equal(result.costUsd, 0.00296)
  t.mock.restoreAll()
  assert.equal((await api(budget)).failedRequests, 1)
  assert.equal((await api(budget)).reservedUsd, 0)
})
