import assert from 'node:assert/strict'
export function businessCopy(text, view) {
  assert.doesNotMatch(text, /SHA-256|[a-f0-9]{10,}|\b(?:P4|MTTR)\b/i, view)
}
