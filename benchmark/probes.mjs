// Controlled probes of unmodified skill components. Adapters below are hand-written, not DSH output.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {ContentActions} from './upstream/skills/agentify-website/templates/content-actions.js'
const root='upstream/skills/agentify-website/runtime/'
const source=await readFile('fixtures/static/returns.html','utf8')
const snapshot={pages:[{url:'returns.html',title:'Returns',text:source.replace(/<[^>]+>/g,' ')}]}
ContentActions.useSnapshot(snapshot)
const search=async()=> (await ContentActions.search({query:'return'})).results[0].excerpt.trim()
const v1=await search()
const changed=structuredClone(snapshot)
changed.pages[0].text=changed.pages[0].text.replace('30','14')
const stale=await search()
ContentActions.useSnapshot(changed)
const refreshed=await search()
assert.match(v1,/30 days/);assert.equal(stale,v1);assert.match(refreshed,/14 days/)
console.log('static',{v1,stale,refreshed})
const browser=await chromium.launch({channel:'chrome',headless:true})
let server,api
try{
 const page=await browser.newPage()
 await page.route('**/runtime/**',async route=>{
  const path=new URL(route.request().url()).pathname.split('/').pop()
  if(!/^[\w.-]+\.js$/.test(path))return route.abort()
  await route.fulfill({path:root+path,contentType:'text/javascript'})
 })
 const setup=async()=>page.evaluate(async()=>{
  const {ActionRegistry}=await import('/runtime/actions.js')
  const registry=new ActionRegistry()
  window.bind=(name,effect,properties,execute)=>{
   const action=registry.register({base:location.origin,network:'fixture'},{name,description:name,effect,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},execute})
   return async(args={},confirm=true,id=crypto.randomUUID())=>
     (await registry.execute(registry.prepare({kind:'action',action,arguments:args}),()=>confirm,id))?.[0]??null
  }
 })
 let changedBundle
 server=createServer(async(req,res)=>{
  const file=req.url==='/shop.js'?'shop.js':'index.html'
  res.setHeader('Content-Type',file==='shop.js'?'text/javascript':'text/html')
  res.setHeader('Cache-Control','no-store')
  res.end(file==='shop.js' && changedBundle ? changedBundle : await readFile('fixtures/react/'+file))
 }).listen(0,'127.0.0.1')
 await once(server,'listening')
 await page.goto('http://127.0.0.1:'+server.address().port)
 await setup()
 await page.getByText('Add',{exact:true}).click()
 const cart=await page.evaluate(async()=>{
  const shop=await import('./shop.js')
  const read=bind('cart','read',{},shop.read)
  const set=bind('quantity','write',{q:{type:'integer'}},a=>shop.setQuantity(a.q))
  const initial=(await read()).result
  const updated=(await set({q:3})).result
  const refused=await set({q:21})
  return {initial,updated,refused}
 })
 await page.waitForFunction(()=>document.querySelector('output').textContent==='3 items, USD 60')
 assert.equal(cart.initial.quantity,1);assert.equal(cart.updated.total,60);assert.equal(cart.refused.result.ok,false)
 console.log('react',JSON.stringify(cart))
 await page.getByText('Clear',{exact:true}).click()
 assert.equal(await page.evaluate(async()=> (await import('./shop.js')).read().quantity),0)
 const jsx=await readFile('fixtures/react/shop.jsx','utf8')
 changedBundle=(await build({stdin:{contents:jsx.replace('price:20','price:25'),resolveDir:process.cwd(),loader:'jsx'},bundle:true,format:'esm',minify:true,write:false})).outputFiles[0].contents
 const stillOpen=await page.evaluate(async()=> (await import('./shop.js')).read().price)
 await page.reload()
 await setup()
 const afterReload=await page.evaluate(async()=>{
  const shop=await import('./shop.js')
  return (await bind('quantity','write',{q:{type:'integer'}},a=>shop.setQuantity(a.q))({q:3})).result
 })
 assert.equal(stillOpen,20);assert.equal(afterReload.total,75)
 await page.waitForFunction(()=>document.querySelector('output').textContent==='3 items, USD 75')
 console.log('react price change',{stillOpen,afterReload})
 for(const minimum of [100,500]){
  api=spawn(process.execPath,['server.mjs'],{cwd:'fixtures/portal',env:{MINIMUM:String(minimum)},stdio:'inherit'})
  for(let i=0;i<60;i++){
   if(api.exitCode!==null)throw Error('fixture server failed')
   try{await page.goto('http://127.0.0.1:8173/');break}catch{await new Promise(r=>setTimeout(r,50))}
  }
  await setup()
  const anon=await page.evaluate(async()=>{
   const trade=await import('./trade.js')
   window.terms=bind('terms','read',{},trade.terms)
   window.rfq=bind('submit','irreversible',{quantity:{type:'integer'}},a=>trade.submit(a.quantity))
   return terms()
  })
  assert.equal(anon.result.ok,false)
  await page.getByText('Demo sign in').click()
  await page.waitForFunction(()=>document.querySelector('output').textContent.includes('true'))
  const data=await page.evaluate(async()=>({
   signedIn:await terms(),cancel:await rfq({quantity:500},false),
   original:await rfq({quantity:400},true,'original'),
   approved:await rfq({quantity:500},true,'same'),
   repeat:await rfq({quantity:500},true,'same')
  }))
  console.log('portal',JSON.stringify({minimum,anon,...data}))
  assert.equal(data.signedIn.result.minimum,minimum);assert.equal(data.cancel,null)
  assert.equal(data.original.result.ok,minimum===100)
  assert.equal(data.approved.result.id,minimum===100?2:1)
  assert.equal(data.repeat.result.id,data.approved.result.id+1)
  api.kill();await once(api,'exit');api=null
 }
}finally{api?.kill();server?.close();await browser.close()}
