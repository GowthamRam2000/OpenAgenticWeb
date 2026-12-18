// The job lane registers here so this module never loads a browser.
let lane = null
export function registerLane(jobs) {
  lane = jobs
}
const laneReplies = {
  401: { description: 'No lane session' },
  403: { description: 'Switched off by policy or denied by the application' },
  413: { description: 'Request too large' },
  429: { description: 'Rate limit reached' },
}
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
          '/api/onboard/status/{intakeId}': 'Paid conversion progress',
          '/api/drift/history': 'Upstream change replay',
          '/api/intake/funnel': 'Unseen repository funnel',
          '/api/assurance': 'Signed evidence check results',
        }
      : {
          '/mode': 'Inference availability',
          '/api/charters': 'Pilot charters',
          '/evidence.json': 'Test release evidence',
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
    add(
      '/api/assurance.zip',
      'get',
      'Download signed evidence pack',
      null,
      'application/zip',
    )
    paths['/api/onboard/status/{intakeId}'].get.parameters = [
      {
        name: 'intakeId',
        in: 'path',
        required: true,
        schema: { type: 'string', pattern: '^[0-9a-f]{24}$' },
      },
    ]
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
    add(
      '/api/onboard/start',
      'post',
      'Check approval and budget; start a paid conversion for an unseen repository',
      {
        type: 'object',
        required: ['repo', 'approved', 'maxUsd'],
        properties: {
          repo,
          rev: { type: 'string', pattern: '^[0-9a-f]{40}$' },
          approved: { const: true },
          maxUsd: { type: 'number', exclusiveMinimum: 0 },
        },
      },
    )
  }
  const jobs = studio && lane ? lane() : null
  if (jobs) {
    const security = [{ lane: [] }]
    const secure = (op) =>
      Object.assign(
        op,
        { security },
        op.responses && {
          responses: { ...op.responses, ...laneReplies },
        },
      )
    add('/lane/sessions', 'post', 'Open a lane session as the calling user', {
      type: 'object',
      properties: {
        username: { type: 'string', minLength: 1, maxLength: 128 },
        password: { type: 'string', minLength: 1, maxLength: 256 },
      },
      additionalProperties: false,
    }).responses[201] = { description: 'Session token' }
    paths['/lane/sessions'].delete = secure({
      summary: 'Close the lane session',
      responses: { 204: { description: 'Closed' } },
    })
    secure(
      add('/lane/mcp', 'post', 'JSON-RPC 2.0 approved jobs', {
        type: 'object',
        required: ['jsonrpc', 'method'],
        properties: {
          jsonrpc: { const: '2.0' },
          method: {
            enum: [
              'initialize',
              'notifications/initialized',
              'ping',
              'tools/list',
              'tools/call',
            ],
          },
          id: { type: ['integer', 'string'] },
          params: { type: 'object' },
        },
      }),
    )
    secure(add('/lane/jobs', 'get', 'Approved read and draft jobs'))
    for (const job of jobs) {
      const op = secure(
        add('/lane/jobs/' + job.name, 'post', job.description, job.inputSchema),
      )
      op.operationId = job.name
      op['x-oaw-effect'] = job.effect
      op.responses[404] = { description: 'No such approved job' }
      secure(
        add(
          '/lane/jobs/' + job.name + '/calls',
          'get',
          'Call log for ' + job.name,
        ),
      )
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'OpenAgenticWeb ' + (studio ? 'Studio' : 'Flagship'),
      version: '1.0.0',
    },
    servers: [{ url: origin }],
    paths,
    ...(jobs && {
      components: {
        securitySchemes: { lane: { type: 'http', scheme: 'bearer' } },
      },
    }),
  }
}
