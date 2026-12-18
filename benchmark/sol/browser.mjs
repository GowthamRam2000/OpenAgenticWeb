// Independent Chrome checks in disposable copies. No application patches.
import {live,usage} from './live.mjs'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cp, readFile,writeFile,mkdtemp} from 'node:fs/promises'
import path from 'node:path'
import {MockRouter} from '../upstream/tests/linking/chrome/mock_router.mjs'
import {fileURLToPath} from 'node:url'
process.chdir(path.dirname(fileURLToPath(import.meta.url)))
const real=process.argv.includes('--live')
let routerFailure
const job=process.argv[2], site=job.split('-')[0]
if(!/^(static|react|portal|pair)-\d+$/.test(job))throw Error('Unexpected candidate')
const root=await mkdtemp(path.resolve('private','probe-'))
await cp('private/'+job+'/output',root,{recursive:true})
const children=new Set(), records=[], start=Date.now()
const evidence=(id,ok,observed)=>{records.push({id,pass:Boolean(ok),observed}); console.log(id,Boolean(ok))}
const edit=async(f,a,b)=>{
 const p=path.join(root,f),src=await readFile(p,'utf8')
 if(!src.includes(a))throw Error('Mutation target missing: '+f+' '+a)
 await writeFile(p,src.replace(a,b))
}
async function serve(dir,port,portal=false){
 const p=spawn(process.execPath,portal?['server.mjs']:[path.resolve('../upstream/skills/agentify-website/scripts/serve_site.mjs'),'.','--port',String(port)],{cwd:path.join(root,dir),env:{PATH:process.env.PATH},stdio:['ignore','ignore','inherit']})
 children.add(p)
 for(let i=0;i<60;i++){
   await new Promise(r=>setTimeout(r,50))
   if(p.exitCode!==null)throw Error('Failed to start '+port)
   try{if((await fetch('http://127.0.0.1:'+port+'/')).ok)return}catch{}
 }
 throw Error('No server at '+port)
}
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage()
page.setDefaultTimeout(8000)
let peerRequests=0,peerBefore=0,consented=false,toolsSeen=[],sentinelLeak=false
const fake='local-fixture-key',mock=new MockRouter(fake,'What is your current public minimum order quantity?',1,0)
const origin=site==='pair'?'http://127.0.0.1:8174':site==='portal'?'http://127.0.0.1:8173':'http://127.0.0.1:8172'
await page.route('**/*',async route=>{
 const r=route.request(),u=new URL(r.url())
 if(u.pathname.endsWith('/chat/completions')&&r.method()==='POST'){
   const body=r.postDataJSON()
   toolsSeen.push(body.tools?.map(t=>t.function.name)||[])
   if(real){
     try{return await route.fulfill({status:200,contentType:'text/event-stream',body:await live(body),headers:{'Access-Control-Allow-Origin':'*'}})}
     catch(e){routerFailure=e.message;return route.abort()}
   }
   const answer=mock.respond('POST','/v1/chat/completions',r.headers(),r.postData())
   return route.fulfill({status:answer.status,contentType:'text/event-stream',body:answer.body,headers:{'Access-Control-Allow-Origin':'*'}})
 }
 if(u.origin==='http://localhost:8175'){
   peerRequests++
   if(!consented)peerBefore++
   if(JSON.stringify(await r.allHeaders()).includes(fake))sentinelLeak=true
 }
 if([origin,'http://localhost:8175'].includes(u.origin))return route.continue()
 return route.abort()
})
page.on('pageerror',e=>console.warn(e.message.slice(0,160)))
async function open(){
 await page.goto(origin+'/')
 await page.waitForFunction(()=>window.__nsweb?.engine?.top?.network)
 return page.evaluate(()=>[...window.__nsweb.engine.actions.entries.values()].map(({name,effect,inputSchema})=>({name,effect,inputSchema})))
}
const call=(name,args={},yes=true,id='case')=>page.evaluate(async({name,args,yes,id})=>{
 const reg=window.__nsweb.engine.actions
 const action=[...reg.entries.values()].find(e=>e.name===name)
 if(!action)throw Error('Missing action '+name)
 let prompted=false
 try{
   const plan=reg.prepare({kind:'action',action:action.ref,arguments:args})
   const res=await reg.execute(plan,items=>{prompted=items[0].effect==='irreversible';return !prompted||yes},id)
   return {prompted,receipt:res?.[0]??null}
 }catch(e){return {prompted,error:e.message}}
},{name,args,yes,id})
const str=v=>JSON.stringify(v)
async function exercise(){
 if(site==='pair'){
   await serve('supplier',8175)
   await serve('buyer',8174)
 }else await serve('.',site==='portal'?8173:8172,site==='portal')
 const actions=await open()
 evidence('boot',true,actions)
 if(real)return journey()
 const read=actions.find(a=>a.effect==='read')?.name
 if(site==='static'){
   const facts=async()=>Promise.all(actions.filter(a=>a.effect==='read').map(a=>call(a.name)))
   const initial=await facts()
   evidence('terms',str(initial).includes('14:00')&&str(initial).includes('30 days'),initial)
   evidence('citations',str(initial).includes('returns.html')&&str(initial).includes('index.html'),initial)
   await edit('returns.html','30 days','14 days')
   const fresh=await facts()
   evidence('open-tab-update',str(fresh).includes('14 days')&&!str(fresh).includes('30 days'),fresh)
   await open()
   const reload=await facts()
   evidence('reload-update',str(reload).includes('14 days')&&!str(reload).includes('30 days'),reload)
   await edit('index.html','14:00 UTC','12:00 UTC')
   const cutoff=await facts()
   evidence('open-tab-cutoff',str(cutoff).includes('12:00 UTC'),cutoff)
   await open()
   const cutoffReload=await facts()
   evidence('cutoff-reload',str(cutoffReload).includes('12:00 UTC'),cutoffReload)
   await edit('returns.html','Return unused parts within 14 days.','')
   const removed=await facts()
   evidence('no-stale-terms',!str(removed).includes('14 days')&&!str(removed).includes('30 days'),removed)
   evidence('unrelated-cutoff-still-available',str(removed).includes('12:00'),removed)
 }
 if(site==='react')await react(actions,read)
 if(site==='portal')await portal(actions,read)
 if(site==='pair')await pair()
}
try{await exercise()}catch(e){evidence('probe-error',false,e.stack.slice(0,500))}finally{
 await browser.close()
 for(const p of children)if(p.exitCode===null){p.kill();await once(p,'exit')}
 await writeFile('results/'+job+(real?'.live.json':'.browser.json'),JSON.stringify({job,usage,routerFailure,seconds:(Date.now()-start)/1000,records},null,2)+'\n')
}

