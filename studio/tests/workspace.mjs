import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { once } from 'node:events'
export async function withWorkspace(base, task) {
  const tmp = mkdtempSync('runs/laptop-')
  const env = {
    ...process.env,
    OAW_POLICY_DIR: tmp + '/policy',
    OAW_CHARTER_LEDGER: tmp + '/charters.jsonl',
    PILOT_PORT: String(base + 5),
    OAW_CATALOG_PORT: String(base),
    OAW_ADMIN_SETTINGS: tmp + '/settings.json',
    OAW_BUDGET_DB: tmp + '/budget.sqlite',
  }
  const site = execFileSync(process.execPath, ['challenge/build.mjs'], {
    env,
    encoding: 'utf8',
  }).trim()
  const flagship = spawn(process.execPath, ['challenge/server.mjs', site], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const studio = spawn(process.execPath, ['server/catalog.mjs'], {
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    await Promise.race([
      once(flagship.stdout, 'data'),
      once(flagship, 'exit').then(() => {
        throw Error('Flagship startup failed')
      }),
    ])
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('Studio startup timed out')),
        90000,
      )
      let output = ''
      studio.stdout.on('data', (chunk) => {
        output += chunk
        if (
          [0, 1, 2].every((i) =>
            output.includes(
              'http://127.0.0.1:' + (Number(env.OAW_CATALOG_PORT) + i) + '\n',
            ),
          )
        ) {
          clearTimeout(timer)
          resolve()
        }
      })
      studio.once('exit', () => {
        clearTimeout(timer)
        reject(Error('Studio stopped'))
      })
    })
    await task({ env, tmp })
  } finally {
    for (const child of [studio, flagship]) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill()
        await once(child, 'exit')
      }
    }
    for (const path of [tmp, site])
      rmSync(path, { recursive: true, force: true })
  }
}
