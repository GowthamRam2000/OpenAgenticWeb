import { readFileSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'
import { createHash } from 'node:crypto'
import { activeDir, governance, portfolio } from './governance.mjs'
import { releases } from './releases.mjs'
import { policy } from './policy.mjs'

export const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const json = (path) => JSON.parse(readFileSync(path))
export const profiles = readdirSync('projects')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => {
    const p = json('projects/' + f)
    const title = json(p.release + '/state.json').title
    return {
      ...p,
      key: title.toLowerCase().replace(/[^a-z0-9_-]+/g, '-'),
      title,
    }
  })
export function application(name) {
  return profiles.find(
    (p) =>
      typeof name === 'string' &&
      [
        p.key,
        p.title.toLowerCase(),
        basename(p.checkout),
        basename(p.release),
      ].includes(name.toLowerCase()),
  )
}
export function inspect(name) {
  const p = application(name)
  if (!p) throw Error('Unknown application')
  const dir = activeDir(p)
  const report = governance(p, dir)
  const state = json(dir + '/state.json')
  const manifest = json(dir + '/manifest.json')
  const workflows = manifest.capabilities.filter((c) => c.effect !== 'manual')
  if (
    state.digest !== report.governance.digest ||
    workflows.some((c) => !Object.hasOwn(state.evidence, c.name))
  )
    throw Error('Incomplete evidence')
  return {
    application: p.key,
    manifest,
    workflows,
    ...report,
    policy: policy(state),
    history: releases(p).list(state.digest),
  }
}
export function verifiedPatch(app) {
  const patch = readFileSync(
    activeDir(application(app.application)) + '/conversion.patch',
  )
  if (sha256(patch) !== app.governance.digest) throw Error('Release changed')
  return patch
}
export function drift() {
  const { ledger, usage, ...report } = json('reports/drift-repair.json')
  return report
}
export const uplift = () => json('reports/geo-uplift.json').summary
export const safety = () => json('reports/safety-eval.json')

export async function federation(studio) {
  const { origin, peers, directories, hubAgents } =
    await import('../challenge/network.mjs')
  const { charters } = await import('../challenge/charters.mjs')
  const report = json('reports/federation-bench.json')
  const metrics = ({
    ms,
    roundTrips,
    bodyBytes,
    jsonBytes,
    chainLength,
    leaks,
  }) => ({ ms, roundTrips, bodyBytes, jsonBytes, chainLength, leaks })
  return {
    origin,
    agents: hubAgents().map(({ name, tools }) => ({ name, tools })),
    peers: Object.entries(peers).map(([name, origin]) => ({
      name,
      origin,
      actions: directories[name],
      receipts: report.parallel.chain.filter(
        (entry) =>
          entry.network === name &&
          entry.peerOrigin === origin &&
          entry.receipt.status === 'succeeded',
      ).length,
    })),
    entryPoints: {
      mcp: studio + '/mcp',
      a2a: studio + '/a2a',
      webmcp: studio + '/bridge.mjs',
    },
    consent: {
      perOrigin: true,
      privateFields: 'Explicit opt-in only',
      forwardCredentials: false,
    },
    charterCount: charters(null, origin).length,
    benchmark: {
      at: report.at,
      peers: report.peers,
      sequential: metrics(report.sequential),
      parallel: metrics(report.parallel),
    },
  }
}

export function fleet() {
  const data = portfolio()
  return {
    ...data,
    apps: data.apps.map((a) => ({ ...a, key: application(a.title).key })),
    uplift: uplift(),
    safety: safety().summary,
    mttrSeconds: drift().mttrSeconds,
  }
}
