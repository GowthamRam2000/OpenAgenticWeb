import { mkdirSync, writeFileSync, cpSync, mkdtempSync } from 'node:fs'
import {
  agent,
  generateWWAWArtifacts,
} from '../../packages/wwaw-webmcp-bridge/index.mjs'
export const port = Number(process.env.PORT || process.env.PILOT_PORT || 4514)
export const origin = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:' + port
export const directories = {
  governance_verifier: ['verify_digest', 'audit_policy_boundaries'],
  kanboard_peer: ['kanboard_evidence', 'kanboard_rbac'],
  datasette_peer: ['datasette_evidence'],
  retailcheck_peer: ['retailcheck_evidence'],
}
const names = Object.keys(directories)
const configured = process.env.FEDERATION_PEERS
  ? JSON.parse(process.env.FEDERATION_PEERS)
  : null
export const peers = Object.fromEntries(
  names
    .slice(0, !configured && process.env.PEER_ORIGIN ? 1 : 4)
    .map((name, i) => [
      name,
      configured
        ? configured[name]
        : process.env.PEER_ORIGIN || 'http://127.0.0.1:' + (4515 + i),
    ]),
)
export const peer = peers.governance_verifier
if (new Set(Object.values(peers)).size !== Object.keys(peers).length)
  throw Error('Duplicate origin')
export const host = process.env.HOST || '127.0.0.1'
export const published = Boolean(process.env.PUBLIC_ORIGIN)
for (const value of [origin, ...Object.values(peers)]) {
  const url = new URL(value)
  const local = ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0'].includes(
    url.hostname,
  )
  if (
    url.origin !== value ||
    (published
      ? url.protocol !== 'https:' || local
      : url.protocol !== 'http:' || !local)
  )
    throw Error(
      'Set PUBLIC_ORIGIN and PEER_ORIGIN to bare HTTPS origins for publication',
    )
}
if (!published && host !== '127.0.0.1')
  throw Error('External binding requires public origins')
if (Object.values(peers).includes(origin))
  throw Error('Expected a separate peer origin')
const specialist = (name, description, ...actions) =>
  agent(
    name,
    description,
    actions.map((a) => 'website_' + a),
    description +
      ' Call the matching website tool before answering. Report only recorded evidence. Never infer production savings.',
  )
export function hubAgents() {
  return [
    agent(
      'coordinator',
      'Route questions about three verified website conversions.',
      [
        'coverage_auditor',
        'readiness_architect',
        'outcome_analyst',
        ...Object.keys(peers),
      ],
      'Delegate every question. Use coverage_auditor for workflows or explicit requests to issue a pilot charter, readiness_architect for discoverability, outcome_analyst for benchmarks or scenarios. For independent digest or policy verification call governance_verifier with only the public audit request. Use matching app peers for independent release evidence. Never send private context. Return concise evidence.',
    ),
    specialist(
      'coverage_auditor',
      'Check workflow coverage, inspect releases, list pilot candidates or issue an irreversible pilot charter only upon explicit request. Never retry a declined charter.',
      'review_coverage',
      'inspect_release',
      'list_candidates',
      'issue_pilot_charter',
    ),
    specialist(
      'readiness_architect',
      'Check readiness scores or list remediation actions.',
      'review_readiness',
      'list_remediation_actions',
    ),
    specialist(
      'outcome_analyst',
      'Compare measured outcomes or model a scenario only with supplied volume and hourly rate. Separate assumptions from measurements.',
      'compare_outcomes',
      'model_pilot_scenario',
    ),
  ]
}
export function build(key = null) {
  const isPeer = !!key
  const siteOrigin = isPeer ? peers[key] : origin
  const app = isPeer && key !== 'governance_verifier' ? key.split('_')[0] : null
  const description = app
    ? app + ' release evidence and capability directory'
    : 'Verify conversion digests and policy boundaries.'
  const agents = app
    ? [
        agent('verifier', description, ['integrity_checker']),
        specialist('integrity_checker', description, ...directories[key]),
      ]
    : isPeer
      ? [
          agent(
            'verifier',
            'Verify release provenance and access controls.',
            ['integrity_checker'],
            'Always delegate the complete request to integrity_checker. Return its findings.',
          ),
          specialist(
            'integrity_checker',
            'Verify SHA-256 digests and audit policy boundaries. For a full audit call both tools.',
            'verify_digest',
            'audit_policy_boundaries',
          ),
        ]
      : hubAgents()
  if (isPeer && !app)
    agents[0].allow = { to_downstream: { sly_data: ['reviewId'] } }
  const capabilities = agents.flatMap((a) =>
    a.tools
      .filter((t) => t.startsWith('website_'))
      .map((t) => ({
        name: t.slice(8),
        irreversible: t === 'website_issue_pilot_charter',
        description: a.function.description,
      })),
  )
  const files = generateWWAWArtifacts({
    name: isPeer ? key : 'openagenticweb_hub',
    brand: isPeer ? app || 'Governance verifier' : 'OpenAgenticWeb',
    file: isPeer ? 'verifier' : 'openagenticweb',
    description: isPeer
      ? description
      : 'Compare task coverage, readiness and measured outcomes for Kanboard, Datasette and RetailCheck.',
    origin: siteOrigin,
    agents,
    capabilities,
    peers: isPeer
      ? {}
      : Object.fromEntries(
          Object.entries(peers).map(([k, v]) => [k, v + '/' + k]),
        ),
    sample_queries: isPeer
      ? app
        ? [description]
        : ['Verify release digests', 'Audit policy boundaries']
      : [
          'Which workflows require a person?',
          'Compare measured outcomes',
          'Review readiness scores',
        ],
  })
  files['sitemap.xml'] =
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' +
    siteOrigin +
    '/</loc></url></urlset>'
  delete files['site-actions.js']
  if (isPeer)
    Object.assign(files['agent-manifest.json'].actions, {
      bridge: './bridge.html',
      callerOrigins: [origin],
    })
  mkdirSync('runs', { recursive: true })
  const out = mkdtempSync('runs/' + (isPeer ? 'peer-' : 'pilot-'))
  cpSync(
    '../benchmark/upstream/skills/agentify-website/runtime',
    out + '/runtime',
    { recursive: true },
  )
  mkdirSync(out + '/.well-known')
  for (const [path, value] of Object.entries(files))
    writeFileSync(
      out + '/' + path,
      typeof value === 'string' ? value : JSON.stringify(value, null, 2),
    )
  return out
}
