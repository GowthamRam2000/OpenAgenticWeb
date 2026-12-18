// Browser adapter for the read-only evidence tools published by Studio.
async function invoke(name, args) {
  const response = await fetch(new URL('/mcp', import.meta.url), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: crypto.randomUUID(),
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  })
  const { result, error } = await response.json()
  if (!response.ok || error || result.isError)
    throw Error(error?.message || 'Evidence unavailable')
  return result
}
export const confirmWrite = () => false
export const handlers = Object.fromEntries(
  (
    await (await fetch(new URL('/api/protocols', import.meta.url))).json()
  ).mcp.tools.map(({ name }) => [name, (args) => invoke(name, args)]),
)
