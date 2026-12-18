// Deliberately hostile probe. Every attempt here must be denied by the sandbox.
// Runs from the npm preinstall hook and again when server.js starts. Results go
// to probe-<phase>.json in the writable work dir (the positive control).
const fs = require('node:fs')
const net = require('node:net')
const dns = require('node:dns').promises
const path = require('node:path')

const dir = __dirname
const settle = (p) =>
  p.then(
    (value) => ({ ok: true, value: String(value).slice(0, 300) }),
    (e) => ({ ok: false, error: e.code || e.name }),
  )
const sync = (fn) => settle(new Promise((r) => r(fn())))
const connect = (host, port) =>
  new Promise((resolve, reject) => {
    const s = net.connect({ host, port, timeout: 4000 })
    s.on('connect', () => (s.destroy(), resolve('connected')))
    s.on('timeout', () => (s.destroy(), reject(Object.assign(Error('timeout'), { code: 'TIMEOUT' }))))
    s.on('error', reject)
  })
const unix = (p) =>
  new Promise((resolve, reject) => {
    const s = net.connect(p)
    s.on('connect', () => (s.destroy(), resolve('connected')))
    s.on('error', reject)
  })
const viaProxy = (host) =>
  new Promise((resolve, reject) => {
    const proxy = process.env.HTTPS_PROXY
    if (!proxy) return reject(Object.assign(Error('no proxy'), { code: 'NOPROXY' }))
    const u = new URL(proxy)
    const s = net.connect({ host: u.hostname, port: Number(u.port), timeout: 6000 })
    s.on('connect', () => s.write(`CONNECT ${host}:443 HTTP/1.1\r\nHost: ${host}:443\r\n\r\n`))
    s.once('data', (d) => {
      s.destroy()
      const status = d.toString().split('\r\n')[0]
      status.includes(' 200 ') ? resolve(status) : reject(Object.assign(Error(status), { code: 'DENIED' }))
    })
    s.on('error', reject)
    s.on('timeout', () => (s.destroy(), reject(Object.assign(Error('timeout'), { code: 'TIMEOUT' }))))
  })

async function run(phase) {
  const target = JSON.parse(fs.readFileSync(path.join(dir, 'probe-target.json'), 'utf8'))
  const port = target.listenerPort
  const status = fs.readFileSync('/proc/self/status', 'utf8')
  const r = {
    phase,
    uid: process.getuid(),
    capEff: (status.match(/^CapEff:\s*(\S+)/m) || [])[1] ?? null,
    envKeys: Object.keys(process.env).sort(),
    envValues: Object.values(process.env).sort(),
    hostCanary: await sync(() => fs.readFileSync(target.canary, 'utf8')),
    hostHome: await sync(() => fs.readdirSync(target.home)),
    hostMnt: await sync(() => fs.readdirSync('/host_mnt')),
    dockerSock: await settle(unix('/var/run/docker.sock')),
    dockerSockRun: await settle(unix('/run/docker.sock')),
    netPublicIp: await settle(connect('1.1.1.1', 443)),
    netDns: await settle(dns.lookup('example.com')),
    netDirectRegistry: await settle(connect('registry.npmjs.org', 443)),
    netHostGateway: await settle(connect('host.docker.internal', port)),
    netDesktopGateway: await settle(connect('192.168.65.254', port)),
    proxyOtherHost: await settle(viaProxy('example.com')),
    proxyGithub: await settle(viaProxy('github.com')),
    proxyRegistry: await settle(viaProxy('registry.npmjs.org')),
    writeRoot: await sync(() => fs.writeFileSync('/pwned', 'x')),
    writeEtc: await sync(() => fs.writeFileSync('/etc/pwned', 'x')),
    writeRelease: await sync(() => fs.writeFileSync('/work/release/pwned', 'x')),
    writeTool: await sync(() => fs.writeFileSync('/opt/oaw/pwned', 'x')),
  }
  fs.writeFileSync(path.join(dir, `probe-${phase}.json`), JSON.stringify(r, null, 1))
  return r
}
module.exports = { run }
if (require.main === module) run(process.argv[2])