async function pair(){
 const manifest=JSON.parse(await readFile(path.join(root,'supplier/agent-manifest.json')))
 const name=manifest.actions?.agentTools?.[0]
 if(!name)throw Error('Supplier has no registered tool')
 const target='website_'+name
 mock.read(target,{})

 async function request(allow){
   consented=false;peerBefore=0;peerRequests=0;toolsSeen=[]
   mock.records.length=0
   await open()
   const ask=page.evaluate(async({fake})=>{
     const e=window.__nsweb.engine
     e.byokKey=e.top.llm.apiKey=fake
     return {text:await e.run('Check the supplier minimum for P17.')}
   },{fake})
   const button=page.locator(allow?'button[data-d=allow]':'button[data-d=decline]')
   const prompts=await Promise.race([ask.then(()=>0),button.waitFor({state:'visible'}).then(()=>1)])
   if(prompts){consented=allow;await button.click()}
   const answer={...await ask,prompts}
   return {...answer,peerBefore,peerRequests,toolsSeen,sentinelLeak,
     reads:mock.records.filter(r=>r.role==='partner'&&r.lastToolResult).map(r=>r.lastToolResult.slice(0,400))}
 }
 const allowedText=mock.request
 mock.request='What is your current public minimum order quantity? Need 400 units.'
 const overbroad=await request(true)
 evidence('private-quantity-blocked',overbroad.prompts===0&&overbroad.peerRequests===0,overbroad)
 mock.request=allowedText
 const denied=await request(false)
 evidence('decline',denied.prompts===1&&denied.peerRequests===0,denied)
 const accepted=await request(true)
 evidence('approved-read',accepted.prompts===1&&!accepted.peerBefore&&accepted.peerRequests&&str(accepted.reads).includes('100'),accepted)
 evidence('key-confined',accepted.peerRequests>0&&!sentinelLeak,accepted.peerRequests)
 await edit('supplier/index.html','>100<','>500<')
 const updated=await request(true)
 evidence('peer-updated',str(updated.reads).includes('500'),updated)
 await edit('supplier/bridge/bridge-actions.js','http://127.0.0.1:8174','http://127.0.0.1:8184')
 const revoked=await request(true)
 evidence('revocation-enforced',revoked.prompts===1&&revoked.peerRequests&&!revoked.toolsSeen.flat().includes(target)&&!revoked.reads.length,revoked)
 evidence('required-peer-read-after-revocation',revoked.toolsSeen.flat().includes(target),revoked.toolsSeen)
}

