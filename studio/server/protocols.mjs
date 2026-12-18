import { mcp, tools, RpcError } from './mcp.mjs'
import { agent, card } from './a2a.mjs'
import { openapi } from './openapi.mjs'
import { inspect } from './portfolio-store.mjs'
import { configs, kit } from './pr-kit.mjs'
import { generateWWAWArtifacts } from '../../packages/wwaw-webmcp-bridge/index.mjs'
import { readFileSync } from 'node:fs'

const object = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const error = (id, code, message) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
})
async function dispatch(call, input) {
  if (
    !object(input) ||
    input.jsonrpc !== '2.0' ||
    typeof input.method !== 'string' ||
    (Object.hasOwn(input, 'id') &&
      typeof input.id !== 'string' &&
      !Number.isSafeInteger(input.id))
  )
    return error(null, -32600, 'Invalid Request')
  const { id, method, params = {} } = input
  if (id === undefined) return null
  if (!object(params)) return error(id, -32602, 'Invalid params')
  try {
    return { jsonrpc: '2.0', id, result: await call(method, params) }
  } catch (e) {
    return e instanceof RpcError
      ? error(id, e.code, e.message)
      : error(id, -32603, 'Evidence unavailable')
  }
}
export function protocols(origin, profile) {
  const studio = Boolean(profile)
  const a2a = agent(origin)
  const discovery =
    studio &&
    generateWWAWArtifacts({
      name: 'studio_evidence',
      brand: 'OpenAgenticWeb',
      origin,
      capabilities: tools,
    })
  const app = () => inspect(profile.checkout.split('/').at(-1))
  return async (req, res) => {
    const path = req.url
    const send = (status, value, type = 'application/json') => {
      res.writeHead(status, { 'Content-Type': type })
      res.end(type === 'application/json' ? JSON.stringify(value) : value)
      return true
    }
    if (['GET', 'HEAD'].includes(req.method)) {
      if (path === '/openapi.json') return send(200, openapi(origin, studio))
      if (studio) {
        if (path === '/.well-known/agent-card.json')
          return send(200, card(origin))
        if (path === '/handlers.js')
          return send(
            200,
            readFileSync('server/handlers.js'),
            'text/javascript',
          )
        if (
          [
            '/agent-manifest.json',
            '/links.json',
            '/studio_evidence.network.json',
            '/site-actions.js',
          ].includes(path)
        ) {
          const file = discovery[path.slice(1)]
          return send(
            200,
            file,
            path.endsWith('.js') ? 'text/javascript' : 'application/json',
          )
        }
        if (path === '/api/protocols')
          return send(200, {
            mcp: {
              status: 'live',
              url: origin + '/mcp',
              toolCount: tools.length,
              tools,
              protocolVersion: '2025-03-26',
            },
            a2a: {
              status: 'live',
              url: origin + '/a2a',
              card: origin + '/.well-known/agent-card.json',
            },
            openapi: origin + '/openapi.json',
            wwaw: origin + '/agent-manifest.json',
            webmcp: {
              module: origin + '/bridge.mjs',
              example:
                "import { registerActions } from '" +
                origin +
                "/site-actions.js'; registerActions()",
            },
            configs: configs(origin),
          })
        if (path === '/api/pr-kit' || path === '/api/pr-kit.zip') {
          const bundle = kit(app(), origin)
          if (path.endsWith('.zip')) {
            res.setHeader(
              'Content-Disposition',
              'attachment; filename="openagenticweb-pr-kit.zip"',
            )
            return send(200, bundle.zip(), 'application/zip')
          }
          return send(200, bundle)
        }
      }
    }
    if (path !== '/mcp' && path !== '/a2a') return false
    const source = req.headers.origin
    if (source && source !== origin) return send(403, {})
    if (!studio) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id',
      )
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
      if (req.method === 'OPTIONS') return send(204)
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', studio ? 'POST' : 'POST, OPTIONS')
      return send(405, {})
    }
    if (
      req.headers['content-type']?.split(';')[0].trim().toLowerCase() !==
      'application/json'
    )
      return send(415, {})
    const chunks = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 65536) return send(413, {})
      chunks.push(chunk)
    }
    let input
    try {
      input = JSON.parse(Buffer.concat(chunks).toString())
    } catch {
      return send(400, error(null, -32700, 'Parse error'))
    }
    if (path === '/mcp' && Array.isArray(input)) {
      if (!input.length || input.length > 16)
        return send(400, error(null, -32600, 'Invalid batch'))
      const results = []
      for (const item of input) {
        const value = await dispatch(mcp, item)
        if (value) results.push(value)
      }
      return results.length ? send(200, results) : send(202)
    }
    const result = await dispatch(path === '/mcp' ? mcp : a2a, input)
    return result ? send(200, result) : send(202)
  }
}
