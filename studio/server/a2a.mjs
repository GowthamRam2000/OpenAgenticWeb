import { randomUUID } from 'node:crypto'
import { execute, tools, requireParams, RpcError } from './mcp.mjs'
import { profiles } from './portfolio-store.mjs'

export function card(origin) {
  return {
    name: 'OpenAgenticWeb',
    description:
      'Read verified release evidence. Send a data part with name and arguments, or ask about the fleet, drift or an application.',
    url: origin + '/a2a',
    version: '1.0.0',
    capabilities: { streaming: false },
    defaultInputModes: ['text', 'data'],
    defaultOutputModes: ['text', 'data'],
    skills: tools.map(({ name, description }) => ({
      id: name,
      name,
      description,
      tags: ['read'],
    })),
  }
}
function request(params) {
  const parts = params.message?.parts
  requireParams(Array.isArray(parts) && parts.length)
  const data = parts.find((p) => p?.type === 'data')?.data
  if (data) return [data.name ?? data.skill, data.arguments ?? {}]
  const text = parts.find((p) => p?.type === 'text')?.text
  requireParams(typeof text === 'string' && text.trim())
  const app = profiles.find((p) => text.toLowerCase().includes(p.key))
  const name =
    params.skillId ??
    tools.find((t) => text.includes(t.name))?.name ??
    (/drift|repair/i.test(text)
      ? 'get_drift_repair_evidence'
      : /policy/i.test(text)
        ? 'get_policy_matrix'
        : app
          ? 'inspect_application'
          : 'fleet_overview')
  return [
    name,
    params.arguments ??
      (app && !['fleet_overview', 'get_drift_repair_evidence'].includes(name)
        ? { application: app.key }
        : {}),
  ]
}
export function agent(origin) {
  const tasks = new Map()
  return async (method, params) => {
    if (method === 'agent/card') return card(origin)
    if (method === 'tasks/get') {
      if (!tasks.has(params.id)) throw new RpcError(-32001, 'Task not found')
      return tasks.get(params.id)
    }
    if (method !== 'tasks/send') throw new RpcError(-32601, 'Method not found')
    const id = params.id ?? randomUUID()
    requireParams(
      typeof id === 'string' &&
        id.length > 0 &&
        id.length <= 128 &&
        !tasks.has(id),
    )
    const [name, args] = request(params)
    const data = await execute(name, args)
    const task = {
      id,
      status: { state: 'completed', timestamp: new Date().toISOString() },
      artifacts: [
        {
          name,
          parts: [
            { type: 'text', text: JSON.stringify(data) },
            { type: 'data', data },
          ],
        },
      ],
    }
    requireParams(!tasks.has(id))
    if (tasks.size >= 64) tasks.delete(tasks.keys().next().value)
    tasks.set(id, task)
    return task
  }
}
