import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {base} from './package-app.mjs'
import {verify} from './verify.mjs'
const url='http://127.0.0.1:4510'
const state=await (await fetch(url+'/api/state')).json()
const verified=await verify('1001')
assert.equal(verified.checks.length,9)
execFileSync('git',['apply','--check',resolve('runs/1001/conversion.patch')],{cwd:base})
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:1488,height:1058}})
 const errors=[]
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
 page.setDefaultTimeout(7000)
 await page.goto(url)
 const button=name=>page.getByRole('button',{name,exact:true})
 await button('Capabilities').click()
 await page.getByText('Account terms',{exact:true}).waitFor()
 await button('Review access').waitFor()
 await page.mouse.move(1,1)
 await page.evaluate(()=>document.fonts.ready)
 await page.screenshot({path:'workspace.png'})
 await page.getByRole('button',{name:/Quote draft/}).press('Enter')
 await page.getByText('source/index.html:3').waitFor()
 await button('Review access').click()
 await page.getByText(/require a signed-in session/).waitFor()
 await button('Checks').click()
 await page.getByText('WebMCP discovery').waitFor()
 await page.getByRole('button',{name:/^Changes/}).click()
 assert.match(await page.locator('pre').innerText(),/webmcp.js/)
 if(!state.pending&&!state.stage){
  await button('Run conversion').click()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('dialog').isVisible(),false)
 }
 await button('Capabilities').click()
 await page.setViewportSize({width:390,height:844})
 await page.screenshot({path:'mobile.png',fullPage:true})
 for(const name of [/^Capabilities/,/^Checks/,/^Changes/]){
   await page.getByRole('button',{name}).click()
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 assert.deepEqual(errors,[])
 console.log('Workspace, native tools, patch, keyboard, CopilotKit and responsive layout passed.')
}finally{await browser.close()}
