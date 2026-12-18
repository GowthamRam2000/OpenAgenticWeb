import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
const load = (f) => JSON.parse(readFileSync(f, 'utf8'))
const entries = readdirSync('projects')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .flatMap((f) => {
    const file = 'projects/' + f
    const profile = load(file)
    if (!existsSync(profile.release + '/state.json')) return []
    const state = load(profile.release + '/state.json')
    if (
      !state.verified ||
      state.revision !== profile.revision ||
      state.digest !==
        createHash('sha256')
          .update(readFileSync(profile.release + '/conversion.patch'))
          .digest('hex')
    )
      return []
    return [
      {
        file,
        title: state.title,
        version: profile.version,
        runtime: profile.runtime,
        revision: profile.revision,
      },
    ]
  })
if (!entries.length) throw Error('No verified profiles')
const firstPort = Number(process.env.OAW_CATALOG_PORT || 4512)
// The flagship hub and its four peers own PILOT_PORT through PILOT_PORT + 4.
// Skip that block so a third application never steals the hub's port.
const pilot = Number(process.env.PILOT_PORT || 4514)
let next = firstPort
const catalog = entries.map(({ file, ...e }) => {
  while (next >= pilot && next <= pilot + 4) next++
  return { ...e, port: next++ }
})
const workers = entries.map(({ file }, i) =>
  spawn(process.execPath, ['server/server.mjs'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      OAW_PROJECT: file,
      OAW_PORT: catalog[i].port,
      OAW_CATALOG: JSON.stringify(catalog),
    },
  }),
)
for (const s of ['SIGTERM', 'SIGINT'])
  process.on(s, () => workers.forEach((p) => p.kill()))
for (const child of workers)
  child.on('exit', (code) => {
    if (code) console.error('Application worker exited', code)
  })
