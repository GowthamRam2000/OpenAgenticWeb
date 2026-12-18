import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
for (const f of readdirSync('projects').filter((f) => f.endsWith('.json'))) {
  const file = 'projects/' + f
  const profile = JSON.parse(readFileSync(file, 'utf8'))
  execFileSync(process.execPath, ['server/acceptance.mjs', profile.release], {
    stdio: 'inherit',
    env: { ...process.env, OAW_PROJECT: file },
  })
}
