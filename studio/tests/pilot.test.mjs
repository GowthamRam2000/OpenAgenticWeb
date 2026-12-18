import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { project } from '../challenge/project.mjs'
const patch = 'sample'
const digest = createHash('sha256').update(patch).digest('hex')
const capability = { label: 'Queue', effect: 'read', source: 'private' }
const state = { digest, title: 'Test', capabilities: [capability] }
const report = {
  digest,
  title: 'Test',
  agent: { goals: 2, verified: 1 },
  workflows: [{ ...capability, goals: 2, verified: 1, answer: 'private' }],
}
test('Only aggregate evidence leaves the release', () => {
  const output = project(state, report, patch)
  assert(!JSON.stringify(output).includes('private'))
  assert.equal(output.workflows[0].verified, 1)
})
test('Reject unrelated patches, mismatched totals and missing workflows', () => {
  assert.throws(() => project(state, report, 'different'))
  for (const override of [
    { digest: 'different' },
    { agent: { goals: 2, verified: 2 } },
    { workflows: [] },
    { workflows: [...report.workflows, ...report.workflows] },
  ])
    assert.throws(() => project(state, { ...report, ...override }, patch))
})
