export async function registerActions(actions) {
  const {
    actions: { callerOrigins, agentTools },
  } = await (await fetch('./agent-manifest.json')).json()
  for (const name of agentTools) {
    const description = {
      verify_digest:
        'Recompute SHA-256 and verify revision and release provenance',
      audit_policy_boundaries:
        'Check access denials, workflow effects and unchanged records',
      kanboard_evidence: 'Kanboard PHP release and capability directory',
      kanboard_rbac: 'Kanboard member and private project access checks',
      datasette_evidence: 'Datasette Python release, workflows and readiness',
      retailcheck_evidence:
        'RetailCheck Node.js release, workflows and billing boundary',
    }[name]
    actions.register({
      name,
      description,
      callerOrigins,
      availability: 'bridge',
      effect: 'read',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      slyData: {
        reads:
          name === 'verify_digest' || name === 'audit_policy_boundaries'
            ? ['reviewId']
            : [],
      },
      async execute(args, { slyData }) {
        const response = await fetch('./evidence-digests.json')
        if (!response.ok) throw Error('Evidence verification failed')
        const rows = await response.json()
        if (name.endsWith('_evidence'))
          return { releases: rows, reviewIdReceived: !!slyData?.reviewId }
        if (name === 'kanboard_rbac')
          return {
            releases: rows.map(({ title, digest, governance }) => ({
              title,
              digest,
              ...governance,
            })),
            reviewIdReceived: !!slyData?.reviewId,
          }
        return {
          reviewIdReceived: !!slyData?.reviewId,
          releases: rows.map(
            ({ title, digest, revision, governance, effects }) =>
              name === 'verify_digest'
                ? { title, digest, revision }
                : { title, ...governance, effects: [...new Set(effects)] },
          ),
        }
      },
    })
  }
}
