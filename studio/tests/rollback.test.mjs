import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  cpSync,
  mkdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { releases } from '../server/releases.mjs'
const load = (f) => JSON.parse(readFileSync(f))
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
test('baseline files and trial evidence match published SHA-256', () => {
  const sums = load('reports/baseline-checksums.json')
  assert.equal(Object.keys(sums).length, 8)
  for (const [file, digest] of Object.entries(sums))
    assert.equal(
      hash(file.replace('studio/releases/', 'releases-baseline/')),
      digest,
    )
})
for (const name of ['kanboard', 'datasette-f6311732-3001']) {
  test(
    name + ' promotion, rollback and re-promotion preserve exact patch bytes',
    async (t) => {
      const root = mkdtempSync(join(tmpdir(), 'release-'))
      t.after(() => rmSync(root, { recursive: true, force: true }))
      const profile = load('projects/' + name + '.json')
      const release = join(root, profile.release)
      const baseline = join(root, 'releases-baseline', name)
      cpSync('releases-baseline/' + name, baseline, { recursive: true })
      mkdirSync(release, { recursive: true })
      const v = releases({ ...profile, release })
      const old = v.archive(baseline),
        next = v.archive(profile.release)
      assert.notEqual(old.digest, next.digest)
      const pointer = join(root, 'active')
      const open = async () => ({})
      for (const digest of [next.digest, old.digest, next.digest]) {
        await v.activate(digest, pointer, open)
        assert.equal(
          hash(readFileSync(pointer, 'utf8') + '/conversion.patch'),
          digest,
        )
        const list = v.list(digest)
        assert.equal(list.length, 2)
        assert.equal(list.find((r) => r.active).digest, digest)
        assert.equal(
          list.find((r) => r.digest === next.digest).delta,
          name === 'kanboard' ? 7 : 3,
        )
      }
      const prior = readFileSync(pointer, 'utf8')
      await assert.rejects(
        v.activate(old.digest, pointer, async () => {
          throw Error('launch failed')
        }),
        /launch failed/,
      )
      await assert.rejects(v.activate('../', pointer, open))
      const path = join(release, 'history', old.digest)
      writeFileSync(
        path + '/state.json',
        JSON.stringify({ ...old, verified: null }),
      )
      await assert.rejects(v.activate(old.digest, pointer, open), /Unverified/)
      cpSync(baseline + '/state.json', path + '/state.json')
      writeFileSync(path + '/tools.js', 'changed')
      await assert.rejects(
        v.activate(old.digest, pointer, open),
        /Snapshot changed/,
      )
      writeFileSync(path + '/conversion.patch', 'tampered')
      await assert.rejects(v.activate(old.digest, pointer, open), /altered/)
      assert.equal(readFileSync(pointer, 'utf8'), prior)
    },
  )
}
