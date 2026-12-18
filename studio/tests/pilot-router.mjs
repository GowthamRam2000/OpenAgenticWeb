// Exercise the complete managed path without allowing any provider requests.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { chromium } from 'playwright-core'
const env = {
  ...process.env,
  PILOT_PORT: '4597',
  PILOT_AZURE_RESOURCE: 'private-fixture',
  PILOT_AZURE_KEY: 'placeholder-test-key',
  PILOT_AZURE_AUTH: 'key',
}
const dir = execFileSync(process.execPath, ['challenge/build.mjs'], {
  env,
  encoding: 'utf8',
}).trim()
const isolated = mkdtempSync('runs/router-test-')
env.OAW_ADMIN_SETTINGS = isolated + '/admin-settings.json'
env.OAW_BUDGET_DB = isolated + '/budget.sqlite'
const stub = `
let count=0
globalThis.fetch=async(url,options)=>{
 const request=JSON.parse(options.body)
 if(url!=='https://private-fixture.openai.azure.com/openai/v1/chat/completions'||options.headers['api-key']!=='placeholder-test-key'||request.model!=='gpt-6-luna')throw Error('Invalid routing')
 const first=count++===0
 if(count>2&&!request.messages.some(m=>m.role==='tool'))throw Error('Missing tool response')
 const delta=count<=2?{role:'assistant',tool_calls:[{index:0,id:'call_fixture'+count,type:'function',function:first?{name:'coverage_auditor',arguments:JSON.stringify({request:'Which reads qualify?'})}:{name:'website_list_candidates',arguments:'{}'}}]}:{role:'assistant',content:'Verified fixture response'}
 const chunk={usage:{prompt_tokens:100,completion_tokens:20,prompt_tokens_details:{cached_tokens:25}},choices:[{index:0,delta,finish_reason:first?'tool_calls':'stop'}]}
 return new Response('data: '+JSON.stringify(chunk)+'\\n\\ndata: [DONE]\\n\\n',{headers:{'content-type':'text/event-stream'}})
}
await import('./challenge/server.mjs')`
const proc = spawn(
  process.execPath,
  ['--input-type=module', '-e', stub, 'fixture', dir],
  { env, stdio: ['ignore', 'pipe', 'inherit'] },
)
let browser
try {
  const origin = 'http://127.0.0.1:' + env.PILOT_PORT
  const startup = (await once(proc.stdout, 'data'))[0].toString().trim()
  assert.equal(startup, origin + ' ' + env.PILOT_PORT)
  const password = readFileSync(isolated + '/.admin', 'utf8').trim()
  const authorization =
    'Basic ' + Buffer.from('admin:' + password).toString('base64')
  const saved = await fetch(origin + '/api/admin/settings', {
    method: 'POST',
    headers: { origin, authorization, 'content-type': 'application/json' },
    body: JSON.stringify({
      activeDeployment: 'gpt-6-luna',
      liveInferenceEnabled: true,
    }),
  })
  assert.equal(saved.status, 200)
  browser = await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage()
  await page.route('**/*', (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  )
  await page.goto(origin)
  await page.getByLabel('Evidence search').fill('Which reads qualify?')
  await page.getByRole('button', { name: 'Ask', exact: true }).click()
  await page.getByText('Verified fixture response').waitFor({ timeout: 5000 })
  assert(!/placeholder-test-key|gpt-6-luna/.test(await page.content()))
  const budget = await (
    await fetch(origin + '/api/admin/budget', { headers: { authorization } })
  ).json()
  assert.equal(budget.totalRequests, 4)
  assert.equal(budget.totalCachedTokens, 100)
  assert.equal(budget.reservedUsd, 0)
  console.log(
    'Managed selection, browser tool call and simulated streaming response passed',
  )
} finally {
  proc.kill()
  await browser?.close()
  rmSync(isolated, { recursive: true, force: true })
}
