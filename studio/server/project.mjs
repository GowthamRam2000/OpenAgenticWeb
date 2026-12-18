import { execFileSync, spawn } from 'node:child_process'
import {
  readdirSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import { buildSync } from '../../benchmark/sol/node_modules/esbuild/lib/main.js'
export const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
export const read = (f) => readFileSync(f, 'utf8')
export const json = (f) => JSON.parse(read(f))
export const hash = (x) => createHash('sha256').update(x).digest('hex')
export const profilePath =
  process.env.OAW_PROJECT ??
  readdirSync('projects')
    .filter((f) => f.endsWith('.json'))
    .map((f) => 'projects/' + f)
    .find((f) => json(f).default)
export const profile = json(profilePath)
export function snapshot(folder) {
  const git = (...args) =>
    execFileSync('git', ['-C', profile.checkout, ...args], {
      maxBuffer: 128 * 1024 * 1024,
    })
  if (git('rev-parse', 'HEAD').toString().trim() !== profile.revision)
    throw Error('Review the repository revision first')
  if (existsSync(folder)) throw Error('Snapshot path already in use')
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  execFileSync('tar', ['-x', '-C', folder], {
    input: git('archive', '--format=tar', profile.revision),
  })
}
export function tracked(path) {
  if (
    !/^[a-zA-Z0-9_./-]+$/.test(path) ||
    path.startsWith('/') ||
    path.includes('..')
  )
    throw Error('Invalid source path')
  return execFileSync(
    'git',
    ['-C', profile.checkout, 'show', profile.revision + ':' + path],
    { encoding: 'utf8', maxBuffer: 16000000 },
  )
}
export function assemble(dir, write = true, scratch = 'runs') {
  const meta = json(dir + '/run.json')
  const manifest = json(dir + '/manifest.json')
  if (meta.revision !== profile.revision || !manifest.asset.endsWith('.js'))
    throw Error('Unapproved source revision or asset')
  const original = tracked(manifest.asset)
  const ids = new Set()
  const capabilities = manifest.capabilities.map((c) => {
    if (
      !/^[a-z][a-z0-9_]*$/.test(c.name) ||
      ids.has(c.name) ||
      !['read', 'draft', 'manual'].includes(c.effect) ||
      ![c.label, c.description, c.access].every(
        (v) => typeof v === 'string' && v.trim(),
      )
    )
      throw Error('Invalid capability')
    ids.add(c.name)
    const match = c.source.match(/^(.+):(\d+)$/)
    if (!match || !tracked(match[1]).split('\n')[Number(match[2]) - 1]?.trim())
      throw Error('Invalid reference ' + c.source)
    return c
  })
  const runtime = '../benchmark/upstream/skills/agentify-website/runtime/'
  const compiled = buildSync({
    stdin: { contents: read('conversion/bridge.js'), resolveDir: root },
    bundle: true,
    format: 'iife',
    write: false,
    platform: 'browser',
    target: 'es2022',
    alias: {
      'generated-tools': resolve(dir, 'tools.js'),
      'action-registry': resolve(runtime, 'actions.js'),
    },
    define: {
      APPROVED_ACTIONS: JSON.stringify(
        capabilities
          .filter((c) => c.effect !== 'manual')
          .map((c) => [c.name, c.effect]),
      ),
    },
    metafile: true,
  })
  const allowed = new Set([
    resolve(dir, 'tools.js'),
    resolve(runtime, 'actions.js'),
  ])
  if (
    Object.keys(compiled.metafile.inputs).some(
      (f) =>
        f !== '<define:APPROVED_ACTIONS>' &&
        f !== '<stdin>' &&
        !allowed.has(resolve(f)),
    )
  )
    throw Error(
      'Unexpected module ' +
        JSON.stringify(Object.keys(compiled.metafile.inputs)),
    )
  const asset =
    original +
    '\n;' +
    compiled.outputFiles[0].text.replaceAll(
      '// ' + dir + '/tools.js',
      '// Generated actions',
    )
  const patchParts = []
  for (const [name, before, after] of [
    [manifest.asset, original, asset],
    ['OAW-LICENSE.txt', null, read(runtime + 'LICENSE.txt')],
  ]) {
    const old = scratch + '/' + meta.id + '-base',
      updated = scratch + '/' + meta.id + '-next'
    if (before !== null) writeFileSync(old, before)
    writeFileSync(updated, after)
    try {
      execFileSync(
        'git',
        [
          'diff',
          '--no-index',
          '--unified=1',
          '--',
          before === null ? '/dev/null' : old,
          updated,
        ],
        { stdio: 'pipe', maxBuffer: 8000000 },
      )
    } catch (e) {
      if (e.status !== 1) throw e
      patchParts.push(
        e.stdout
          .toString()
          .replaceAll('a/' + old, 'a/' + name)
          .replaceAll('a/' + updated, 'a/' + name)
          .replaceAll('b/' + updated, 'b/' + name),
      )
    }
  }
  const patch = patchParts.join('')
  if (write) writeFileSync(dir + '/conversion.patch', patch)
  return {
    id: meta.id,
    revision: meta.revision,
    title: manifest.title,
    description: manifest.description,
    capabilities,
    asset: manifest.asset,
    digest: hash(patch),
    seconds: meta.seconds,
    repository: profile.repository,
    version: profile.version,
  }
}
export function apply(folder, dir) {
  execFileSync(
    'git',
    ['apply', '--no-index', resolve(dir, 'conversion.patch')],
    {
      cwd: folder,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: resolve(folder, '..') },
    },
  )
  if (!existsSync(resolve(folder, 'OAW-LICENSE.txt')))
    throw Error('Patch was not applied')
}
export async function launch(folder) {
  if (profile.runtime !== 'php') throw Error('Unsupported launch profile')
  const sock = createServer().listen(0, '127.0.0.1')
  await once(sock, 'listening')
  const port = sock.address().port
  await new Promise((done) => sock.close(done))
  const host = '127.0.0.1:' + port
  const exe =
    process.env.OAW_PHP ||
    (existsSync('/opt/homebrew/opt/php@8.4/bin/php')
      ? '/opt/homebrew/opt/php@8.4/bin/php'
      : 'php')
  const child = spawn(
    exe,
    ['-d', 'display_errors=0', '-S', host, resolve('server/router.php')],
    {
      cwd: folder,
      stdio: ['ignore', 'ignore', 'pipe'],
      env: {
        PATH: process.env.PATH,
        REVIEW_ENTRY: profile.entry,
        REVIEW_STATIC: profile.static.join(','),
      },
    },
  )
  let error = ''
  child.stderr.on('data', (d) => {
    error = (error + d).slice(-450)
  })
  child.on('error', (e) => (error = e.message))
  const url = 'http://' + host
  for (let n = 0; n < 40; n++) {
    await delay(100)
    try {
      const r = await fetch(url)
      if (r.ok) {
        await r.text()
        return { url, child }
      }
    } catch {}
    if (child.exitCode !== null) break
  }
  child.kill()
  throw Error('Application startup failed ' + error)
}
