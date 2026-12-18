import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { profile, launch, hash, json, read } from './project.mjs'
import { prepare } from './runtime.mjs'
import { auditPublicUrl } from './readiness-engine.mjs'

const dir = profile.release
const state = json(dir + '/state.json')
assert(state.verified && state.revision === profile.revision)
assert.equal(state.digest, hash(read(dir + '/conversion.patch')))
const tmp = mkdtempSync('runs/readiness-')
let app
try {
  execFileSync('unzip', ['-q', dir + '/converted.zip', '-d', tmp])
  assert.equal(hash(read(tmp + '/release/conversion.patch')), state.digest)
  const folder = tmp + '/app'
  let markers = []
  if (profile.acceptance) {
    app = await launch(folder)
    const { seed } = await import('../' + profile.acceptance)
    markers = Object.values(seed(folder, true))
      .flat()
      .filter((v) => typeof v === 'string')
  } else {
    app = await prepare(folder, dir)
    markers = [app.token]
  }
  const result = await auditPublicUrl(app.url, { allowLoopback: true, markers })
  if (result.publicUrl) result.publicUrl = new URL(result.publicUrl).pathname
  result.digest = state.digest
  result.verifiedCapabilities = state.capabilities
    .filter((c) => c.effect !== 'manual' && state.evidence?.[c.name])
    .map((c) => c.name)
  writeFileSync(dir + '/readiness.json', JSON.stringify(result, null, 2) + '\n')
  console.log(state.title, result.score, result.summary, result.protection)
} finally {
  app?.child.kill()
  rmSync(tmp, { recursive: true, force: true })
}
