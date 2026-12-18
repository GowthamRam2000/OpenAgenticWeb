const id = /^[a-zA-Z_][a-zA-Z0-9_]{0,55}$/
function check(ok, message) {
  if (!ok) throw Error(message)
}
function validate(s, v, path = 'arguments') {
  const type = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v
  check(
    (s.type === 'integer' ? Number.isInteger(v) : type === s.type) &&
      (type !== 'number' || Number.isFinite(v)),
    'Invalid ' + path,
  )
  if (type === 'object') {
    for (const key of s.required || [])
      check(Object.hasOwn(v, key), 'Missing ' + key)
    for (const [k, x] of Object.entries(v)) {
      if (Object.hasOwn(s.properties || {}, k))
        validate(s.properties[k], x, path + '.' + k)
      else check(s.additionalProperties !== false, 'Unexpected ' + k)
    }
  }
  if (type === 'array' && s.items)
    v.forEach((x) => validate(s.items, x, path + '[]'))
  if (s.enum) check(s.enum.includes(v), 'Invalid ' + path)
  if (type === 'number')
    check(
      v >= (s.minimum ?? -Infinity) && v <= (s.maximum ?? Infinity),
      'Out of range',
    )
}
export function createBridge(
  capabilities,
  {
    modelContext = globalThis.navigator?.modelContext ??
      globalThis.document?.modelContext,
    actions,
    registry,
    scope,
    origin = globalThis.location?.origin,
    confirmWrite,
    events = globalThis,
  } = {},
) {
  if (registry) {
    check(scope?.base && scope.network, 'Registry scope required')
    actions = { register: (definition) => registry.register(scope, definition) }
  }
  const tools = new Map()
  for (const c of capabilities) {
    const {
      name,
      description,
      inputSchema,
      effect = 'read',
      execute,
      destination,
    } = c
    check(
      typeof name === 'string' &&
        id.test(name) &&
        inputSchema?.type === 'object' &&
        description &&
        !tools.has(name) &&
        typeof execute === 'function' &&
        ['read', 'draft', 'write', 'write-confirm'].includes(effect),
      'Invalid capability',
    )
    const irreversible = c.irreversible === true
    const tool = {
      name,
      description,
      inputSchema,
      async execute(input = {}, context = {}) {
        if (irreversible) {
          const args = structuredClone(input)
          validate(inputSchema, args)
          if (
            !destination ||
            (await confirmWrite?.([
              {
                action: name,
                origin,
                destination,
                arguments: structuredClone(args),
              },
            ])) !== true
          )
            return { ok: false, status: 'declined' }
          return execute(args, {
            origin,
            destination,
            requestId: crypto.randomUUID(),
          })
        }
        const start = performance.now(),
          receipt = {
            requestId: context.requestId || crypto.randomUUID(),
            origin,
            action: name,
            effect,
            status: 'rejected',
          }
        try {
          const args = structuredClone(input)
          validate(inputSchema, args)
          if (effect.startsWith('write')) {
            check(
              typeof destination === 'string' &&
                destination.length &&
                (await confirmWrite?.({
                  ...receipt,
                  destination,
                  arguments: structuredClone(args),
                })) === true,
              'Confirmation required',
            )
          }
          const result = await execute(args, {
            destination,
            origin,
            requestId: receipt.requestId,
          })
          receipt.status = 'ok'
          return { result, receipt }
        } finally {
          receipt.ms = performance.now() - start
          events?.dispatchEvent?.(
            new CustomEvent('oaw:interaction', { detail: { ...receipt } }),
          )
        }
      },
    }
    tools.set(name, tool)
    modelContext?.registerTool(tool)
    // The WWAW registry confirms its immutable plan before calling execute.
    if (irreversible)
      actions?.register({ ...tool, effect: 'irreversible', execute })
    else
      actions?.register({
        ...tool,
        effect: effect === 'read' ? 'read' : 'write',
      })
  }
  return tools
}
export function validateManifestBundle({ manifest, links, network }) {
  check(
    !/\$\{/.test(JSON.stringify({ manifest, links, network })),
    'Unresolved substitution',
  )
  const [entry] = manifest.networks
  check(
    manifest.networks.length === 1 &&
      typeof entry.name === 'string' &&
      id.test(entry.name) &&
      entry.front_man &&
      entry.hocon,
    'Invalid network',
  )
  const policy = manifest.peer_policy
  const validOrigin = (x) => /^https?:\/\//.test(x) && new URL(x).origin === x
  check(
    ['closed', 'allowlist', 'open'].includes(policy.mode) &&
      Array.isArray(policy.deny_origins) &&
      policy.deny_origins.every(validOrigin) &&
      Array.isArray(manifest.allowed_peers) &&
      manifest.allowed_peers.every(validOrigin),
    'Invalid peer policy',
  )
  const peers = links.networks[entry.name]
  check(
    links.version === 1 &&
      peers &&
      typeof peers === 'object' &&
      !Array.isArray(peers),
    'Invalid links',
  )
  for (const [slot, target] of Object.entries(peers)) {
    const url = new URL(target)
    check(
      Object.hasOwn(network.link_slots || {}, slot) &&
        validOrigin(url.origin) &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        url.pathname !== '/' &&
        !policy.deny_origins.includes(url.origin) &&
        (policy.mode === 'open' ||
          (policy.mode === 'allowlist' &&
            manifest.allowed_peers.includes(url.origin))),
      'Invalid peer',
    )
  }
  const names = new Set(network.tools.map((t) => t.name))
  check(names.size === network.tools.length, 'Duplicate names')
  const agents = network.tools.filter((t) => t.function)
  const referenced = new Set(agents.flatMap((a) => a.tools || []))
  const roots = agents.filter((a) => !referenced.has(a.name))
  check(
    roots.length === 1 && roots[0].name === entry.front_man,
    'Invalid front_man',
  )
  for (const t of network.tools) {
    check(
      typeof t.name === 'string' &&
        /^\w+$/.test(t.name) &&
        (t.function || t.toolbox),
      'Invalid tool',
    )
    if (t.toolbox?.startsWith('website_'))
      check(
        t.name === t.toolbox &&
          manifest.actions.agentTools.includes(t.toolbox.slice(8)),
        'Unknown action',
      )
    for (const ref of t.tools || [])
      check(
        names.has(ref) || Object.hasOwn(peers, ref),
        'Unknown reference ' + ref,
      )
  }
  return true
}
export function agent(name, description, tools, instructions = description) {
  return {
    name,
    function: {
      description,
      parameters: {
        type: 'object',
        properties: { request: { type: 'string' } },
        required: ['request'],
      },
    },
    instructions,
    tools,
  }
}
export function generateWWAWArtifacts({
  name = 'website',
  brand = name,
  description = brand,
  origin,
  capabilities,
  agents,
  peers = {},
  sample_queries = ['What can I review?'],
  model = 'site',
  file = name,
}) {
  check(
    /^https?:\/\//.test(origin) &&
      [name, file].every((n) => typeof n === 'string' && id.test(n)) &&
      new URL(origin).origin === origin,
    'Invalid site',
  )
  const agentTools = capabilities.map((c) => c.name)
  check(
    agentTools.every((n) => typeof n === 'string' && id.test(n)),
    'Invalid name',
  )
  const tools = agentTools.map((n) => 'website_' + n)
  agents ??= [
    agent('coordinator', description, [...tools, ...Object.keys(peers)]),
  ]
  const hocon = './' + file + '.network.json'
  const manifest = {
    brand,
    networks: [
      { name, front_man: agents[0].name, hocon, description, sample_queries },
    ],
    allowed_peers: [
      ...new Set(Object.values(peers).map((url) => new URL(url).origin)),
    ],
    peer_policy: {
      mode: Object.keys(peers).length ? 'allowlist' : 'closed',
      deny_origins: [],
    },
    llm_router: {
      base_url: origin + '/inference/v1',
      mock: false,
      publisher_funded: true,
    },
    actions: { version: 1, module: './site-actions.js', agentTools },
    deployment: {
      mode: 'static',
      self_contained_runtime: true,
      browser_mock: false,
      direct_byok: false,
    },
  }
  const irreversible = capabilities
    .filter((c) => c.irreversible === true)
    .map((c) => c.name)
  if (irreversible.length) manifest.actions.effects = { irreversible }
  const links = { version: 1, networks: { [name]: peers } }
  const network = {
    metadata: { description, sample_queries },
    llm_config: { model_name: model },
    max_steps: 8,
    link_slots: Object.fromEntries(Object.keys(peers).map((k) => [k, {}])),
    tools: [...agents, ...tools.map((name) => ({ name, toolbox: name }))],
  }
  validateManifestBundle({ manifest, links, network })
  return {
    'agent-manifest.json': manifest,
    'links.json': links,
    [hocon.slice(2)]: network,
    '.well-known/agent-card.json': {
      name: brand,
      description,
      url: origin + '/' + name,
      version: '1.0.0',
      capabilities: { streaming: false },
      defaultInputModes: ['text'],
      defaultOutputModes: ['text'],
      skills: capabilities.map((c) => ({
        id: c.name,
        name: c.name,
        description: c.description,
        tags: [c.effect || 'read'],
      })),
    },
    '.well-known/nsdeploy.json': {
      manifest: origin + '/agent-manifest.json',
      networks: manifest.networks,
    },
    'llms.txt':
      '# ' +
      brand +
      '\n\n' +
      description +
      '\n\n- [Network manifest](' +
      origin +
      '/agent-manifest.json)\n',
    'site-actions.js': `import {createBridge} from './bridge.mjs'
import {handlers,confirmWrite} from './handlers.js'
export function registerActions(actions){return createBridge(${JSON.stringify(capabilities)}.map(c=>({...c,execute:handlers[c.name]})),{actions,confirmWrite})}`,
  }
}
