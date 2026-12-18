import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// Each worker loads its own project profile and runtime.
export const retail = 'retail-checkout-system-9f3ab916-4203'
export async function runProfile(script, project) {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ['server/' + script + '.mjs', '--measure'],
    {
      env: {
        ...process.env,
        OAW_PROJECT: 'projects/' + project + '.json',
        npm_config_prefer_offline: 'true',
      },
    },
  )
  return JSON.parse(stdout)
}
