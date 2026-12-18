import { passwordPath } from '../server/admin.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const origin = 'http://127.0.0.1:4514'
for (const route of ['/admin', '/api/admin/settings', '/admin.js'])
  assert.equal((await fetch(origin + route)).status, 401)
const password = readFileSync(passwordPath, 'utf8').trim()
const authorization =
  'Basic ' + Buffer.from('admin:' + password).toString('base64')
for (const [from, expected] of [
  ['https://invalid.example', 403],
  [origin, 400],
]) {
  const result = await fetch(origin + '/api/admin/settings', {
    method: 'POST',
    headers: {
      origin: from,
      authorization,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ activeDeployment: 'unknown-value' }),
  })
  assert.equal(result.status, expected)
}
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const admin = await browser.newPage({
    httpCredentials: { username: 'admin', password, origin },
  })
  await admin.goto(origin + '/admin')
  await admin
    .getByRole('option', { name: 'Saved evidence only' })
    .waitFor({ state: 'attached' })
  await admin.locator('#deployment').selectOption('')
  await admin.getByText('Save settings', { exact: true }).click()
  await admin.getByText('Saved', { exact: true }).waitFor({ timeout: 3000 })
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  await page.goto(origin)
  assert.equal(
    await page.locator('input[type=password],a[target=_blank],#ns-key').count(),
    0,
  )
  assert(
    !/API key|provider|Azure|model settings|↗|✨/i.test(
      await page.locator('body').innerText(),
    ),
  )
  await page
    .getByLabel('Evidence search')
    .fill('Which workflows need a person?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page
    .getByText('Local results', { exact: true })
    .waitFor({ timeout: 5000 })
  const result = await page.locator('#answer').innerText()
  const apps = await (await fetch(origin + '/evidence.json')).json()
  for (const w of apps.flatMap((a) => a.workflows))
    assert.equal(result.includes(w.label), w.effect === 'manual')
  console.log('Admin boundary, settings save, keyless workflow lookup passed')
} finally {
  await browser.close()
}
