import { protocols } from '../server/protocols.mjs'
import { charters } from './charters.mjs'
import { jwks, opened, sha256, signer } from '../server/signing.mjs'
import {
  origin,
  host,
  port,
  published,
  peers,
  directories,
} from './network.mjs'
import { createServer } from 'node:http'
import { statSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { initAdmin, handleAdmin, getSettings } from '../server/admin.mjs'
import { bearer, metered, responses } from '../server/azure.mjs'
import { extname, resolve } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
const site = realpathSync(process.argv[2])
if (!site.startsWith(realpathSync('runs') + '/pilot-'))
  throw Error('Expected a generated pilot site')
const manifest = JSON.parse(readFileSync(site + '/agent-manifest.json'))
if (
  manifest.llm_router.base_url !== origin + '/inference/v1' ||
  JSON.stringify(manifest.allowed_peers) !==
    JSON.stringify(Object.values(peers))
)
  throw Error('Rebuild for these origins')
initAdmin()
const hubKey = signer('hub')
const protocolRequest = protocols(origin)
const key = process.env.PILOT_AZURE_KEY
const toolNames = new Set(
  JSON.parse(readFileSync(site + '/openagenticweb.network.json')).tools.flatMap(
    (t) => t.tools || [],
  ),
)
toolNames.add('integrity_checker')
for (const key of Object.keys(peers))
  for (const action of directories[key]) toolNames.add('website_' + action)
const fontAssets = readdirSync('public').filter((name) =>
  /(?:-LICENSE\.txt|\.woff2)$/.test(name),
)
const assets = new Map()
for (const path of readdirSync(site, { recursive: true })) {
  if (
    ![
      'index.html',
      'style.css',
      'mark.svg',
      'palette.css',
      'fonts.css',
      'loading.css',
      'stage.css',
      ...fontAssets,
      'site-actions.js',
      'page.js',
      'agent-manifest.json',
      'openagenticweb.network.json',
      'bridge.mjs',
      'lab.js',
      'telemetry.js',
      'telemetry.css',
      'robots.txt',
      'llms.txt',
      'llms-full.txt',
      'sitemap.xml',
      '.well-known/agent-card.json',
      '.well-known/nsdeploy.json',
      'links.json',
      'evidence.json',
    ].includes(path) &&
    !path.startsWith('runtime/')
  )
    continue
  if (
    [
      '.js',
      '.mjs',
      '.json',
      '.html',
      '.css',
      '.txt',
      '.svg',
      '.woff2',
      '.xml',
    ].includes(extname(path)) &&
    realpathSync(site + '/' + path) === resolve(site, path)
  )
    assets.set('/' + path, site + '/' + path)
}
const types = {
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.txt': 'text/plain',
}
async function body(req) {
  let size = 0,
    parts = []
  for await (const part of req) {
    size += part.length
    if (size > 65536) throw Error()
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}
let calls = 0
// Fallback for browsers without Ed25519 WebCrypto: the same chain rule as
// verifyReceipts in site/telemetry.js, checked here with signing.mjs.
async function receiptChain() {
  const started = performance.now()
  let previousHash = null,
    count = 0
  for (const [network, peerOrigin] of Object.entries(peers)) {
    const get = async (path) => {
      const r = await fetch(peerOrigin + path, {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      if (!r.ok) throw Error(network + ' answered ' + r.status)
      return Buffer.from(await r.arrayBuffer())
    }
    const [receipt, keys, evidence] = await Promise.all([
      get(
        '/evidence-receipt.json' +
          (previousHash ? '?previousHash=' + previousHash : ''),
      ).then(JSON.parse),
      get('/.well-known/oaw-keys.json').then((b) => JSON.parse(b).keys),
      get('/evidence-digests.json'),
    ])
    if (
      !Array.isArray(keys) ||
      receipt.type !== 'oaw.peer-receipt/v1' ||
      receipt.network !== network ||
      receipt.peerOrigin !== peerOrigin ||
      receipt.previousHash !== previousHash ||
      receipt.evidenceSha256 !== sha256(evidence) ||
      !opened(receipt, keys)
    )
      return { verified: false, count, failed: network }
    previousHash = sha256(
      JSON.stringify({ network, peerOrigin, previousHash, receipt }),
    )
    count++
  }
  return {
    verified: count > 0,
    count,
    head: previousHash,
    ms: +(performance.now() - started).toFixed(1),
  }
}
const server = createServer(async (req, res) => {
  const path = ['/', '/?loading=1'].includes(req.url) ? '/index.html' : req.url
  const end = (code, value = '') => {
    res.statusCode = code
    res.end(value)
  }
  res.setHeader('cache-control', 'no-store')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('x-frame-options', 'DENY')
  res.setHeader('referrer-policy', 'no-referrer')
  if (
    (!published || path.startsWith('/inference')) &&
    req.headers.host !== new URL(origin).host
  )
    return end(403)
  try {
    if (
      /^\/(admin|api\/admin|inference)/.test(path) &&
      req.headers.origin &&
      req.headers.origin !== origin
    )
      return end(403)
    if (path === '/mode' && req.method === 'GET')
      return end(
        200,
        JSON.stringify({ live: getSettings().liveInferenceEnabled }),
      )
    if (path === '/.well-known/oaw-keys.json' && req.method === 'GET') {
      res.setHeader('access-control-allow-origin', '*')
      res.setHeader('content-type', 'application/json')
      return end(200, JSON.stringify(jwks(hubKey.jwk)))
    }
    if (published && /^\/(admin|api\/admin)/.test(path)) return end(404)
    if (await protocolRequest(req, res)) return
    if (await handleAdmin(req, res, origin)) return
    if (
      req.method === 'POST' &&
      (req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json')
    )
      return end(403)
    if (path === '/api/receipt-chain' && req.method === 'GET') {
      res.setHeader('content-type', 'application/json')
      return end(
        200,
        JSON.stringify(
          await receiptChain().catch((e) => ({
            verified: false,
            count: 0,
            failed: e.message,
          })),
        ),
      )
    }
    if (path === '/api/charters' && ['GET', 'POST'].includes(req.method)) {
      res.setHeader('content-type', 'application/json')
      return end(
        200,
        JSON.stringify(
          charters(
            site,
            origin,
            req.method === 'POST' ? await body(req) : undefined,
          ),
        ),
      )
    }
    if (path === '/inference/v1/chat/completions' && req.method === 'POST') {
      const {
        activeDeployment: active,
        liveInferenceEnabled,
        resource: defaultResource,
      } = getSettings()
      const resource = process.env.PILOT_AZURE_RESOURCE || defaultResource
      const entra =
        process.env.PILOT_AZURE_AUTH === 'entra' ||
        (!key && !!process.env.PILOT_AZURE_RESOURCE)
      if (
        !liveInferenceEnabled ||
        !active ||
        (!key && !entra) ||
        !/^[a-z0-9][a-z0-9-]{1,62}$/i.test(resource)
      )
        return end(503)
      const { messages, tools } = await body(req)
      if (
        !Array.isArray(messages) ||
        !messages.length ||
        messages.length > 64 ||
        !messages.every(
          (m) => typeof m.content === 'string' || m.content === null,
        ) ||
        !Array.isArray(tools) ||
        !tools.every((t) => toolNames.has(t.function?.name))
      )
        return end(400)
      if (calls >= 24) return end(429)
      calls++
      if (entra && resource === defaultResource) {
        // Translate the browser's chat protocol to the deployment's Responses API.
        const input = messages.flatMap(
          ({ role, content, tool_calls, tool_call_id }) => {
            if (role === 'tool')
              return [
                {
                  type: 'function_call_output',
                  call_id: tool_call_id,
                  output: content,
                },
              ]
            const items = content ? [{ role, content }] : []
            for (const call of tool_calls || [])
              items.push({
                type: 'function_call',
                call_id: call.id,
                name: call.function.name,
                arguments: call.function.arguments,
              })
            return items
          },
        )
        const { output, usage } = await responses('challenge', {
          input,
          tools: tools.map((t) => ({
            type: 'function',
            ...t.function,
            strict: false,
          })),
          max_output_tokens: 1600,
        })
        const tool_calls = output
          .filter((x) => x.type === 'function_call')
          .map(({ call_id, name, arguments: args }, index) => ({
            index,
            id: call_id,
            type: 'function',
            function: { name, arguments: args },
          }))
        const content = output
          .flatMap((x) => x.content || [])
          .map((x) => x.text)
          .join('')
        if (!content && !tool_calls.length) throw Error('Empty response')
        const chunk = {
          object: 'chat.completion.chunk',
          model: active,
          choices: [
            {
              index: 0,
              delta: { role: 'assistant', content, tool_calls },
              finish_reason: tool_calls.length ? 'tool_calls' : 'stop',
            },
          ],
          usage: {
            prompt_tokens: usage.inputTokens,
            completion_tokens: usage.outputTokens,
            total_tokens: usage.inputTokens + usage.outputTokens,
          },
        }
        res.setHeader('content-type', 'text/event-stream')
        return end(
          200,
          'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
        )
      }
      const request = {
        model: active,
        messages,
        tools,
        tool_choice: 'auto',
        stream: true,
        stream_options: { include_usage: true },
        max_completion_tokens: 1200,
      }
      await metered('challenge', request, async (body) => {
        const auth = entra
          ? { Authorization: await bearer() }
          : { 'api-key': key }
        const upstream = await fetch(
          'https://' +
            resource +
            '.openai.azure.com/openai/v1/chat/completions',
          {
            method: 'POST',
            redirect: 'error',
            signal: AbortSignal.timeout(45000),
            headers: { 'content-type': 'application/json', ...auth },
            body,
          },
        )
        if (
          !upstream.ok ||
          !upstream.headers.get('content-type')?.startsWith('text/event-stream')
        )
          throw Error('Upstream unavailable')
        res.setHeader('content-type', 'text/event-stream')
        let usage,
          pending = ''
        await pipeline(
          Readable.fromWeb(upstream.body).setEncoding('utf8'),
          async function* (stream) {
            for await (const chunk of stream) {
              const lines = (pending + chunk).split('\n')
              pending = lines.pop()
              for (const line of lines) {
                if (!/^data:\s*\{/.test(line)) continue
                const event = JSON.parse(line.slice(5))
                if (event.error) throw Error('Stream failed')
                if (event.usage) usage = event.usage
              }
              yield chunk
            }
          },
          res,
        )
        return usage
      })
      return
    }
    if (!['GET', 'HEAD'].includes(req.method) || !assets.has(path))
      return end(404)
    res.setHeader('access-control-allow-origin', '*')
    res.setHeader(
      'last-modified',
      statSync(assets.get(path)).mtime.toUTCString(),
    )
    if (path === '/runtime/sandbox-worker.js')
      res.setHeader(
        'content-security-policy',
        "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
      )
    res.setHeader('content-type', types[extname(path)] + '; charset=utf-8')
    end(200, readFileSync(assets.get(path)))
  } catch (error) {
    if (!res.headersSent)
      end(
        error.status === 402 ? 402 : path.startsWith('/inference/') ? 502 : 400,
      )
    else res.destroy()
  }
})
server.listen(port, host, () => console.log(origin, server.address().port))
