export const evidence = fetch('./evidence.json').then((r) => {
  if (!r.ok) throw Error('Evidence unavailable')
  return r.json()
})
export const eligible = (w) =>
  w.effect === 'read' && w.goals > 0 && w.verified === w.goals
export const candidates = (apps) =>
  apps.map(({ title, workflows }) => ({
    title,
    workflows: workflows.filter(eligible),
  }))
import { createBridge } from './bridge.mjs'
export const summaries = (apps) =>
  apps.map(({ title, coverage, verified, attempted }) => ({
    title,
    coverage,
    verified,
    attempted,
  }))
export function scenario(apps, { volume, hourlyRate }) {
  return apps.map(({ title, outcome }) => ({
    title,
    measured: outcome,
    assumptions: { volume, hourlyRate },
    illustrativeTimeValue:
      ((outcome.manualMs - outcome.agentMs) * volume * hourlyRate) / 3600000,
  }))
}
export function registerActions(actions) {
  const capabilities = []
  function read(name, description, run, properties = {}) {
    capabilities.push({
      name,
      description,
      effect: 'read',
      inputSchema: {
        type: 'object',
        properties,
        required: Object.keys(properties),
        additionalProperties: false,
      },
      execute: async (args) => structuredClone(run(await evidence, args)),
    })
  }
  read(
    'review_coverage',
    'Verified tasks and workflow coverage per release',
    summaries,
  )
  read(
    'inspect_release',
    'Workflows, access and patch digests for all releases',
    (apps) =>
      apps.map(({ title, digest, workflows }) => ({
        title,
        digest,
        workflows,
      })),
  )
  read(
    'list_candidates',
    'Reads verified on every recorded attempt',
    candidates,
  )
  read('review_readiness', 'Readiness by audit scope', (apps) =>
    apps.map(({ title, readiness: { score, scope } }) => ({
      title,
      score,
      scope,
    })),
  )
  read(
    'list_remediation_actions',
    'Failed checks and recommended changes',
    (apps) =>
      apps.map(({ title, readiness: { actions } }) => ({ title, actions })),
  )
  read(
    'compare_outcomes',
    'Measured browser milliseconds, payload reduction and prior trial comparison',
    (apps) =>
      apps.map(({ title, outcome, baseline }) => ({
        title,
        outcome,
        baseline,
      })),
  )
  read(
    'model_pilot_scenario',
    'Illustrative time value using supplied volume and hourly rate. No realized savings.',
    scenario,
    {
      volume: { type: 'integer', minimum: 1, maximum: 10000000 },
      hourlyRate: { type: 'number', minimum: 0, maximum: 100000 },
    },
  )
  capabilities.push({
    name: 'issue_pilot_charter',
    description:
      'Issue an immutable public pilot charter for a verified application. Include only public reviewer notes.',
    irreversible: true,
    effect: 'write',
    destination: location.origin + '/api/charters',
    inputSchema: {
      type: 'object',
      properties: {
        application: { type: 'string' },
        scope: { type: 'string', enum: ['read_only', 'read_and_draft'] },
        reviewerNote: { type: 'string' },
      },
      required: ['application', 'scope'],
      additionalProperties: false,
    },
    async execute(args, { requestId }) {
      const release = (await evidence).find((r) => r.title === args.application)
      if (!release) throw Error('Unknown release')
      const response = await fetch('/api/charters', {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId, digest: release.digest, ...args }),
      })
      if (!response.ok) throw Error('Charter rejected')
      return response.json()
    },
  })
  return createBridge(capabilities, { actions, confirmWrite: confirmAction })
}

export function confirmAction(items) {
  return new Promise((resolve) => {
    const dialog = document.createElement('dialog')
    const review = document.createElement('pre')
    review.style.whiteSpace = 'pre-wrap'
    review.style.overflowWrap = 'anywhere'
    review.textContent = items
      .map(
        (item) =>
          'website_' +
          item.action +
          ' to ' +
          (item.destination || item.origin + '/api/charters') +
          '\n' +
          JSON.stringify(item.arguments, null, 2),
      )
      .join('\n')
    dialog.setAttribute('aria-label', 'Review irreversible action')
    dialog.append(
      'Issue a permanent public charter? The reviewer note will be public.',
      review,
    )
    for (const label of ['Decline', 'Approve']) {
      const button = document.createElement('button')
      button.textContent = label
      button.onclick = () => dialog.close(label)
      dialog.append(button)
    }
    dialog.onclose = () => {
      dialog.remove()
      resolve(dialog.returnValue === 'Approve')
    }
    document.body.append(dialog)
    dialog.showModal()
  })
}
