import { releases } from './project.mjs'
export function directory(key) {
  const apps = releases()
  if (key === 'governance_verifier')
    return apps.map(({ title, revision, digest, governance, workflows }) => ({
      title,
      revision,
      digest,
      governance,
      effects: workflows.map((w) => w.effect),
    }))
  const app = apps.find((a) => a.title.toLowerCase() + '_peer' === key)
  if (!app) throw Error('Unknown directory')
  const runtime = {
    kanboard_peer: 'PHP',
    datasette_peer: 'Python',
    retailcheck_peer: 'Node.js',
  }[key]
  return [
    {
      ...app,
      runtime,
      manualBoundaries: app.workflows
        .filter((w) => w.effect === 'manual')
        .map((w) => w.label),
    },
  ]
}
