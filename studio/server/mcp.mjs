import Ajv from 'ajv'
import {
  application,
  profiles,
  inspect,
  drift,
  fleet,
  uplift,
  sha256,
} from './portfolio-store.mjs'
import { preview } from './pr-kit.mjs'
import { auditPublicUrl } from './readiness-engine.mjs'

export class RpcError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}
export function requireParams(ok) {
  if (!ok) throw new RpcError(-32602, 'Invalid parameters')
}
const ajv = new Ajv()
const registry = new Map()
function define(name, description, run, key) {
  const properties = key
    ? {
        [key]: {
          type: 'string',
          minLength: 1,
          maxLength: key === 'url' ? 4096 : 128,
        },
      }
    : {}
  const inputSchema = {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
  registry.set(name, {
    tool: {
      name,
      description,
      inputSchema,
      annotations: { readOnlyHint: true },
    },
    validate: ajv.compile(inputSchema),
    run,
  })
}
define(
  'fleet_overview',
  'Verified coverage, payloads, scenarios, readiness uplift and repair time',
  fleet,
)
define(
  'inspect_application',
  'Verified workflows, governance and rollback history',
  (a) => inspect(a.application),
  'application',
)
define(
  'audit_url_readiness',
  'Audit an anonymous public HTTPS entry page on a 100-point scale',
  (a) => auditPublicUrl(a.url),
  'url',
)
define(
  'get_drift_repair_evidence',
  'Recorded fail-closed check, recovery time and diffs',
  drift,
)
define(
  'get_policy_matrix',
  'Active tiers and policy journal',
  (a) => inspect(a.application).policy,
  'application',
)
define(
  'generate_pr_ci_bundle',
  'Preview the verified PR, patch digest and CI workflow',
  (a) => preview(inspect(a.application)),
  'application',
)
export const tools = Array.from(registry.values(), (v) => v.tool)
export async function execute(name, args) {
  const entry = registry.get(name)
  requireParams(
    entry?.validate(args) &&
      (!args.application || application(args.application)),
  )
  return entry.run(args)
}
const readers = new Map([
  ['oaw://fleet/portfolio', fleet],
  ['oaw://drift/latest', drift],
  ['oaw://readiness/uplift', uplift],
  ...profiles.map((p) => [
    'oaw://apps/' + p.key + '/manifest',
    () => inspect(p.key).manifest,
  ]),
])
const mimeType = 'application/json'
export const protocolVersion = '2025-03-26'
// Shared by the evidence tools and the job lane so both return one shape.
export function toolResult(data, receipt = {}, isError = false) {
  const text = JSON.stringify(data)
  return {
    content: [{ type: 'text', text }],
    structuredContent: data,
    isError,
    _meta: { receipt: { sha256: sha256(text), ...receipt } },
  }
}
export async function mcp(method, params) {
  switch (method) {
    case 'initialize':
      return {
        protocolVersion,
        serverInfo: { name: 'openagenticweb', version: '1.0.0' },
        capabilities: { tools: {}, resources: {} },
      }
    case 'ping':
      return {}
    case 'tools/list':
      return { tools }
    case 'tools/call': {
      try {
        return toolResult(
          await execute(
            params.name,
            params.arguments === undefined ? {} : params.arguments,
          ),
        )
      } catch (e) {
        if (e instanceof RpcError) throw e
        return {
          content: [
            {
              type: 'text',
              text: 'Unable to verify evidence or audit this public HTTPS URL.',
            },
          ],
          isError: true,
        }
      }
    }
    case 'resources/list':
      return {
        resources: Array.from(readers.keys(), (uri) => ({
          uri,
          name: uri.slice(6),
          mimeType,
        })),
      }
    case 'resources/read': {
      const { uri } = params
      if (!readers.has(uri)) throw new RpcError(-32002, 'Resource not found')
      return {
        contents: [{ uri, mimeType, text: JSON.stringify(readers.get(uri)()) }],
      }
    }
    default:
      throw new RpcError(-32601, 'Method not found')
  }
}
