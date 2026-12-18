import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { runProfile, retail } from './profile-worker.mjs'
import { load } from 'cheerio'
import {
  profile,
  launch,
  hash,
  json,
  read,
  snapshot,
  apply,
} from './project.mjs'
import { activeDir } from './governance.mjs'
import { prepare } from './runtime.mjs'
import { auditPublicUrl } from './readiness-engine.mjs'
import { remediationPack } from './remediation.mjs'

const paths = new Set([
  'llms.txt',
  'llms-full.txt',
  'robots.txt',
  'sitemap.xml',
  'agent-manifest.json',
  'links.json',
  'review.network.json',
  '.well-known/agent-card.json',
  '.well-known/nsdeploy.json',
])
async function overlay(url, before, state) {
  const target = new URL(url)
  let files, headers
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, target)
      if (
        req.method !== 'GET' ||
        path.origin !== target.origin ||
        path.username ||
        path.password
      )
        return res.writeHead(403).end()
      const key = path.pathname.slice(1)
      if (paths.has(key)) {
        if (key === 'agent-manifest.json')
          res.setHeader(
            'Access-Control-Allow-Origin',
            headers['Access-Control-Allow-Origin'],
          )
        res.setHeader(
          'Content-Type',
          key.endsWith('.json')
            ? 'application/json'
            : key.endsWith('.xml')
              ? 'application/xml'
              : 'text/plain',
        )
        return res.end(files[key])
      }
      const upstream = await fetch(path, {
        redirect: 'manual',
        headers: { accept: req.headers.accept ?? '*/*' },
      })
      res.statusCode = upstream.status
      for (const key of [
        'content-type',
        'x-robots-tag',
        'location',
        'last-modified',
      ])
        if (upstream.headers.has(key))
          res.setHeader(key, upstream.headers.get(key))
      if (path.href !== target.href || !upstream.ok)
        return res.end(Buffer.from(await upstream.arrayBuffer()))
      const $ = load(await upstream.text()),
        head = load(files['schema-jsonld.html'])
      $('html').attr('lang', head('html').attr('lang'))
      $('head').append(head('head').html())
      res.setHeader('Last-Modified', headers['Last-Modified'])
      res.end($.html())
    } catch {
      res.writeHead(502).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const publicUrl =
      'http://127.0.0.1:' + server.address().port + target.pathname
    files = remediationPack(
      {
        ...before,
        publicUrl,
        verifiedCapabilities: Object.keys(state.evidence),
      },
      state,
    )
    headers = JSON.parse(files['headers.json'])
    const after = await auditPublicUrl(publicUrl, { allowLoopback: true })
    assert.equal(after.scope, 'public')
    assert(after.score >= 88 && after.band === 'Agent-ready' && after.llmsFull)
    return after
  } finally {
    server.close()
  }
}

async function measure() {
  const dir = activeDir(profile)
  const state = json(dir + '/state.json')
  assert(state.verified && state.revision === profile.revision)
  assert.equal(state.digest, hash(read(dir + '/conversion.patch')))
  const tmp = mkdtempSync('runs/uplift-'),
    folder = tmp + '/app'
  let app
  try {
    snapshot(folder)
    apply(folder, dir)
    const protectedApp = profile.runtime === 'php'
    app = protectedApp ? await launch(folder) : await prepare(folder, dir)
    const markers = protectedApp
      ? Object.values(
          (await import('../' + profile.acceptance)).seed(folder, true),
        )
          .flat()
          .filter((v) => typeof v === 'string')
      : []
    const before = await auditPublicUrl(app.url, {
      allowLoopback: true,
      markers,
    })
    const result = { app: state.title, digest: state.digest, before }
    if (protectedApp) {
      assert(markers.length)
      assert.equal(before.scope, 'protected')
      assert.deepEqual(before.protection, {
        authBoundary: true,
        noindex: true,
        recordIndicators: false,
        guarded: true,
      })
      return { ...result, markersChecked: markers.length, overlay: false }
    }
    assert.equal(before.scope, 'public')
    assert(before.publicUrl)
    const after = await overlay(app.url, before, state)
    for (const audit of [before, after])
      audit.publicUrl = new URL(audit.publicUrl).pathname
    return { ...result, after, overlay: true }
  } finally {
    app?.child.kill()
    rmSync(tmp, { recursive: true, force: true })
  }
}

export async function measureUplift() {
  const apps = await Promise.all(
    ['datasette-f6311732-3001', retail, 'kanboard'].map((id) =>
      runProfile('geo-uplift', id),
    ),
  )
  const summary = apps.map(({ app, digest, before, after }) => ({
    app,
    digest,
    scope: before.scope,
    before: before.score,
    after: after?.score ?? null,
    band: after?.band ?? 'Protected',
  }))
  return { at: new Date().toISOString(), summary, apps }
}
if (import.meta.main) {
  if (process.argv[2] === '--measure')
    console.log(JSON.stringify(await measure()))
  else {
    const result = await measureUplift()
    writeFileSync(
      'reports/geo-uplift.json',
      JSON.stringify(result, null, 2) + '\n',
    )
    console.log(result.summary)
  }
}
