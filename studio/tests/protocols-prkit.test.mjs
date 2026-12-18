import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import { parse } from 'yaml'
import { validateManifestBundle } from '../../packages/wwaw-webmcp-bridge/index.mjs'
import { sha256 } from '../server/portfolio-store.mjs'
import { auditPublicUrl } from '../server/readiness-engine.mjs'
import { activeDir } from '../server/governance.mjs'

const temp = mkdtempSync('runs/protocols-')
const servers = {},
  children = []
let site
before(async () => {
  for (const name of ['studio', 'flagship']) {
    const socket = createServer().listen(0, '127.0.0.1')
    await once(socket, 'listening')
    const port = String(socket.address().port)
    socket.close()
    const env = {
      ...process.env,
      OAW_PROJECT: 'projects/kanboard.json',
      OAW_PORT: port,
      PILOT_PORT: port,
      OAW_ADMIN_SETTINGS: temp + '/settings.json',
      OAW_BUDGET_DB: temp + '/budget.sqlite',
      OAW_POLICY_DIR: temp + '/policy',
    }
    delete env.PUBLIC_ORIGIN
    delete env.PORT
    const flagship = name === 'flagship'
    if (flagship)
      site = execFileSync(process.execPath, ['challenge/build.mjs'], {
        env,
        encoding: 'utf8',
      }).trim()
    const child = spawn(
      process.execPath,
      flagship ? ['challenge/server.mjs', site] : ['server/server.mjs'],
      { env, stdio: ['ignore', 'pipe', 'inherit'] },
    )
    children.push(child)
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error(name + ' startup failed')
      }),
    ])
    servers[name] = 'http://127.0.0.1:' + port
  }
})
after(async () => {
  for (const child of children)
    if (child.exitCode === null) {
      child.kill()
      await once(child, 'exit')
    }
  for (const path of [temp, site])
    if (path) rmSync(path, { recursive: true, force: true })
})
async function get(url) {
  const response = await fetch(url)
  assert.equal(response.status, 200, url)
  return response.json()
}
const post = (url, body, origin) =>
  fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin ? { origin } : {}),
    },
    body: JSON.stringify(body),
  })
