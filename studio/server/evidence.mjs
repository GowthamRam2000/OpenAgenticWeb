import { isDeepStrictEqual } from 'node:util'

// Capture early replies until Chrome returns its invocation identifier.
// One deadline covers both the command and the tool response.
export async function invokeBrowser(cdp, params, timeout = 8000) {
  let receive, timer, id
  const early = new Map()
  const response = new Promise((resolve) => {
    receive = resolve
  })
  const event = 'WebMCP.toolResponded'
  function onReply(reply) {
    if (id === undefined) early.set(reply.invocationId, reply)
    else if (reply.invocationId === id) receive(reply)
  }
  cdp.on(event, onReply)
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Browser tool timed out')), timeout)
  })
  try {
    const sent = await Promise.race([
      cdp.send('WebMCP.invokeTool', params),
      deadline,
    ])
    id = sent.invocationId
    if (id == null) throw Error('Missing invocation identifier')
    return early.get(id) ?? (await Promise.race([response, deadline]))
  } finally {
    clearTimeout(timer)
    cdp.off(event, onReply)
  }
}

export function exactAnswer(output, answer) {
  try {
    const actual = JSON.parse(output)
    return actual?.ok === true && isDeepStrictEqual(actual, JSON.parse(answer))
  } catch {
    return false
  }
}

export function containsRow(cells, fields) {
  if (!Array.isArray(cells) || !fields.length || cells.length < fields.length)
    return false
  return fields.every((v, i) => cells[cells.length - fields.length + i] === v)
}

export function rowsMatch(actual, expected) {
  if (!expected.length || actual.length !== expected.length) return false
  const remaining = actual.slice()
  for (const row of expected) {
    const i = remaining.findIndex((cells) => containsRow(cells, row))
    if (i === -1) return false
    remaining.splice(i, 1)
  }
  return true
}
