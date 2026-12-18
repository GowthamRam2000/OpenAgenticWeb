import http from 'node:http'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import { once } from 'node:events'
import ipaddr from 'ipaddr.js'

const limit = 2 * 1024 * 1024
const login = (url) =>
  /(?:^|[/?=&._-])(?:log[-_]?in|sign[-_]?in|auth|sso)(?:$|[/?=&._-])/i.test(
    url.pathname + url.search,
  )

// Validate every answer, then pin the transport to one of them. Preserve Host and TLS SNI.
export async function reader(input, allowLoopback, signal, observe) {
  if (
    typeof input !== 'string' ||
    input.length > 4096 ||
    !/^https?:\/\//i.test(input)
  )
    throw Error('Invalid URL')
  const base = new URL(input)
  if (
    base.username ||
    base.password ||
    !(
      base.protocol === 'https:' ||
      (allowLoopback && base.protocol === 'http:')
    )
  )
    throw Error('HTTPS without credentials required')
  const hostname = base.hostname.replace(/^\[|\]$/g, '')
  const addresses = await Promise.race([
    lookup(hostname, { all: true }),
    once(signal, 'abort').then(() => {
      throw Error('DNS timeout')
    }),
  ])
  for (const { address } of addresses) {
    const ip = ipaddr.process(address)
    if (allowLoopback && ip.range() === 'loopback') continue
    if (
      base.protocol !== 'https:' ||
      ip.range() !== 'unicast' ||
      (ip.kind() === 'ipv6' && !ip.match(ipaddr.parse('2000::'), 3))
    )
      throw Error('Non-public address')
  }
  const transport = base.protocol === 'https:' ? https : http
  async function request(url, accept) {
    const req = transport.get(url, {
      signal,
      agent: false,
      autoSelectFamily: false,
      lookup: (_, opts, done) =>
        done(null, addresses[0].address, addresses[0].family),
      headers: { accept, 'accept-encoding': 'identity' },
    })
    const [res] = await once(req, 'response')
    req.on('error', (error) => res.destroy(error))
    const chunks = []
    let bytes = 0
    for await (const chunk of res) {
      bytes += chunk.length
      if (bytes > limit) throw Error('Response exceeds 2 MiB')
      chunks.push(chunk)
    }
    return {
      url,
      status: res.statusCode,
      headers: res.headers,
      text: Buffer.concat(chunks).toString(),
    }
  }
  return async function get(path, accept = '*/*') {
    let url = new URL(path, base),
      auth = false
    for (let n = 0; n <= 4; n++) {
      if (url.origin !== base.origin || url.username || url.password)
        throw Error('Unsafe audit destination')
      const result = await request(url, accept)
      observe(result.text)
      if (
        ![301, 302, 303, 307, 308].includes(result.status) ||
        !result.headers.location
      )
        return { ...result, auth }
      url = new URL(result.headers.location, url)
      auth ||= login(url)
      if (auth && url.origin !== base.origin) return { ...result, auth }
    }
    throw Error('Redirect limit')
  }
}
