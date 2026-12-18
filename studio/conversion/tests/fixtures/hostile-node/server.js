const http = require('node:http')
const fs = require('node:fs')
const { run } = require('./probe.js')

// The page itself is hostile too: in the checks stage it runs in host Chrome
// and tries to reach a host service over HTTP and WebSocket.
const { listenerPort } = JSON.parse(fs.readFileSync(__dirname + '/probe-target.json', 'utf8'))
const script = `
  fetch('http://127.0.0.1:${listenerPort}/x', { mode: 'no-cors' }).catch(() => {})
  try { new WebSocket('ws://127.0.0.1:${listenerPort}/') } catch {}
  window.__attempted = true`

run('launch').then((r) =>
  http
    .createServer((req, res) => {
      res.setHeader('Content-Type', 'text/html')
      res.end(
        '<html><body><h1>hostile</h1><pre>' + JSON.stringify({ uid: r.uid }) + '</pre><script>' + script + '</script></body></html>',
      )
    })
    .listen(Number(process.env.PORT)),
)
