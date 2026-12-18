import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import {
  chmodSync,
  linkSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { getSummary, seal, settingsPath } from './budget.mjs'

export const passwordPath = join(dirname(settingsPath), '.admin')
const defaults = {
  provider: 'Azure OpenAI',
  resource: 'aoai-orag-dev-gowtham01',
  deployments: [
    'oaw-sol',
    'gpt-6-luna',
    'gpt-5.6-luna',
    'DeepSeek-V4.1-Flash-1017',
  ],
  activeDeployment: 'oaw-sol',
  reasoningEffort: 'medium',
  liveInferenceEnabled: false,
  budgetCapUsd: 8,
}
function save(path, data, init = false) {
  const tmp = path + '.' + randomBytes(12).toString('hex')
  writeFileSync(tmp, data + '\n', { mode: 0o600, flag: 'wx' })
  if (!init) return renameSync(tmp, path)
  try {
    linkSync(tmp, path)
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
  } finally {
    unlinkSync(tmp)
  }
  chmodSync(path, 0o600)
}
export function initAdmin() {
  mkdirSync(dirname(settingsPath), { recursive: true })
  save(passwordPath, randomBytes(24).toString('hex'), true)
  save(settingsPath, JSON.stringify(defaults), true)
}
function validate(value) {
  const {
    activeDeployment,
    reasoningEffort,
    liveInferenceEnabled,
    budgetCapUsd,
  } = value
  if (
    !(
      activeDeployment === '' || defaults.deployments.includes(activeDeployment)
    ) ||
    !['low', 'medium', 'high'].includes(reasoningEffort) ||
    typeof liveInferenceEnabled !== 'boolean' ||
    !Number.isFinite(budgetCapUsd) ||
    budgetCapUsd <= 0 ||
    budgetCapUsd > seal()
  )
    throw Error('Invalid settings')
  return {
    ...defaults,
    activeDeployment,
    reasoningEffort,
    liveInferenceEnabled,
    budgetCapUsd,
  }
}
export function getSettings() {
  try {
    return validate(JSON.parse(readFileSync(settingsPath)))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    initAdmin()
    return { ...defaults }
  }
}
export function liveSettings() {
  const settings = getSettings()
  if (!settings.liveInferenceEnabled || !settings.activeDeployment)
    throw Error('Live inference disabled')
  return settings
}
const digest = (s) => createHash('sha256').update(s).digest()
export function authorized(req) {
  const password = readFileSync(passwordPath, 'utf8').trim()
  const expected =
    'Basic ' + Buffer.from('admin:' + password).toString('base64')
  return (
    !!password &&
    timingSafeEqual(digest(expected), digest(req.headers.authorization || ''))
  )
}
export async function handleAdmin(req, res, origin) {
  const path = req.url
  if (
    ![
      '/admin',
      '/admin.js',
      '/api/admin/settings',
      '/api/admin/budget',
    ].includes(path)
  )
    return false
  function end(code, value = {}) {
    res.writeHead(code, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(value))
    return true
  }
  try {
    if (!authorized(req)) {
      res.setHeader('WWW-Authenticate', 'Basic realm="Administration"')
      return end(401)
    }
    if (req.method === 'POST' && path === '/api/admin/settings') {
      if (
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers['content-type']?.split(';')[0] !== 'application/json'
      )
        return end(403)
      let body = ''
      req.setEncoding('utf8')
      for await (const part of req) {
        body += part
        if (body.length > 8192) return end(413)
      }
      const patch = JSON.parse(body)
      if (
        !patch ||
        typeof patch !== 'object' ||
        Array.isArray(patch) ||
        Object.keys(patch).some(
          (k) =>
            ![
              'activeDeployment',
              'reasoningEffort',
              'liveInferenceEnabled',
              'budgetCapUsd',
            ].includes(k),
        )
      )
        return end(400)
      const settings = validate({ ...getSettings(), ...patch })
      save(settingsPath, JSON.stringify(settings))
      return end(200, settings)
    }
    if (req.method !== 'GET') return end(405)
    if (path === '/api/admin/settings') return end(200, getSettings())
    if (path === '/api/admin/budget')
      return end(200, getSummary({ includeFailures: true }))
    const script = path === '/admin.js'
    let data = readFileSync(
      new URL(
        '../challenge/admin.' + (script ? 'js' : 'html'),
        import.meta.url,
      ),
    )
    if (!script) {
      // Reuse Studio's exact CSP-authorized pre-paint script on both origins.
      const read = (path) =>
        readFileSync(new URL(path, import.meta.url), 'utf8')
      const bootstrap = read('../index.html').match(
        /<script>[\s\S]*?<\/script>/,
      )[0]
      data = data
        .toString()
        .replace('<!-- theme-bootstrap -->', bootstrap)
        .replace('../public/fonts.css', '/fonts.css')
        .replace('/* shared-palette */', read('../src/palette.css'))
    }
    res.writeHead(200, {
      'Content-Type': script ? 'text/javascript' : 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    })
    res.end(data)
    return true
  } catch {
    return end(400)
  }
}
