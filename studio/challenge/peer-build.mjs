import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { build, peers } from './network.mjs'
import { directory } from './directory.mjs'
const key = process.env.PEER_NAME || 'governance_verifier'
const peer = peers[key]
if (!peer) throw Error('Unknown peer')
const out = build(key)
cpSync('challenge/peer', out, { recursive: true })
writeFileSync(out + '/evidence-digests.json', JSON.stringify(directory(key)))
writeFileSync(
  out + '/index.html',
  readFileSync(out + '/index.html', 'utf8')
    .replaceAll('SITE_ORIGIN', peer)
    .replaceAll('Governance verifier', key.replaceAll('_', ' ')),
)
writeFileSync(
  out + '/robots.txt',
  'User-agent: *\nAllow: /\nSitemap: ' + peer + '/sitemap.xml\n',
)
console.log(out)
