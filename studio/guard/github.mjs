import { createSign } from 'node:crypto'

// Minimal GitHub App client: app JWT, installation token, PR files, check runs.
// The private key is passed in by the caller; this module never reads files or logs it.
const b64 = (value) =>
  Buffer.from(
    typeof value === 'string' ? value : JSON.stringify(value),
  ).toString('base64url')

export function appJwt(appId, privateKey, now = Date.now()) {
  const iat = Math.floor(now / 1000) - 60
  const body =
    b64({ alg: 'RS256', typ: 'JWT' }) +
    '.' +
    b64({ iat, exp: iat + 540, iss: String(appId) })
  const signature = createSign('RSA-SHA256')
    .update(body)
    .sign(privateKey, 'base64url')
  return body + '.' + signature
}

const segment = (value) => {
  if (!/^[A-Za-z0-9_.-]+$/.test(value))
    throw Error('Invalid repository segment')
  return value
}

export function githubClient({
  appId,
  privateKey,
  fetch = globalThis.fetch,
  api = 'https://api.github.com',
  now = Date.now,
}) {
  if (!appId || !privateKey)
    throw Error('GitHub App id and private key are required')
  const tokens = new Map()
  async function call(method, path, token, body) {
    const response = await fetch(api + path, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: 'Bearer ' + token,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'openagenticweb-drift-guard',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok)
      throw Error(
        'GitHub ' +
          method +
          ' ' +
          path.split('?')[0] +
          ' returned ' +
          response.status,
      )
    return response.status === 204 ? null : response.json()
  }
  async function installation(id) {
    if (!/^\d+$/.test(String(id))) throw Error('Invalid installation id')
    const cached = tokens.get(id)
    if (cached && cached.expires - 60000 > now()) return cached.token
    const result = await call(
      'POST',
      '/app/installations/' + id + '/access_tokens',
      appJwt(appId, privateKey, now()),
    )
    tokens.set(id, {
      token: result.token,
      expires: Date.parse(result.expires_at),
    })
    return result.token
  }
  const repoPath = ({ owner, repo }) =>
    '/repos/' + segment(owner) + '/' + segment(repo)
  return {
    async listPullFiles({ installationId, number, ...where }) {
      const token = await installation(installationId)
      const files = []
      // GitHub returns at most 3000 files for a pull request, 100 per page.
      for (let page = 1; page <= 30; page++) {
        const batch = await call(
          'GET',
          repoPath(where) +
            '/pulls/' +
            Number(number) +
            '/files?per_page=100&page=' +
            page,
          token,
        )
        files.push(...batch.map((f) => f.filename))
        if (batch.length < 100) break
      }
      return files
    },
    async createCheckRun({ installationId, body, ...where }) {
      return call(
        'POST',
        repoPath(where) + '/check-runs',
        await installation(installationId),
        body,
      )
    },
    async updateCheckRun({ installationId, id, body, ...where }) {
      return call(
        'PATCH',
        repoPath(where) + '/check-runs/' + Number(id),
        await installation(installationId),
        body,
      )
    },
  }
}
