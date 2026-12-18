import { createServer } from 'node:http'
import { readFileSync, realpathSync, readdirSync } from 'node:fs'
import { extname } from 'node:path'
import { peers, host, origin } from './network.mjs'
import { directory } from './directory.mjs'
const root = realpathSync(process.argv[2])
if (!root.startsWith(realpathSync('runs') + '/peer-'))
  throw Error('Expected peer build')
const files = new Set(readdirSync(root, { recursive: true }))
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.html': 'text/html',
  '.xml': 'application/xml',
  '.txt': 'text/plain',
}
const key = JSON.parse(readFileSync(root + '/agent-manifest.json')).networks[0]
  .name
const peer = peers[key]
const url = new URL(peer)
if (
  JSON.parse(readFileSync(root + '/agent-manifest.json')).actions
    .callerOrigins[0] !== origin ||
  JSON.parse(readFileSync(root + '/.well-known/nsdeploy.json')).manifest !==
    peer + '/agent-manifest.json'
)
  throw Error('Rebuild for these origins')
const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store')
  const file = req.url === '/' ? 'index.html' : req.url.slice(1)
  if (
    !files.has(file) ||
    !types[extname(file)] ||
    !['GET', 'HEAD'].includes(req.method)
  ) {
    res.writeHead(404)
    return res.end()
  }
  try {
    const bytes = readFileSync(root + '/' + file)
    if (file === 'evidence-digests.json') {
      if (bytes.toString() !== JSON.stringify(directory(key)))
        throw Error('Changed release')
    }
    res.setHeader('Content-Type', types[extname(file)])
    res.end(bytes)
  } catch {
    res.writeHead(409)
    res.end()
  }
}).listen(Number(process.env.PORT || url.port || 4515), host, () =>
  console.log(peer, server.address().port),
)
