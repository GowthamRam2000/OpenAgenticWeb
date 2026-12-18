// Capability inventory only. No live site, account or model credentials. Flags apply only to this process.
import {chromium} from 'playwright-core'
const args = process.argv.includes('--experimental') ? ['--enable-blink-features=WebMCP,ModelContextTesting'] : []
const browser = await chromium.launch({channel:'chrome',headless:true,args})
try {
  const page = await browser.newPage()
  await page.route('**/*', route => route.fulfill({contentType:'text/html',body:'<!doctype html><title>Isolated capability check</title>'}))
  await page.goto('https://probe.invalid/')
  const observed = await page.evaluate(() => ({
    secureContext: isSecureContext,
    ...Object.fromEntries(Object.entries({
      'window.toolManager': window.toolManager,
      'document.modelContext': document.modelContext,
      'navigator.modelContext': navigator.modelContext
    }).map(([key,value]) => [key, typeof value?.registerTool === 'function'])),
    formReflection: 'toolName' in HTMLFormElement.prototype
  }))
  if (observed['document.modelContext']) observed.registration = await page.evaluate(async () => {
    const controller = new AbortController()
    const api = document.modelContext
    const test = document.modelContextTesting ?? navigator.modelContextTesting
    const tool = {name:'read_public_minimum',description:'Read the public order minimum in units.',
      inputSchema:{type:'object',properties:{},additionalProperties:false},
      execute:async () => ({content:[{type:'text',text:'500 units'}]})}
    try {
      await api.registerTool(tool,{signal:controller.signal})
      const result = {registered:true,testingMethods:test ? Object.getOwnPropertyNames(Object.getPrototypeOf(test)) : []}
      if(test?.listTools && test?.executeTool) {
        result.before = (await test.listTools()).map(t=>t.name)
        result.answer = await test.executeTool(tool.name,'{}')
        controller.abort()
        result.after = (await test.listTools()).map(t=>t.name)
      }
      if (!controller.signal.aborted) {
        try { await api.registerTool(tool,{signal:controller.signal}) }
        catch (error) { result.duplicateError = error.name }
        controller.abort()
        const next = new AbortController()
        try {
          await api.registerTool(tool,{signal:next.signal})
          result.sameNameAfterAbort = true
        } finally { next.abort() }
      }
      return result
    } finally { controller.abort() }
  })
  console.log(JSON.stringify({chrome:browser.version(),headless:true,args,observed}, null, 2))
} finally {await browser.close()}
