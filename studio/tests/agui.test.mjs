import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'

const tmp = mkdtempSync('runs/agui-')
let server, origin, state
before(async () => {
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const port = socket.address().port
  socket.close()
  origin = 'http://127.0.0.1:' + port
  server = spawn(process.execPath, ['server/server.mjs'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: {
      ...process.env,
      OAW_PORT: String(port),
      OAW_PROJECT: 'projects/kanboard.json',
      OAW_ADMIN_SETTINGS: tmp + '/settings.json',
      OAW_BUDGET_DB: tmp + '/budget.sqlite',
    },
  })
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Studio failed to start')
    }),
  ])
  state = await (await fetch(origin + '/api/state')).json()
})
after(async () => {
  if (server?.exitCode === null) {
    server.kill()
    await once(server, 'exit')
  }
  rmSync(tmp, { recursive: true, force: true })
})
async function ask(content) {
  const response = await fetch(origin + '/api/agent', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({
      threadId: crypto.randomUUID(),
      runId: crypto.randomUUID(),
      state: {},
      messages: [{ id: 'question', role: 'user', content }],
      tools: [],
      context: [],
      forwardedProps: {},
    }),
  })
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /text\/event-stream/)
  const chunks = []
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream()))
    chunks.push(chunk)
  assert(chunks.length > 1)
  const events = chunks
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => JSON.parse(line.slice(5)))
  assert.equal(events[0].type, 'RUN_STARTED')
  assert.equal(events[1].type, 'STATE_SNAPSHOT')
  assert.equal(events[1].snapshot.digest, state.digest)
  assert.equal(events.at(-1).type, 'RUN_FINISHED')
  return events
}
test('AG-UI streams matched evidence steps, tool calls and text chunks', async () => {
  const events = await ask('Portfolio totals')
  const of = (type) => events.filter((e) => e.type === type)
  assert.deepEqual(
    of('STEP_STARTED').map((e) => e.stepName),
    of('STEP_FINISHED').map((e) => e.stepName),
  )
  assert.equal(of('STEP_STARTED').length, 6)
  const results = {}
  for (const start of of('TOOL_CALL_START')) {
    const calls = events.filter((e) => e.toolCallId === start.toolCallId)
    assert.deepEqual(
      calls.map((e) => e.type),
      [
        'TOOL_CALL_START',
        'TOOL_CALL_ARGS',
        'TOOL_CALL_END',
        'TOOL_CALL_RESULT',
      ],
    )
    if (start.toolCallName !== 'fleet')
      assert.equal(JSON.parse(calls[1].delta).digest, state.digest)
    results[start.toolCallName] = JSON.parse(calls.at(-1).content)
  }
  const file = (name) =>
    JSON.parse(readFileSync(state.folder + '/' + name + '.json'))
  assert.equal(
    results.manifest.capabilities.length,
    file('manifest').capabilities.length,
  )
  assert.equal(results.trials.verified, file('trial-report').verified)
  assert.equal(
    results.efficiency.manualSteps,
    file('benchmarks').scenario.manualSteps,
  )
  assert.equal(results.readiness.score, file('readiness').score)
  assert.deepEqual(results.history, state.history)
  assert.deepEqual(
    results.fleet,
    (await (await fetch(origin + '/api/portfolio')).json()).totals,
  )
  assert.equal(of('TEXT_MESSAGE_START').length, 1)
  assert(of('TEXT_MESSAGE_CONTENT').length > 1)
  assert.match(
    of('TEXT_MESSAGE_CONTENT')
      .map((e) => e.delta)
      .join(''),
    /AI can help with \d+ of \d+ jobs/,
  )
  assert.equal(events.at(-2).type, 'TEXT_MESSAGE_END')
})
for (const [question, action] of [
  ['Review release rollback', 'rollback'],
  ['Export remediation pack', 'export'],
]) {
  test(action + ' proposal requires explicit approval', async () => {
    const events = await ask(question)
    const proposal = events
      .filter((e) => e.type === 'STATE_DELTA')
      .flatMap((e) => e.delta)
      .find((d) => d.path === '/proposal').value
    assert.equal(proposal.action, action)
    assert.equal(proposal.digest, state.digest)
    if (action === 'rollback')
      assert(
        state.history.some(
          (v) => !v.active && v.digest === proposal.targetDigest,
        ),
      )
    else assert.equal(proposal.destination, '/api/readiness/remediation.zip')
    assert.equal(
      (await (await fetch(origin + '/api/state')).json()).digest,
      state.digest,
    )
  })
}

test('Concurrent keyless threads keep proposals separate', async () => {
  const [first, second] = await Promise.all([
    ask('Export remediation pack'),
    ask('Readiness gaps'),
  ])
  const proposal = (events) =>
    events
      .flatMap((e) => (e.type === 'STATE_DELTA' ? e.delta : []))
      .find((d) => d.path === '/proposal').value
  assert.equal(proposal(first).action, 'export')
  assert.equal(proposal(second), null)
})
