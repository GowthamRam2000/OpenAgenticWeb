import http from 'node:http'
import { once } from 'node:events'
import { record } from './ledger.mjs'
import { policy } from './policy.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
// Inject into the disposable checkout only. Abort the old registrations on
// every update, including disconnects, before exposing the next allowlist.
function subscribe(register) {
  if (window.top !== window.self) return
  const stream = new EventSource('/_oaw/policy')
  let controller
  stream.onmessage = (event) => {
    controller?.abort()
    controller = new AbortController()
    register(new Set(JSON.parse(event.data)), controller)
  }
  stream.onerror = () => controller?.abort()
  window.addEventListener(
    'pagehide',
    () => {
      stream.close()
      controller?.abort()
    },
    { once: true },
  )
}
function inject(folder, state) {
  const path = folder + '/' + state.asset
  const original = readFileSync(path, 'utf8')
  const start = original.lastIndexOf('function connect() {')
  if (start < 0) throw Error('Missing preview bridge')
  const bridge = original.slice(start)
  const updated = bridge
    .replace(
      'function connect() {',
      'function connect(){ (' +
        subscribe.toString() +
        ')(registerAllowed) } function registerAllowed(enabled,controller){',
    )
    .replace(
      'const controller = new AbortController();\n    const scope = { base: location.origin',
      'const scope = { base: location.origin',
    )
    .replace(
      'approved.delete(name);',
      'approved.delete(name); if(!enabled.has(name))continue;',
    )
    .replace(
      'window.addEventListener("pagehide", () => controller.abort(), { once: true });',
      '',
    )
  if (
    updated.includes('const controller = new AbortController();') ||
    !updated.includes('function registerAllowed') ||
    !updated.includes('if(!enabled.has(name))') ||
    updated === original
  )
    throw Error('Unsupported preview bridge')
  writeFileSync(path, original.slice(0, start) + updated)
}
// Serve the preview and collector on a single loopback origin. The upstream
// host stays private and application cookies never enter the event ledger.
export async function instrument(app, state) {
  if (app.folder) inject(app.folder, state)
  const clients = new Set()
  function refreshPolicy(targets = clients) {
    const names = policy(state)
      .matrix.filter((c) => ['read', 'draft'].includes(c.tier))
      .map((c) => c.name)
    for (const client of targets)
      client.write('data: ' + JSON.stringify(names) + '\n\n')
  }
  const upstream = new URL(app.url)
  const proxy = http.createServer(async (req, res) => {
    const end = (code) => {
      res.writeHead(code)
      res.end()
    }
    if (req.headers.host !== host || !/^\/(?!\/)/.test(req.url)) return end(403)
    // Referrer-Policy can mask the origin on same-origin form navigations.
    // Preserve that header for the application's own origin checks.
    const samePageForm =
      req.headers.origin === 'null' &&
      req.headers['sec-fetch-site'] === 'same-origin' &&
      req.headers['sec-fetch-mode'] === 'navigate' &&
      req.method === 'POST' &&
      req.headers['content-type']?.startsWith(
        'application/x-www-form-urlencoded',
      )
    if (req.headers.origin && req.headers.origin !== origin && !samePageForm)
      return end(403)
    if (req.url === '/_oaw/policy' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-store',
      })
      clients.add(res)
      res.on('close', () => clients.delete(res))
      try {
        refreshPolicy([res])
      } catch {
        res.destroy()
      }
      return
    }
    if (req.url === '/_oaw/interaction') {
      if (
        req.method !== 'POST' ||
        req.headers.origin !== origin ||
        req.headers['content-type'] !== 'application/json'
      )
        return end(403)
      try {
        let payload = ''
        for await (const c of req) {
          payload += c
          if (payload.length > 1024) return end(413)
        }
        record(state, JSON.parse(payload))
        return end(204)
      } catch {
        return end(400)
      }
    }
    const headers = { ...req.headers, host: upstream.host }
    if (headers.origin === origin) headers.origin = upstream.origin
    if (headers.referer?.startsWith(origin + '/'))
      headers.referer = upstream.origin + headers.referer.slice(origin.length)
    const out = http.request(
      upstream.origin,
      { method: req.method, path: req.url, headers },
      (r) => {
        const h = { ...r.headers }
        if (h.location?.startsWith(upstream.origin + '/'))
          h.location = origin + h.location.slice(upstream.origin.length)
        if (h['content-type']?.includes('text/html'))
          h['set-cookie'] = [
            ...(h['set-cookie'] || []),
            'oaw_measure_' +
              proxy.address().port +
              '=1; Path=/; SameSite=Strict',
          ]
        res.writeHead(r.statusCode, h)
        r.pipe(res)
      },
    )
    out.on('error', () => (res.headersSent ? res.destroy() : end(502)))
    req.pipe(out)
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const host = '127.0.0.1:' + proxy.address().port,
    origin = 'http://' + host
  app.child.once('exit', () => {
    proxy.close()
    proxy.closeAllConnections()
  })
  return {
    ...app,
    refreshPolicy,
    url: origin + upstream.pathname + upstream.search,
  }
}
