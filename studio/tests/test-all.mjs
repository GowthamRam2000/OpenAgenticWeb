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
// Unit suites for the job lane, signing, assurance, job budgets, intake,
// guard and setup-kit failure path. Each uses its own temporary ledger,
// keys and ports, so the owner's running servers are never touched.
function units() {
  const step = (cmd, args, cwd = '.') =>
    execFileSync(cmd, args, { stdio: 'inherit', cwd })
  step(process.execPath, [
    '--test',
    'tests/job-lane.test.mjs',
    'tests/signing.test.mjs',
    'tests/assurance.test.mjs',
    'tests/budget-jobs.test.mjs',
    'tests/guard.test.mjs',
    'tests/pr-kit-failure.test.mjs',
    'tests/onboard-start.test.mjs',
    'tests/receipt-chain.test.mjs',
  ])
  step('python3', ['-m', 'unittest', 'discover', '-s', 'conversion/tests'])
  step(
    'python3',
    ['-m', 'unittest', 'test_paced', 'test_budget'],
    '../benchmark/sol',
  )
}
if (process.argv.includes('--measurement')) run(process.env)
else {
  units()
  await withWorkspace(4991, async ({ env }) => run(env))
}
