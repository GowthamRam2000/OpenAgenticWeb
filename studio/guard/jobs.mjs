import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Pure mapping from upstream file changes to release jobs. No project.mjs import:
// that module binds one profile per process and changes the working directory.
export const studio = fileURLToPath(new URL('../', import.meta.url))
const load = (path) => JSON.parse(readFileSync(studio + path, 'utf8'))

// Markup and styling that render the screens the release tools read. Paths ending
// in "/" are directories. Script changes count only through capability sources.
export const uiScope = {
  'simonw/datasette': ['datasette/templates/', 'datasette/static/app.css'],
  'kanboard/kanboard': ['app/Template/', 'assets/css/'],
  'Vigneshwaran-NM/retail-checkout-system': [
    'public/index.html',
    'public/products.html',
    'public/dashboard.html',
    'public/style.css',
  ],
}

export function repoName(url) {
  const match = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(
    url,
  )
  if (!match) throw Error('Unsupported repository URL')
  return match[1]
}

function activeRelease(profile) {
  const pointer = studio + 'runs/' + profile.revision + '.active'
  const dir = existsSync(pointer) && readFileSync(pointer, 'utf8').trim()
  return /^runs\/\d+$/.test(dir || '') ? dir : profile.release
}

export function releases() {
  return readdirSync(studio + 'projects')
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const profilePath = 'projects/' + f
      const profile = load(profilePath)
      const release = activeRelease(profile)
      const manifest = load(release + '/manifest.json')
      const repo = repoName(profile.repository)
      return {
        repo,
        profilePath,
        revision: profile.revision,
        release,
        asset: manifest.asset,
        ui: uiScope[repo] ?? [],
        jobs: manifest.capabilities
          .filter((c) => c.effect !== 'manual')
          .map((c) => ({
            name: c.name,
            effect: c.effect,
            source: c.source.replace(/:\d+$/, ''),
          })),
      }
    })
}

export const inScope = (path, ui) =>
  ui.some((p) => (p.endsWith('/') ? path.startsWith(p) : path === p))

// A file that is a tool's own source affects that tool. The converted asset affects
// every tool, because the release patch may no longer apply. Other markup or styling
// in scope can change any screen, so it affects every tool on the release.
export function affectedJobs(app, files) {
  const affected = new Map()
  const add = (job, file, reason) => {
    const entry = affected.get(job.name) ?? { ...job, files: [], reasons: [] }
    if (!entry.files.includes(file)) entry.files.push(file)
    if (!entry.reasons.includes(reason)) entry.reasons.push(reason)
    affected.set(job.name, entry)
  }
  for (const file of files) {
    const direct = app.jobs.filter((j) => j.source === file)
    for (const job of direct) add(job, file, 'source')
    if (file === app.asset)
      for (const job of app.jobs) add(job, file, 'converted asset')
    else if (!direct.length && inScope(file, app.ui))
      for (const job of app.jobs) add(job, file, 'shared markup')
  }
  return [...affected.values()]
}
