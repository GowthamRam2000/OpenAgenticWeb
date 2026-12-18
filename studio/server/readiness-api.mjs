import { randomUUID } from 'node:crypto'
import { auditPublicUrl } from './readiness-engine.mjs'
import { remediationPack, remediationZip } from './remediation.mjs'

const downloads = new Map()
const download = '/api/readiness/remediation.zip'

export async function scanReadiness(url, send, origin) {
  try {
    const readiness = await auditPublicUrl(url)
    const remediation = remediationPack(readiness, {}, origin)
    const id = randomUUID()
    if (downloads.size >= 32) downloads.delete(downloads.keys().next().value)
    downloads.set(id, remediation)
    setTimeout(() => downloads.delete(id), 600000).unref()
    return send(200, {
      readiness,
      remediation,
      downloadUrl: download + '?id=' + id,
    })
  } catch {
    return send(400, { error: 'Unable to audit this public HTTPS URL.' })
  }
}

export function getReadiness(path, res, send, active, origin) {
  const id = path.match(
    /^\/api\/readiness\/remediation\.zip\?id=([a-f0-9-]{36})$/,
  )?.[1]
  const { readiness, manifest } = id ? {} : active()
  const remediation = id
    ? downloads.get(id)
    : readiness && remediationPack(readiness, manifest, origin)
  if (!remediation) return send(404, { error: 'No matching readiness report.' })
  if (path === '/api/readiness')
    return send(200, { readiness, remediation, downloadUrl: download })
  res.setHeader('Content-Disposition', 'attachment; filename="remediation.zip"')
  return send(200, remediationZip(remediation), 'application/zip')
}
