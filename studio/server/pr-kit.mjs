import { readFileSync } from 'node:fs'
import { zipSync } from 'fflate'
import { generateWWAWArtifacts } from '../../packages/wwaw-webmcp-bridge/index.mjs'
import { payloadBytes } from './governance.mjs'
import { verifiedPatch } from './portfolio-store.mjs'

const template = readFileSync(new URL('./verify.yml', import.meta.url), 'utf8')
export function configs(origin) {
  const url = origin + '/mcp'
  return {
    claudeDesktop: {
      mcpServers: {
        openagenticweb: { command: 'npx', args: ['-y', 'mcp-remote', url] },
      },
    },
    cursor: { mcpServers: { openagenticweb: { url } } },
    codex: '[mcp_servers.openagenticweb]\nurl = "' + url + '"\n',
  }
}
export function artifacts(app, origin) {
  const capabilities = app.workflows.filter((c) =>
    app.policy.matrix.some(
      (row) => row.name === c.name && row.tier === c.effect,
    ),
  )
  return generateWWAWArtifacts({
    name: 'verified_workflows',
    brand: app.manifest.title,
    origin,
    capabilities,
  })
}
// Pointer to a repair, not a repair: no model is called here. The repair runner is
// model-backed and spends budget, so it only runs after an owner approves it.
export function repairStub({ application, tools = [], patchSha256 }) {
  return {
    status: 'proposed',
    approval: 'required',
    model: 'not called',
    application,
    tools,
    patchSha256,
    summary:
      'A repair regenerates the failing tool selectors against the changed markup and reruns every release check before it can replace the active patch.',
    steps: [
      'Owner approves a repair for ' +
        (tools.length ? tools.join(', ') : 'the failing job') +
        ' in Studio under the budget cap.',
      'Studio starts a model-backed repair for this change and records cost in the budget ledger. Today the runner (`node server/drift.mjs --repair`) covers the saved RetailCheck change only; other applications need a per-change repair runner first.',
      'The repaired patch ships only if the release check passes with the same evidence as before; otherwise the tool stays off.',
    ],
  }
}
export function failureSummary({
  application,
  job,
  tools,
  error,
  patchSha256,
}) {
  const repair = repairStub({ application, tools, patchSha256 })
  const text = [
    'Failing job: ' + job,
    tools.length
      ? 'Broken tools: ' + tools.map((t) => '`' + t + '`').join(', ')
      : 'No single tool named; the release check failed: ' +
        (error ?? 'unknown'),
    'Patch SHA-256: ' + patchSha256,
    '### Proposed repair (' + repair.status + ', ' + repair.approval + ')',
    repair.summary,
    repair.steps.map((s) => '- ' + s).join('\n'),
  ].join('\n\n')
  return { repair, text }
}
export function preview(app) {
  const { governance: g, benchmarks: b, manifest } = app
  const bytes = payloadBytes(b)
  const tool = app.workflows.find((c) => c.effect === 'read')
  const yaml = (value) => "'" + value.replaceAll("'", "''") + "'"
  const repair = repairStub({
    application: app.application,
    tools: [tool.name],
    patchSha256: g.digest,
  })
  const workflow = template
    .replaceAll('__DIGEST__', g.digest)
    .replace('__REPAIR__', () => yaml(JSON.stringify(repair)))
    .replace('__TOOL__', yaml(tool.name))
    .replace('__INPUT__', () => yaml(JSON.stringify(tool.example ?? {})))
  const description =
    [
      '# ' + g.title + ' · WebMCP conversion',
      'Review ' +
        g.active.enabled +
        ' verified workflows on revision ' +
        g.revision +
        '. Manual actions stay with people.',
      'Patch SHA-256: ' + g.digest,
      'Workflow | Effect | Access\n--- | --- | ---\n' +
        manifest.capabilities
          .map((c) => [c.name, c.effect, c.access].join(' | '))
          .join('\n'),
      'RBAC: ' +
        g.rbac +
        '. Browser checks passed: ' +
        g.browserChecksPassed +
        '.',
      g.negativeChecks.map((s) => '- ' + s).join('\n') ||
        'No recorded negative checks.',
      bytes
        ? 'HTML → WebMCP: ' +
          bytes.raw +
          ' → ' +
          bytes.structured +
          ' bytes (' +
          b.payloadReductionPct.toFixed(2) +
          '% reduction).'
        : 'No payload measurement.',
      b?.scenario
        ? 'Scenario: ' +
          b.scenario.manualSteps +
          ' manual steps → ' +
          b.scenario.agentSteps +
          ' agent steps.'
        : 'No scenario measurement.',
      '## Human sign-off',
      '- [ ] Check revision and patch digest, apply conversion.patch and retain it at repository root.\n- [ ] Set OAW_PREVIEW_URL to the PR HTTPS fixture exposing ' +
        tool.name +
        ' and OAW_MCP_URL to the audit server /mcp. Use test data only.\n- [ ] Review access, draft boundaries, WWAW network and router configuration.\n- [ ] Confirm Chrome, drift and readiness checks and rehearse rollback.\n- [ ] If verify fails, read the job summary and the openagenticweb-drift-failure artifact; approve a repair in Studio or leave the tool off.',
    ].join('\n\n') + '\n'
  return { patchSha256: g.digest, description, workflow }
}
export function kit(app, origin) {
  const { description, workflow, patchSha256 } = preview(app)
  const patch = verifiedPatch(app)
  const files = {
    'conversion.patch': patch.toString(),
    'PR_DESCRIPTION.md': description,
    '.github/workflows/openagenticweb-verify.yml': workflow,
    'mcp-client-config.json': JSON.stringify(configs(origin), null, 2),
    'wwaw-starter/agent-manifest.json': JSON.stringify(
      artifacts(app, origin)['agent-manifest.json'],
      null,
      2,
    ),
  }
  return {
    application: app.application,
    patchSha256,
    files,
    zip: () =>
      zipSync(
        Object.fromEntries(
          Object.entries(files).map(([k, v]) => [
            k,
            k === 'conversion.patch' ? patch : Buffer.from(v),
          ]),
        ),
      ),
  }
}
