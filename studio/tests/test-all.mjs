import { withWorkspace } from './workspace.mjs'
import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const files = readdirSync('projects')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => 'projects/' + f)
  .filter((f) =>
    existsSync(JSON.parse(readFileSync(f)).release + '/state.json'),
  )
function run(env) {
  for (const [i, file] of files.entries())
    execFileSync(
      process.execPath,
      [
        process.argv.includes('--measurement')
          ? 'tests/test-measurement.mjs'
          : 'tests/test.mjs',
      ],
      {
        stdio: 'inherit',
        env: {
          ...env,
          OAW_PROJECT: file,
          OAW_PORT: String(Number(env.OAW_CATALOG_PORT || 4512) + i),
        },
      },
    )
}
if (process.argv.includes('--measurement')) run(process.env)
else await withWorkspace(4991, async ({ env }) => run(env))
