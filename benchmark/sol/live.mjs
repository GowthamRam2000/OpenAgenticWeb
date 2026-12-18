// Test-only transport. Browser receives a dummy value, never the Entra credential.
// Translate the generated sites' Chat Completions requests to Azure Responses.
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
let token,requests=0
export const usage={requests:0,tokens:0,backoff:0,outputs:[]}
export async function live(data){
 if(++requests>20)throw Error('Live case exceeded 20 model calls')
 token??=execFileSync('az',['account','get-access-token','--resource','https://cognitiveservices.azure.com/','--query','accessToken','-o','tsv','--only-show-errors'],{encoding:'utf8'}).trim()
 const input=[]
 for(const msg of data.messages){
   if(msg.role==='tool'){
     input.push({type:'function_call_output',call_id:msg.tool_call_id,output:msg.content})
   }else{
     if(msg.content)input.push({role:msg.role,content:msg.content})
     for(const c of msg.tool_calls||[])input.push({type:'function_call',call_id:c.id,name:c.function.name,arguments:c.function.arguments})
   }
 }
 const body={model:'oaw-sol',store:false,input,max_output_tokens:1800,
   tools:(data.tools||[]).map(t=>({type:'function',name:t.function.name,description:t.function.description,parameters:t.function.parameters,strict:false}))}
 for(let n=0;n<3;n++){
  const r=await fetch('https://aoai-orag-dev-gowtham01.openai.azure.com/openai/v1/responses',{
   method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)})
  if(r.status===429){
   const seconds=Math.min(45,Number(r.headers.get('retry-after')||15)+1)
   usage.backoff+=seconds;await sleep(seconds*1000);continue
  }
  const result=await r.json()
  if(!r.ok||result.status!=='completed')throw Error('Azure '+r.status+' '+String(result.error?.message||result.status).slice(0,220))
  usage.requests++;usage.tokens+=result.usage.total_tokens
  const content=result.output.filter(i=>i.type==='message').flatMap(i=>i.content.map(c=>c.text)).join('')
  const tool_calls=result.output.filter(i=>i.type==='function_call').map((i,index)=>({index,id:i.call_id,type:'function',function:{name:i.name,arguments:i.arguments}}))
  usage.outputs.push(tool_calls.map(c=>c.function.name))
  const chunk={model:result.model,choices:[{index:0,delta:{role:'assistant',content,tool_calls},finish_reason:tool_calls.length?'tool_calls':'stop'}]}
  return 'data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n'
 }
 throw Error('Azure throttled live check')
}
