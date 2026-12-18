import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {bundle,root,base} from './package-app.mjs'

export async function launchPortal(id,port=0){
 const cwd=resolve(root,'runs',id,'portal')
 const source=readFileSync(base+'/server.mjs','utf8').replace(".listen(8173,'127.0.0.1')",
 ".listen("+port+",'127.0.0.1',function(){ console.log(this.address().port) })")
 const child=spawn(process.execPath,['--input-type=module','-e',source],{cwd,env:{MINIMUM:'100'},stdio:['ignore','pipe','inherit']})
 const [data]=await once(child.stdout,'data')
 if(!Number(data))throw Error('Application unavailable')
 return {url:'http://127.0.0.1:'+Number(data),child}
}
export async function verify(id){
 const state=bundle(id)
 const checks=state.checks=[]
 const pass=label=>checks.push(label)
 const {child,url}=await launchPortal(id)
 let browser
 try{
  browser=await chromium.launch({channel:'chrome',args:['--enable-blink-features=WebMCP,ModelContextTesting']})
  state.chrome=browser.version()
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  const cdp=await page.context().newCDPSession(page)
  const tools=new Map()
  cdp.on('WebMCP.toolsAdded',({tools:list})=>list.forEach(t=>tools.set(t.name,t)))
  await cdp.send('WebMCP.enable')
  let submissions=0
  await page.route('**/*',route=>{
   const u=new URL(route.request().url())
   if(u.origin!==url)return route.abort()
   if(u.pathname==='/api/rfq')submissions++
   return route.continue()
  })
  await page.goto(url)
  await page.waitForFunction(()=>document.querySelector('#channel').textContent==='WebMCP connected')
  assert.deepEqual([...tools.keys()].sort(),['get_account_terms','prepare_rfq'])
  pass('WebMCP discovery')
  const frameId=(await cdp.send('Page.getFrameTree')).frameTree.frame.id
  async function invoke(name,input={}){
   const response=once(cdp,'WebMCP.toolResponded',{signal:AbortSignal.timeout(5000)})
   const {invocationId}=await cdp.send('WebMCP.invokeTool',{frameId,toolId:tools.get(name).toolId,input})
   const [event]=await response
   assert.equal(event.invocationId,invocationId)
   if(!event.output)throw Error(JSON.stringify(event).slice(0,240))
   const value=typeof event.output==='string'?JSON.parse(event.output):event.output
   return JSON.parse(value.content[0].text)
  }
  assert.equal((await invoke('get_account_terms')).ok,false)
  assert.equal((await invoke('prepare_rfq',{quantity:250})).ok,false)
  pass('Signed-out access denied')
  await page.click('#login')
  await page.waitForSelector('#login:disabled')
  const terms=await invoke('get_account_terms')
  assert.equal(terms.minimum,100)
  await page.click('#read')
  await page.getByText('Minimum quantity: 100 units.').waitFor()
  pass('Account terms match the application')
  const draft=quantity=>invoke('prepare_rfq',{quantity})
  assert.equal((await draft(99)).ok,false)
  assert.equal(await page.inputValue('#qty'),'400')
  assert.equal((await draft(100)).ok,true)
  assert.equal(await page.inputValue('#qty'),'100')
  pass('Minimum quantity enforced')
  await page.route('**/api/terms',r=>r.fulfill({json:{minimum:500}}))
  assert.equal((await draft(499)).ok,false)
  assert.equal((await draft(500)).ok,true)
  assert.equal(await page.inputValue('#qty'),'500')
  assert.equal(submissions,0)
  pass('Revised terms checked before drafting')
  await page.unroute('**/api/terms')
  await page.click('#send')
  await page.click('[value=cancel]')
  assert.equal(submissions,0)
  pass('Cancellation preserves the draft')
  await page.click('#send')
  await page.click('[value=ok]')
  await page.getByText('Request #1 accepted.').waitFor()
  assert.equal(submissions,1)
  pass('One confirmed manual request')
  await page.context().clearCookies()
  assert.equal((await draft(600)).ok,false)
  pass('Expired session denied')
  const manual=await browser.newPage()
  await manual.route('**/binding.js',r=>r.abort())
  await manual.goto(url)
  await manual.click('#login')
  await manual.waitForSelector('#login:disabled',{timeout:3000})
  await manual.click('#read')
  await manual.getByText('Minimum quantity: 100 units.').waitFor({timeout:3000})
  pass('Manual workflow without agent tools')
  state.verified=new Date().toISOString()
  writeFileSync('runs/'+id+'/state.json',JSON.stringify(state,null,2))
  return state
 }finally{child.kill();await browser?.close()}
}
if(process.argv[1]===resolve(root,'verify.mjs'))console.log((await verify(process.argv[2]||'1001')).checks)
