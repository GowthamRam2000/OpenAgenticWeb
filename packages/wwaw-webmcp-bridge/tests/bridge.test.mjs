import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import {
  createBridge,
  generateWWAWArtifacts,
  validateManifestBundle,
} from '../index.mjs'
const origin = 'https://example.org'
const cap = {
  name: 'lookup',
  description: 'Look up a record',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'integer' } },
    required: ['id'],
    additionalProperties: false,
  },
  execute: (args) => args.id,
}
const config = { origin, capabilities: [cap] }
test('WebMCP and WWAW share validation, request binding and telemetry', async () => {
  let web, action, event
  const events = new EventTarget()
  events.oninteraction = null
  events.addEventListener('oaw:interaction', (e) => (event = e.detail))
  createBridge([cap], {
    origin,
    events,
    modelContext: { registerTool: (t) => (web = t) },
    actions: { register: (t) => (action = t) },
  })
  assert.equal(web.execute, action.execute)
  const { result, receipt } = await action.execute(
    { id: 3 },
    { requestId: 'request' },
  )
  assert.equal(result, 3)
  assert.deepEqual(event, receipt)
  assert.deepEqual(receipt, {
    requestId: 'request',
    origin,
    action: 'lookup',
    effect: 'read',
    status: 'ok',
    ms: receipt.ms,
  })
  for (const bad of [null, [], {}, { id: '1' }, { id: 1, x: 2 }])
    await assert.rejects(web.execute(bad))
  assert.equal(event.status, 'rejected')
})
test('writes require explicit approval of an isolated argument snapshot', async () => {
  const write = {
    ...cap,
    effect: 'write-confirm',
    destination: origin + '/records',
  }
  for (const confirmWrite of [undefined, () => false, () => 'yes'])
    await assert.rejects(
      createBridge([write], { confirmWrite }).get(cap.name).execute({ id: 2 }),
    )
  const input = { id: 2 }
  const call = createBridge([write], {
    confirmWrite: async (review) => {
      assert.equal(review.destination, write.destination)
      assert.deepEqual(review.arguments, input)
      review.arguments.id = 8
      return true
    },
  })
    .get(cap.name)
    .execute(input)
  input.id = 5
  assert.equal((await call).result, 2)
})
test('generated profile and discovery files', () => {
  const files = generateWWAWArtifacts(config)
  for (const path of [
    'agent-manifest.json',
    'links.json',
    'website.network.json',
    '.well-known/nsdeploy.json',
    '.well-known/agent-card.json',
    'llms.txt',
    'site-actions.js',
  ])
    assert(files[path])
})
test('reject invalid front, duplicate, missing tool, environment and policy', () => {
  for (const change of [
    (b) => (b.manifest.networks[0].front_man = 'missing'),
    (b) => b.network.tools.push(b.network.tools[0]),
    (b) => b.network.tools[0].tools.push('missing'),
    (b) => (b.network.model = '${KEY}'),
    (b) => (b.manifest.peer_policy.mode = 'unknown'),
  ]) {
    const f = generateWWAWArtifacts(config)
    const b = {
      manifest: f['agent-manifest.json'],
      links: f['links.json'],
      network: f['website.network.json'],
    }
    change(b)
    assert.throws(() => validateManifestBundle(b))
  }
})
test('CLI emit and check', (t) => {
  const dir = mkdtempSync(tmpdir() + '/wwaw-')
  t.after(() => rmSync(dir, { recursive: true }))
  const run = (...args) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../cli.mjs', import.meta.url)), ...args],
      { stdio: 'pipe' },
    )
  writeFileSync(dir + '/input.json', JSON.stringify(config))
  run('emit', dir + '/input.json', '--out', dir)
  run('check', dir)
  writeFileSync(dir + '/links.json', '{}')
  assert.throws(() => run('check', dir))
})

test('irreversible actions use the WWAW plan and require independent WebMCP approval', async () => {
  let action
  let calls = 0
  const item = {
    ...cap,
    irreversible: true,
    effect: 'write',
    destination: origin + '/records',
    execute: () => ++calls,
  }
  const files = generateWWAWArtifacts({ origin, capabilities: [item] })
  assert.deepEqual(files['agent-manifest.json'].actions.effects, {
    irreversible: [item.name],
  })
  const tools = createBridge([item], {
    actions: { register: (tool) => (action = tool) },
    confirmWrite: () => false,
  })
  assert.equal(action.effect, 'irreversible')
  assert.deepEqual(await tools.get(item.name).execute({ id: 1 }), {
    ok: false,
    status: 'declined',
  })
  assert.equal(calls, 0)
})