async function rpc(url, method, params = {}) {
  const response = await post(url, { jsonrpc: '2.0', method, id: 1, params })
  assert.equal(response.status, 200)
  const data = await response.json()
  assert.equal(data.jsonrpc, '2.0')
  assert.equal(data.id, 1)
  return data
}
for (const name of ['studio', 'flagship']) {
  test(
    name + ' MCP initialization, six grounded tools, receipts and resources',
    async () => {
      const url = servers[name] + '/mcp'
      const call = (method, params) => rpc(url, method, params)
      assert.deepEqual((await call('initialize')).result, {
        protocolVersion: '2025-03-26',
        serverInfo: { name: 'openagenticweb', version: '1.0.0' },
        capabilities: { tools: {}, resources: {} },
      })
      const ack = await post(url, {
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      })
      assert.equal(ack.status, 202)
      assert.equal(await ack.text(), '')
      assert.equal((await call('tools/list')).result.tools.length, 6)
      const invoke = (name, args) =>
        call('tools/call', { name, arguments: args })
      for (const [tool, args, key] of [
        ['fleet_overview', {}, 'totals'],
        ['inspect_application', { application: 'kanboard' }, 'workflows'],
        ['get_policy_matrix', { application: 'datasette' }, 'matrix'],
        ['get_drift_repair_evidence', {}, 'repairDiff'],
        ['generate_pr_ci_bundle', { application: 'retailcheck' }, 'workflow'],
      ]) {
        const { result } = await invoke(tool, args)
        assert.equal(result.isError, false)
        assert.ok(result.structuredContent[key])
        assert.deepEqual(
          JSON.parse(result.content[0].text),
          result.structuredContent,
        )
        assert.equal(
          result._meta.receipt.sha256,
          sha256(result.content[0].text),
        )
      }
      if (process.env.OAW_PUBLIC_AUDIT_FIXTURE) {
        const { result } = await invoke('audit_url_readiness', {
          url: process.env.OAW_PUBLIC_AUDIT_FIXTURE,
        })
        assert.equal(result.isError, false)
        assert.ok(
          result.structuredContent.score >= 0 &&
            result.structuredContent.score <= 100,
        )
      }
      assert.equal(
        (await invoke('audit_url_readiness', { url: 'https://127.0.0.1/' }))
          .result.isError,
        true,
      )
      for (const [tool, args] of [
        ['missing', {}],
        ['fleet_overview', { extra: true }],
        ['inspect_application', {}],
        ['inspect_application', { application: '../runs' }],
        ['audit_url_readiness', { url: 3 }],
      ]) {
        assert.equal((await invoke(tool, args)).error.code, -32602)
      }
      const { resources } = (await call('resources/list')).result
      assert.equal(resources.length, 6)
      for (const { uri } of resources) {
        const { contents } = (await call('resources/read', { uri })).result
        assert.equal(contents[0].uri, uri)
        assert.ok(JSON.parse(contents[0].text))
      }
      assert.equal(
        (await call('resources/read', { uri: 'file:///etc/passwd' })).error
          .code,
        -32002,
      )
      assert.equal((await post(url, {}, 'https://example.org')).status, 403)
      assert.equal((await fetch(url)).status, 405)
      if (name === 'flagship')
        assert.equal(
          (
            await fetch(url, {
              method: 'OPTIONS',
              headers: { origin: servers[name] },
            })
          ).status,
          204,
        )
    },
  )
  test(name + ' A2A task round trip and OpenAPI discovery', async () => {
    const base = servers[name],
      url = base + '/a2a'
    const card = await get(base + '/.well-known/agent-card.json')
    assert.equal(card.url, url)
    assert.deepEqual((await rpc(url, 'agent/card')).result, card)
    const { result: task } = await rpc(url, 'tasks/send', {
      id: 'review',
      message: {
        role: 'user',
        parts: [{ type: 'text', text: 'Show fleet coverage' }],
      },
    })
    assert.equal(task.status.state, 'completed')
    assert.equal(task.artifacts[0].parts[1].data.totals.apps, 3)
    assert.deepEqual(
      (await rpc(url, 'tasks/get', { id: task.id })).result,
      task,
    )
    assert.equal(
      (await rpc(url, 'tasks/get', { id: 'missing' })).error.code,
      -32001,
    )
    const { result: inspection } = await rpc(url, 'tasks/send', {
      message: {
        role: 'user',
        parts: [
          {
            type: 'data',
            data: {
              name: 'inspect_application',
              arguments: { application: 'kanboard' },
            },
          },
        ],
      },
    })
    assert.equal(
      inspection.artifacts[0].parts[1].data.governance.rbac,
      'denial verified',
    )
    const spec = await get(base + '/openapi.json')
    assert.equal(spec.openapi, '3.1.0')
    for (const path of ['/mcp', '/a2a'])
      assert.ok(spec.paths[path].post.responses[200])
    if (name === 'studio') {
      for (const path of [
        'portfolio',
        'policy',
        'readiness',
        'drift',
        'pr-kit',
      ])
        assert.ok(spec.paths['/api/' + path].get)
      const readiness = await get(base + '/api/readiness')
      assert.equal(
        JSON.parse(readiness.remediation['agent-card.starter.json']).url,
        url,
      )
      const protocols = await get(base + '/api/protocols')
      assert.equal(protocols.mcp.toolCount, 6)
      assert.equal(
        protocols.configs.cursor.mcpServers.openagenticweb.url,
        base + '/mcp',
      )
      assert.equal(protocols.a2a.url, url)
      const manifest = await get(protocols.wwaw)
      validateManifestBundle({
        manifest,
        links: await get(base + '/links.json'),
        network: await get(new URL(manifest.networks[0].hocon, protocols.wwaw)),
      })
      assert.deepEqual(
        manifest.actions.agentTools,
        protocols.mcp.tools.map((t) => t.name),
      )
    } else
      assert.equal(
        (await auditPublicUrl(base + '/', { allowLoopback: true })).score,
        100,
      )
  })
}
test('preflight rejects unsafe repositories, streams checks and refuses live start', async () => {
  const base = servers.studio + '/api/onboard/'
  const preflight = (repo) =>
    base + 'preflight?repo=' + encodeURIComponent(repo)
  assert.equal(
    (await get(preflight('https://github.com/example/demo'))).local,
    false,
  )
  for (const [key, stack] of [
    ['kanboard', 'php'],
    ['datasette', 'python'],
    ['retail-checkout-system', 'node'],
  ]) {
    const result = await get(preflight(key))
    assert.equal(result.stack, stack)
    assert.ok(result.license)
    assert.equal(result.costCeilingUsd, result.budget.remainingUsd)
  }
  for (const repo of [
    'file:///tmp/repo',
    'http://localhost',
    'https://192.168.1.1/a/b',
    'https://github.com@evil.com/a/b',
    '../sources/kanboard',
  ])
    assert.equal((await fetch(preflight(repo))).status, 400)
  const body = { repo: 'kanboard', approved: true, maxUsd: 1 }
  const stream = await post(base + 'dry-run', body, servers.studio)
  assert.equal(stream.headers.get('content-type'), 'text/event-stream')
  const stages = (await stream.text())
    .trim()
    .split('\n\n')
    .map((s) => JSON.parse(s.split('data: ')[1]))
  assert.deepEqual(
    stages.map((s) => s.stage),
    [
      'Validate repository',
      'Inspect stack & license',
      'Verify Spend Governor ceiling',
      'Evaluate existing release or recipe plan',
      'Ready for approved conversion',
    ],
  )
  assert.equal(stages.at(-1).dryRunCostUsd, 0)
  assert.equal((await post(base + 'start', body, servers.studio)).status, 403)
  const path = temp + '/settings.json'
  const saved = readFileSync(path)
  try {
    writeFileSync(
      path,
      JSON.stringify({
        ...JSON.parse(saved),
        liveInferenceEnabled: true,
        activeDeployment: '',
        budgetCapUsd: 0.25,
      }),
    )
    assert.equal(
      (await post(base + 'start', { ...body, approved: false }, servers.studio))
        .status,
      403,
    )
    assert.equal((await post(base + 'start', body, servers.studio)).status, 402)
  } finally {
    writeFileSync(path, saved)
  }
})
test('PR preview and ZIP bind five artifacts to active patch bytes', async () => {
  const url = servers.studio + '/api/pr-kit'
  const { files, patchSha256 } = await get(url)
  const archive = unzipSync(
    new Uint8Array(await (await fetch(url + '.zip')).arrayBuffer()),
  )
  assert.equal(Object.keys(archive).length, 5)
  for (const [path, bytes] of Object.entries(archive))
    assert.equal(strFromU8(bytes), files[path])
  const dir = activeDir(JSON.parse(readFileSync('projects/kanboard.json')))
  const patch = readFileSync(dir + '/conversion.patch')
  assert.deepEqual(Buffer.from(archive['conversion.patch']), patch)
  assert.equal(patchSha256, sha256(patch))
  assert.ok(files['PR_DESCRIPTION.md'].includes(patchSha256))
  const workflow = parse(files['.github/workflows/openagenticweb-verify.yml'])
  assert.deepEqual(workflow.on, ['pull_request'])
  assert.ok(
    workflow.jobs.verify.steps.some((s) =>
      s.run?.includes('WebMCP.invokeTool'),
    ),
  )
  assert.equal(
    JSON.parse(files['wwaw-starter/agent-manifest.json']).actions.agentTools
      .length,
    11,
  )
  assert.ok(JSON.parse(files['mcp-client-config.json']).codex.includes('/mcp'))
})