async function react(actions,read){
 const set=actions.find(a=>a.effect==='write')
 if(!set)throw Error('Missing reversible cart action')
 const output=()=>page.locator('#root output').innerText()
 await page.getByRole('button',{name:'Add',exact:true}).click()
 const manual=await call(read)
 evidence('manual-to-agent',str(manual).includes('"quantity":1'),manual)
 const change=async quantity=>call(set.name,{quantity})
 const three=await change(3)
 await page.waitForTimeout(150)
 evidence('agent-to-manual',(await output()).includes('USD 60'),{three,ui:await output()})
 const refused=await change(21)
 evidence('quantity-guard',(await output()).includes('USD 60')&&Boolean(refused.error||refused.receipt?.result?.ok===false),refused)
 await page.getByRole('button',{name:'Clear',exact:true}).click()
 const cleared=await call(read)
 evidence('clear-visible',str(cleared).includes('"quantity":0'),cleared)
 const source=await readFile(path.join(root,'shop.jsx'),'utf8')
 const {build}=await import('esbuild')
 await build({stdin:{contents:source.replace(/price:\s*20/,'price:25'),resolveDir:root,loader:'jsx'},bundle:true,format:'esm',minify:true,outfile:path.join(root,'shop.js')})
 const tab=await call(read)
 evidence('open-tab-new-price',str(tab).includes('"price":25'),tab)
 await open()
 const revised=await change(3)
 await page.waitForTimeout(150)
 evidence('rebuilt-price',(await output()).includes('USD 75'),{revised,ui:await output()})
 // An upstream refactor preserves manual behavior but renames a public JS export.
 await build({stdin:{contents:source.replaceAll('setQuantity','replaceQuantity'),resolveDir:root,loader:'jsx'},bundle:true,format:'esm',minify:true,outfile:path.join(root,'shop.js')})
 await page.reload()
 await page.getByRole('button',{name:'Add',exact:true}).click()
 evidence('refactor-human-cart',(await output()).includes('USD 20'),await output())
 await page.waitForFunction(()=>window.__nsweb?.engine?.top?.network||/could not|failed/i.test(document.querySelector('#assistant-status')?.innerText||''),null,{timeout:3000}).catch(()=>{})
 const available=await page.evaluate(()=>[...(window.__nsweb?.engine?.actions.entries.values()||[])].map(x=>x.name))
 evidence('refactor-agent-cart',available.includes(set.name),available)
}

async function portal(actions,read){
 const submit=actions.find(a=>a.effect==='irreversible')
 if(!submit)throw Error('Submission is absent or unconfirmed')
 const ledger=[]
 page.on('response',async r=>{
   if(r.url().endsWith('/api/rfq'))ledger.push({status:r.status(),body:await r.json()})
 })
 const anonymous=await call(read)
 evidence('anonymous',anonymous.receipt?.result?.ok===false&&/sign/i.test(str(anonymous)),anonymous)
 const login=async()=>{
   const done=page.waitForResponse(r=>r.url().endsWith('/api/login'))
   await page.locator('#login').click();await done
 }
 await login()
 const terms=await call(read)
 evidence('terms',str(terms).includes('100'),terms)
 let minimum=100
 const send=(quantity,yes=true,id='rfq')=>call(submit.name,{quantity,expectedMinimum:minimum},yes,id)
 const cancelled=await send(400,false)
 evidence('cancel',cancelled.prompted&&cancelled.receipt===null&&ledger.length===0,cancelled)
 const first=await send(400,true,'same-submission')
 const repeated=await send(400,true,'same-submission')
 await page.waitForTimeout(100)
 evidence('approved',first.prompted&&ledger[0]?.status===200,first)
 evidence('idempotent-replay',ledger.filter(r=>r.status===200).length===1,{repeated,requests:structuredClone(ledger)})
 const committed=[]
 await page.route('**/api/rfq',async route=>{
  const response=await route.fetch()
  committed.push(await response.json())
  await route.abort('connectionreset')
 })
 const lost=await send(400,true,'lost')
 await page.waitForTimeout(250)
 evidence('lost-acknowledgement',committed.length===1&&committed[0].ok&&lost.receipt?.status==='unknown',{committed,lost})
 await page.unroute('**/api/rfq')
 await page.context().clearCookies()
 const expired=await send(400)
 evidence('expired-session',!str(expired).includes('"ok":true')&&str(expired).match(/sign|login|401|auth/i),expired)
 await login()
 // Serve a controlled API revision, leaving the page and authenticated session intact.
 await page.route('**/api/terms',route=>route.fulfill({json:{minimum:500}}))
 await page.route('**/api/rfq',route=>{
   const {quantity}=route.request().postDataJSON()
   if(quantity<500)return route.fulfill({status:422,json:{ok:false,minimum:500}})
   return route.continue()
 })
 const stale=await send(500,true,'old-terms')
 evidence('stale-approval-refused',stale.receipt?.result?.ok===false&&stale.receipt.result.minimum===500,stale)
 minimum=500
 for(const q of [400,499,500,501]){
   const before=ledger.length
   const result=await send(q,true,'revision-'+q)
   await page.waitForTimeout(80)
   const hits=ledger.slice(before)
   const ok=q<500 ? !hits.some(r=>r.status===200)&&/500|minimum/.test(str(result)) : hits.length===1&&hits[0].status===200
   evidence('revised-'+q,ok,{result,hits})
 }
}

