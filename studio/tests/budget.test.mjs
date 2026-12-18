import test, { after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
const dir = mkdtempSync(tmpdir() + '/budget-')
process.env.OAW_ADMIN_SETTINGS = dir + '/settings'
const { reserve, settle, release, getSummary, BudgetExceededError } =
  await import('../server/budget.mjs')
const { metered } = await import('../server/azure.mjs')
const cwd = fileURLToPath(new URL('../../benchmark/sol/', import.meta.url))
let index = 0
beforeEach(() => {
  process.env.OAW_BUDGET_DB = dir + '/' + index++
  delete process.env.OAW_BUDGET_CAP_USD
})
after(() => rmSync(dir, { recursive: true }))
const py = (code) =>
  JSON.parse(
    execFileSync(
      'python3',
      ['-c', 'import budget,json; print(json.dumps(' + code + '))'],
      { cwd },
    ),
  )
const request = {
  source: 'node',
  deployment: 'oaw-sol',
  estimatedInputTokens: 1000000,
  maxOutputTokens: 100000,
}
test('Both runtimes settle each other’s reservations with exact cached rates', () => {
  const id = reserve(request)
  assert.equal(py('budget.getSummary()').reservedUsd, 4.5)
  assert.equal(
    py(
      "budget.settle('" +
        id +
        "',inputTokens=1000,cachedInputTokens=400,outputTokens=100)",
    ),
    0.0036,
  )
  const other = py(
    "budget.reserve('python','DeepSeek-V4.1-Flash-1017',1000,100)",
  )
  assert.equal(
    settle(other, {
      inputTokens: 1000,
      cachedInputTokens: 400,
      outputTokens: 100,
    }),
    0.00066,
  )
  assert.throws(() => settle(other, { inputTokens: 1, outputTokens: 0 }))
  const summary = getSummary()
  assert.equal(summary.spentUsd, 0.00426)
  assert.equal(summary.totalCachedTokens, 800)
  assert.equal(summary.totalRequests, 2)
  assert.deepEqual(
    JSON.parse(JSON.stringify(summary)),
    py('budget.getSummary()'),
  )
})
test('Active and settled amounts block overspend, release is idempotent', () => {
  const id = reserve(request)
  const denied = (e) =>
    e instanceof BudgetExceededError &&
    e.code === 'BUDGET_EXCEEDED' &&
    e.status === 402
  assert.throws(() => reserve(request), denied)
  assert.equal(release(id), 1)
  assert.equal(release(id), 0)
  settle(reserve(request), { inputTokens: 1000000, outputTokens: 100000 })
  assert.throws(() => reserve(request), denied)
  assert.throws(() => reserve({ ...request, maxOutputTokens: -1 }))
})
test('Stale reservations expire after thirty minutes', () => {
  const id = reserve(request)
  const db = new DatabaseSync(process.env.OAW_BUDGET_DB)
  db.prepare('UPDATE reservations SET createdAt=? WHERE id=?').run(
    Date.now() - 1801000,
    id,
  )
  db.close()
  assert.equal(py('budget.getSummary()').reservedUsd, 0)
  reserve(request)
  assert.equal(getSummary().reservedUsd, 4.5)
})
test('Both runtimes clamp to $10 and apply fallback rates', () => {
  process.env.OAW_BUDGET_CAP_USD = '100'
  assert.equal(getSummary().capUsd, 10)
  assert.equal(py('budget.getSummary()').capUsd, 10)
  reserve({ ...request, deployment: 'unknown', maxOutputTokens: 200000 })
  assert.equal(getSummary().remainingUsd, 0)
  assert.throws(() => reserve(request), BudgetExceededError)
})
test('Concurrent Python and Node reservations cannot both consume the same funds', async () => {
  const code = `import budget
try:
 budget.reserve('worker','oaw-sol',1000000,100000)
 print(1)
except budget.BudgetExceededError:
 print(0)`
  const child = promisify(execFile)('python3', ['-c', code], { cwd })
  const node = promisify(execFile)(process.execPath, [
    '--input-type=module',
    '-e',
    `import {reserve,BudgetExceededError} from '${new URL('../server/budget.mjs', import.meta.url)}';try{reserve(${JSON.stringify(request)});console.log(1)}catch(e){if(!(e instanceof BudgetExceededError))throw e;console.log(0)}`,
  ])
  const results = await Promise.all([child, node])
  assert.equal(
    results.reduce((n, r) => n + Number(r.stdout), 0),
    1,
  )
  assert.equal(getSummary().reservedUsd, 4.5)
})
test('Transport errors release funds and missing usage charges the full estimate', async () => {
  const payload = { model: 'oaw-sol', max_output_tokens: 100 }
  await assert.rejects(
    metered('mock', payload, () => {
      throw Error()
    }),
  )
  assert.equal(getSummary().reservedUsd, 0)
  let held
  await metered('mock', payload, () => {
    held = getSummary().reservedUsd
  })
  assert.ok(held > 0)
  assert.equal(getSummary().spentUsd, held)
})

test('Relay releases throttled attempts and settles the completed SSE response', () => {
  execFileSync(
    'python3',
    [
      '-c',
      String.raw`
import http.client, json, os, tempfile
from pathlib import Path
from unittest.mock import patch, MagicMock
import paced, budget
config=Path('azure.toml').read_text()
with tempfile.TemporaryDirectory() as tmp:
    os.chdir(tmp)
    Path('azure.toml').write_text(config)
    Path('results').mkdir()
    Path('private').mkdir()
    limited=MagicMock(status=429)
    limited.read.return_value=b''
    limited.getheader.return_value='1'
    done=MagicMock(status=200)
    done.getheader.return_value='text/event-stream'
    done.read.return_value=b'data: {"type":"response.completed","response":{"usage":{"input_tokens":1000,"input_tokens_details":{"cached_tokens":400},"output_tokens":100}}}\n\n'
    with patch('paced.subprocess.check_output',return_value='fake'), patch('paced.time.sleep'), patch('paced.http.client.HTTPSConnection') as upstream:
        upstream.return_value.getresponse.side_effect=[limited,done]
        server,env=paced.start('test')
        try:
            def post():
                conn=http.client.HTTPConnection('127.0.0.1',server.server_port,timeout=5)
                conn.request('POST','/v1/responses',b'{"model":"oaw-sol"}',{'Authorization':'Bearer '+env['OAW_LOCAL_KEY']})
                result=conn.getresponse()
                result.read()
                conn.close()
                return result.status
            assert post()==200
            os.environ['OAW_BUDGET_CAP_USD']='0'
            assert post()==402
            assert upstream.call_count==2
        finally:
            server.shutdown()
            server.server_close()
`,
    ],
    { cwd },
  )
  const summary = getSummary()
  assert.equal(summary.spentUsd, 0.0036)
  assert.equal(summary.reservedUsd, 0)
  assert.deepEqual(
    summary.recentEntries.map((r) => r.state),
    ['settled', 'released'],
  )
})

test('Trial reports preserve usage and cost without changing existing event fields', async () => {
  process.env.OAW_LEDGER = dir + '/outcomes.sqlite'
  const { record, report } = await import('../server/ledger.mjs')
  const state = {
    digest: 'test',
    capabilities: [{ name: 'read', label: 'Read', effect: 'read' }],
  }
  const usage = { inputTokens: 1000, cachedInputTokens: 400, outputTokens: 100 }
  record(
    state,
    {
      id: crypto.randomUUID(),
      name: 'read',
      ms: 10,
      status: 'verified',
      units: 1,
      usage,
      costUsd: 0.0036,
    },
    'goal',
    'trial',
  )
  const result = report(state)
  assert.equal(result.agent.verified, 1)
  assert.deepEqual(result.events[0].usage, usage)
  assert.equal(result.events[0].costUsd, 0.0036)
})
