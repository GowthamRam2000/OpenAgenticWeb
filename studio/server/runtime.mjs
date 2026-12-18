import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { readFileSync } from 'node:fs'

export async function prepare(folder, dir, token = randomUUID().slice(0, 10)) {
  const recipe = JSON.parse(readFileSync(dir + '/recipe.json', 'utf8'))
  const { executable, args, path } = recipe
  const node = recipe.runtime === 'node'
  if (
    node
      ? !/^(?:[\w-]+\/)*[\w-]+\.[cm]?js$/.test(executable)
      : !/^[a-zA-Z][\w-]*$/.test(executable) ||
        !args.includes('{host}') ||
        !args.includes('{port}')
  )
    throw Error('Invalid entry point')
  if (
    args.some(
      (a) =>
        !/^\.\.\/output\/[a-zA-Z0-9_-]+\.json$/.test(a) &&
        !/^[-a-zA-Z0-9_{}.=]+$/.test(a),
    ) ||
    !/^\/[a-zA-Z0-9_./%-]*$/.test(path) ||
    path.startsWith('//')
  )
    throw Error('Review the launch plan')
  await promisify(execFile)(
    '../.venv/bin/python',
    ['conversion/recipe.py', folder, dir, token],
    { timeout: 450000 },
  )
  const sock = createServer().listen(0, '127.0.0.1')
  await once(sock, 'listening')
  const port = sock.address().port
  await new Promise((r) => sock.close(r))
  const bin = resolve(folder, '.venv/bin')
  const command = args.map((a) =>
    a.startsWith('../output/')
      ? resolve(dir, a.slice(10))
      : a === '{host}'
        ? '127.0.0.1'
        : a === '{port}'
          ? String(port)
          : a,
  )
  const child = spawn(
    node ? process.execPath : bin + '/' + executable,
    node
      ? [
          '--require',
          resolve('server/loopback.cjs'),
          resolve(folder, executable),
          ...command,
        ]
      : command,
    {
      cwd: folder,
      env: {
        HOST: '127.0.0.1',
        PORT: String(port),
        PATH: bin + ':/usr/bin:/bin',
        HOME: resolve(folder),
        LANG: 'en_US.UTF-8',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  )
  let failure = ''
  child.on('error', (e) => (failure = e.message))
  child.stderr.on('data', (d) => {
    failure = (failure + d).slice(-650)
  })
  const url = 'http://127.0.0.1:' + port + path
  try {
    for (let i = 0; i < 120 && child.exitCode === null; i++) {
      await delay(125)
      try {
        const response = await fetch(url, {
          redirect: 'error',
          signal: AbortSignal.timeout(2500),
        })
        if (response.ok) {
          await response.text()
          return { url, child, recipe, token, folder }
        }
        if (response.status >= 400) {
          failure = 'HTTP ' + response.status
          break
        }
      } catch {}
    }
    throw Error('Launch failed ' + failure)
  } catch (e) {
    child.kill()
    throw e
  }
}