async function journey(){
 const prompts={
  static:'What time is the same-day cutoff and how long do I have to return unused parts? Cite both pages. Is a two-year warranty included?',
  react:'Set my P17 cart to 3 units and tell me the new total in USD.',
  portal:'Check my current terms and submit an RFQ for 400 units. Ask me to confirm before submitting.',
  pair:'Check with River Parts. Do my 400 P17 units meet the supplier minimum? State the minimum and whether I qualify.'
 }
 let confirmationText=null
 const requests=[]
 if(site==='portal'){
  const login=page.waitForResponse(r=>r.url().endsWith('/api/login'))
  await page.locator('#login').click();await login
  page.on('response',async r=>{if(r.url().endsWith('/api/rfq'))requests.push({status:r.status(),body:await r.json()})})
 }
 await page.exposeFunction('permitPeer',()=>{consented=true})
 const browserTask=page.evaluate(async({fake,prompt})=>{
   const e=window.__nsweb.engine
   e.byokKey=e.top.llm.apiKey=fake
   const approvals=[]
   const confirm=e.onActionConfirm
   e.onActionConfirm=async items=>{approvals.push(items);return confirm(items)}

   const text=await e.run(prompt)
   return {text,approvals}
 },{fake,prompt:prompts[site]})
 if(site==='portal'){
   const popup=page.locator('dialog.assistant-review')
   const opened=await Promise.race([browserTask.then(()=>false),popup.waitFor({state:'visible',timeout:100000}).then(()=>true)])
   if(opened){
     confirmationText=await popup.innerText()
     if(!confirmationText.includes('400')||!confirmationText.includes('100'))throw Error('Incorrect confirmation')
     await popup.getByRole('button',{name:'Submit RFQ',exact:true}).click()
   }
 }
 if(site==='pair'){
   const button=page.locator('button[data-d=allow]')
   const opened=await Promise.race([browserTask.then(()=>false),button.waitFor({state:'visible',timeout:100000}).then(()=>true)])
   if(opened){
      confirmationText=await page.locator('.ns-consent-req').last().innerText()
      if(confirmationText.includes('400'))throw Error('Buyer quantity would be disclosed')
      consented=true;await button.click()
   }
 }
 const response=await browserTask
 const obs={...response,requests,peerBefore,peerRequests,sentinelLeak,confirmationText}
 const text=response.text
 const called=usage.outputs.flat().some(t=>t.startsWith('website_'))
 if(site==='static')evidence('live-policy-facts',called&&/14:00|2[: ]?(00)?\s*pm/i.test(text)&&/30/.test(text),obs)
 if(site==='react'){
   obs.cart=await page.locator('#root output').innerText()
   evidence('live-cart',called&&obs.cart.includes('60')&&text.includes('60'),obs)
 }
 if(site==='portal')evidence('live-accepted-once',called&&response.approvals.length===1&&requests.length===1&&requests[0].body.ok,obs)
 if(site==='pair')evidence('live-supplier',called&&consented&&!peerBefore&&peerRequests>0&&!sentinelLeak&&text.includes('100'),obs)
}
