import { createHash, randomUUID } from 'node:crypto'
import {
  readFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  copyFileSync,
  renameSync,
  rmSync,
  mkdtempSync,
} from 'node:fs'
import { join, dirname, basename } from 'node:path'

const read = (dir, file) => readFileSync(join(dir, file))
const json = (dir, file) => JSON.parse(read(dir, file))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
function verified(dir, revision, digest) {
  const state = json(dir, 'state.json')
  if (
    !state.verified ||
    !Number.isFinite(Date.parse(state.verified)) ||
    state.revision !== revision ||
    state.digest !== digest ||
    hash(read(dir, 'conversion.patch')) !== digest ||
    state.capabilities.some(
      (c) => c.effect !== 'manual' && !state.evidence?.[c.name],
    )
  )
    throw Error('Unverified or altered release')
  return state
}
function files(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (e) =>
        e.isFile() &&
        /\.(json|js|lock|patch)$/.test(e.name) &&
        e.name !== 'seal.json',
    )
    .map((e) => e.name)
    .sort()
}
const seal = (dir) =>
  Object.fromEntries(files(dir).map((f) => [f, hash(read(dir, f))]))
const coverage = (state) => ({
  enabled: state.capabilities.filter((c) => c.effect !== 'manual').length,
  total: state.capabilities.length,
})
export function releases(profile) {
  const { release, revision } = profile
  const history = join(release, 'history')
  const baseline = join(dirname(release) + '-baseline', basename(release))
  function version(digest) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw Error('Invalid digest')
    const path = join(history, digest)
    const state = verified(path, revision, digest)
    if (JSON.stringify(seal(path)) !== JSON.stringify(json(path, 'seal.json')))
      throw Error('Snapshot changed')
    return { state, path }
  }
  function archive(dir) {
    const { digest } = json(dir, 'state.json')
    verified(dir, revision, digest)
    mkdirSync(history, { recursive: true })
    const target = join(history, digest)
    if (!existsSync(target)) {
      const tmp = mkdtempSync(join(history, '.stage-'))
      try {
        for (const f of files(dir)) copyFileSync(join(dir, f), join(tmp, f))
        verified(tmp, revision, digest)
        writeFileSync(
          join(tmp, 'seal.json'),
          JSON.stringify(seal(tmp), null, 2),
        )
        renameSync(tmp, target)
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    }
    return version(digest).state
  }
  function list(active) {
    const before = existsSync(baseline)
      ? coverage(
          verified(baseline, revision, json(baseline, 'state.json').digest),
        )
      : null
    if (!existsSync(history)) return []
    return readdirSync(history)
      .filter((d) => /^[a-f0-9]{64}$/.test(d))
      .map((digest) => {
        const { state } = version(digest)
        const after = coverage(state)
        return {
          digest,
          id: state.id,
          verified: state.verified,
          active: digest === active,
          before,
          after,
          delta: after.enabled - (before?.enabled ?? 0),
        }
      })
  }
  async function activate(digest, pointer, open) {
    const { path } = version(digest)
    // Trials, exports and re-verification write only to a disposable copy.
    const dir = join(
      dirname(pointer),
      String(Date.now()) + String(process.hrtime.bigint()),
    )
    mkdirSync(dir)
    const tmp = pointer + '.' + randomUUID()
    let portal
    try {
      for (const f of files(path)) copyFileSync(join(path, f), join(dir, f))
      const state = verified(dir, revision, digest)
      if (JSON.stringify(seal(dir)) !== JSON.stringify(json(path, 'seal.json')))
        throw Error('Snapshot changed')
      portal = await open(dir)
      verified(dir, revision, digest)
      writeFileSync(tmp, dir)
      renameSync(tmp, pointer)
      return { dir, state, portal }
    } catch (e) {
      portal?.child?.kill()
      rmSync(tmp, { force: true })
      rmSync(dir, { recursive: true, force: true })
      throw e
    }
  }
  return { archive, list, activate }
}
