import {ActionRegistry} from './actions.js'
import {register} from './webmcp.js'
const scope = {base:location.origin,network:'trade_desk'}
const registry = new ActionRegistry()
const refs = new Map()
const manager = [document.modelContext, window.toolManager].find(m=>typeof m?.registerTool==='function')
const approved = new Map([['get_account_terms','read'],['prepare_rfq','write']])
let registration = 0
export async function invoke(name,args={}){
  const plan=registry.prepare({kind:'action',action:refs.get(name),arguments:args})
  const [receipt]=await registry.execute(plan,()=>true,crypto.randomUUID())
  if(receipt.status!=='succeeded') throw Error('Action unavailable')
  return receipt.result
}
const cleanup=register({registerTool(tool,options){
  const {name,description,inputSchema,execute}=tool
  if(!approved.has(name))throw Error('Action outside approved scope')
  refs.set(name,registry.register(scope,{name,description,inputSchema,effect:approved.get(name)},async args=>{
    const value=await execute(args)
    return JSON.parse(value.content[0].text)
  }))
  if(manager){
    try{
      manager.registerTool({name,description,inputSchema,execute:async args=>({
        content:[{type:'text',text:JSON.stringify(await invoke(name,args))}]
      })},options)
      registration++
    }catch{console.warn('Browser tool unavailable',name)}
  }
}})
document.querySelector('#channel').textContent=registration===2?'WebMCP connected':'Standard session'
window.addEventListener('pagehide',cleanup,{once:true})
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()})
