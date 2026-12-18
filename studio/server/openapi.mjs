export function openapi(origin, studio) {
  const paths = {}
  function add(path, method, summary, schema, media = 'application/json') {
    const operation = {
      summary,
      responses: {
        200: {
          description: 'Success',
          content: {
            [media]: {
              schema:
                media === 'application/json'
                  ? { type: 'object' }
                  : { type: 'string' },
            },
          },
        },
        default: { description: 'Invalid request or unavailable evidence' },
      },
    }
    if (schema)
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema } },
      }
    paths[path] = { [method]: operation }
    return operation
  }
  for (const [path, methods] of Object.entries({
    '/mcp': [
      'initialize',
      'notifications/initialized',
      'ping',
      'tools/list',
      'tools/call',
      'resources/list',
      'resources/read',
    ],
    '/a2a': ['agent/card', 'tasks/send', 'tasks/get'],
  })) {
    const op = add(path, 'post', 'JSON-RPC 2.0 ' + path, {
      type: 'object',
      required: ['jsonrpc', 'method'],
      properties: {
        jsonrpc: { const: '2.0' },
        method: { enum: methods },
        id: { type: ['integer', 'string'] },
        params: { type: 'object' },
      },
    })
    if (path === '/mcp')
      op.responses[202] = { description: 'Notification accepted' }
  }
  const routes = {
    '/.well-known/agent-card.json': 'A2A discovery',
    '/agent-manifest.json': 'WWAW manifest',
    '/openapi.json': 'API specification',
    ...(studio
      ? {
          '/api/portfolio': 'Fleet evidence',
          '/api/readiness': 'Active readiness report',
          '/api/drift': 'Drift replay evidence',
          '/api/policy': 'Active tiers and journal',
          '/api/pr-kit': 'Active release PR files',
          '/api/protocols': 'Client configuration',
          '/api/onboard/preflight': 'Repository eligibility',
        }
      : {
          '/mode': 'Inference availability',
          '/api/charters': 'Pilot charters',
          '/evidence.json': 'Synthetic release evidence',
        }),
  }
  for (const [path, title] of Object.entries(routes)) add(path, 'get', title)
  if (studio) {
    add(
      '/api/pr-kit.zip',
      'get',
      'Download release files',
      null,
      'application/zip',
    )
    const repo = { type: 'string' }
    paths['/api/onboard/preflight'].get.parameters = [
      { name: 'repo', in: 'query', required: true, schema: repo },
    ]
    add(
      '/api/onboard/dry-run',
      'post',
      'Stream zero-cost checks',
      { type: 'object', required: ['repo'], properties: { repo } },
      'text/event-stream',
    )
    add('/api/onboard/start', 'post', 'Check approval and budget', {
      type: 'object',
      required: ['repo', 'approved', 'maxUsd'],
      properties: {
        repo,
        approved: { const: true },
        maxUsd: { type: 'number', exclusiveMinimum: 0 },
      },
    })
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'OpenAgenticWeb ' + (studio ? 'Studio' : 'Flagship'),
      version: '1.0.0',
    },
    servers: [{ url: origin }],
    paths,
  }
}
