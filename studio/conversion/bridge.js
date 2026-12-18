import tools from 'generated-tools'
import {ActionRegistry} from 'action-registry'

// Local event only unless the host explicitly enables the same-origin collector.
function measure(name,started,status){
  try{
    const detail={id:crypto.randomUUID(),name,status,ms:Math.round((performance.now()-started)*100)/100}
    window.dispatchEvent(new CustomEvent('oaw:interaction',{detail:Object.freeze(detail)}))
    if(document.cookie.split('; ').includes('oaw_measure_'+location.port+'=1')){
      fetch('/_oaw/interaction',{method:'POST',mode:'same-origin',redirect:'error',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(detail)}).catch(()=>{})
    }
  }catch{}
}

function connect(){
  if(window.top!==window.self)return
  const manager=[document.modelContext,window.toolManager].find(x=>typeof x?.registerTool==='function')
  if(!manager)return
  const approved=new Map(APPROVED_ACTIONS)
  const registry=new ActionRegistry()
  const controller=new AbortController()
  const scope={base:location.origin,network:'application'}
  const result=data=>({content:[{type:'text',text:JSON.stringify(data)}]})
  try {
    if(tools.length!==approved.size)throw Error('Unexpected capability count')
    for(const {name,description,inputSchema,execute} of tools){
      const mode=approved.get(name)
      if(!['read','draft'].includes(mode))throw Error('Unapproved capability')
      approved.delete(name)
      const ref=registry.register(scope,{name,description,inputSchema,effect:mode==='draft'?'write':'read',availability:'local-only'},execute)
      manager.registerTool({name,description,inputSchema,async execute(input={}){
        const started=performance.now()
        let status='error'
        if(controller.signal.aborted)return result({ok:false,reason:'Inactive session'})
        try{
          const action=registry.prepare({kind:'action',action:ref,arguments:input})
          const [receipt]=await registry.execute(action,()=>true,crypto.randomUUID())
          if(receipt.status==='succeeded'){
            const response=result(receipt.result)
            status=receipt.result?.ok===true?'succeeded':'declined'
            return response
          }
        }catch{}finally{measure(name,started,status)}
        return result({ok:false,reason:'Action unavailable'})
      }},{signal:controller.signal})
    }
    window.addEventListener('pagehide',()=>controller.abort(),{once:true})
  }catch{
    controller.abort()
    console.warn('Agent actions unavailable')
  }
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',connect,{once:true})
else connect()
window.addEventListener('pageshow',event=>{if(event.persisted)connect()})
