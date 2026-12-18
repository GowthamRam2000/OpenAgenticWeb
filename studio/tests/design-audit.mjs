import { withWorkspace } from './workspace.mjs'
import { createServer, request } from 'node:http'
import { readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { extname } from 'node:path'
let report =
  'Impeccable detect · default rules, advisories enabled. Empty arrays indicate zero findings.\n'
async function scan(...targets) {
  const args = ['--yes', 'impeccable', 'detect', '--json', ...targets]
  report += '\n$ npx ' + args.join(' ') + '\n'
  const child = spawn('npx', args, { cwd: '..' })
  for (const pipe of [child.stdout, child.stderr])
    pipe.on('data', (chunk) => {
      report += chunk
      process.stdout.write(chunk)
    })
  const [code, signal] = await once(child, 'close')
  report += 'Exit ' + code + (signal ? ' ' + signal : '') + '\n'
  console.log(targets, code, signal)
  if (code !== 0) process.exitCode = code || 1
  writeFileSync('reports/impeccable-detect.txt', report)
}
await scan(
  'studio/src',
  'studio/challenge/site',
  'studio/challenge/admin.html',
  'docs/EXECUTIVE_DECK.html',
  'docs/PILOT_ECONOMICS.html',
)
await withWorkspace(4891, async ({ env, tmp }) => {
  const origin = (port) => 'http://127.0.0.1:' + port
  // The detector has no Basic-auth option. Forward only local read requests.
  const authorization =
    'Basic ' +
    Buffer.from(
      'admin:' + readFileSync(tmp + '/.admin', 'utf8').trim(),
    ).toString('base64')
  const server = createServer((req, res) => {
    const path = req.url
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:4899') {
      res.writeHead(403).end()
      return
    }
    if (
      /^\/(docs\/(EXECUTIVE_DECK|PILOT_ECONOMICS)\.html|studio\/(reports\/ui\/[\w-]+\.png|public\/[\w-]+\.(css|woff2)))$/.test(
        path,
      )
    ) {
      res.setHeader(
        'Content-Type',
        {
          '.html': 'text/html; charset=utf-8',
          '.woff2': 'font/woff2',
          '.css': 'text/css',
          '.png': 'image/png',
        }[extname(path)],
      )
      res.end(readFileSync('..' + path))
      return
    }
    const upstream = request(
      {
        hostname: '127.0.0.1',
        port: env.PILOT_PORT,
        path,
        headers: { authorization },
      },
      (r) => {
        res.writeHead(r.statusCode, r.headers)
        r.pipe(res)
      },
    )
    upstream.end()
  })
  server.listen(4899, '127.0.0.1')
  await once(server, 'listening')
  try {
    for (const url of [
      origin(env.OAW_CATALOG_PORT),
      origin(env.PILOT_PORT),
      ...[
        '/admin',
        '/docs/EXECUTIVE_DECK.html',
        '/docs/PILOT_ECONOMICS.html',
      ].map((p) => origin(4899) + p),
    ])
      await scan(url)
  } finally {
    server.close()
  }
})
