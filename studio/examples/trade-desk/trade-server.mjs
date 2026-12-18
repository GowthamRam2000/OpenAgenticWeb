import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {extname} from 'node:path'
import {EventEncoder} from '@ag-ui/encoder'
import {RunAgentInputSchema} from '@ag-ui/core/schemas'
import {verify,launchPortal} from './verify.mjs'
import {bundle} from './package-app.mjs'
const exec=promisify(execFile)
const host='127.0.0.1:4510', origin='http://'+host
const read=f=>readFileSync(f,'utf8')
mkdirSync('runs',{recursive:true})
const pointer='runs/current'
let active=existsSync(pointer)?read(pointer):'1001'
if(!/^\d+$/.test(active))throw Error('Invalid revision')
const load=id=>JSON.parse(read('runs/'+id+'/state.json'))
async function ready(id){
 const compiled=bundle(id)
 const file='runs/'+id+'/state.json'
 if(existsSync(file)&&load(id).digest===compiled.digest)return load(id)
 return verify(id)
}
let current=await ready(active), portal=await launchPortal(active)
let candidate,stage='',failure='',talking=false
function view(){
 const selected=candidate||current
 return {...selected,stage,failure,pending:!!candidate,active,app:portal.url,
   patch:read('runs/'+selected.id+'/conversion.patch')}
}
async function convert(){
 failure=''
 stage='Generating patch'
 const id=String(Date.now())
 try{
  await exec('../../../.venv/bin/python',['convert.py',id],{timeout:1900000})
  stage='Running browser checks'
  candidate=await verify(id)
 }catch(error){
  failure='Conversion failed. Revision '+active+' remains active.'
  console.error('Check job',id,error.name,error.code)
 }finally{stage=''}
}
async function answer(question){
 const state=candidate||current
 if(question==='Review access')return 'Account terms and quote drafts require a signed-in session. Sign-in and final submission stay manual. The tools have no permission to submit a request.'
 if(question==='Summarize checks')return state.checks.length+' checks passed in Chrome '+state.chrome+'. Signed-out requests were refused. The draft respected the new minimum, and only manual confirmation created a request.'
 const {stdout}=await exec('az',['account','get-access-token','--resource','https://cognitiveservices.azure.com/','--query','accessToken','-o','tsv','--only-show-errors'],{timeout:15000})
 const response=await fetch('https://aoai-orag-dev-gowtham01.openai.azure.com/openai/v1/responses',{
  method:'POST',signal:AbortSignal.timeout(60000),
  headers:{Authorization:'Bearer '+stdout.trim(),'Content-Type':'application/json'},
  body:JSON.stringify({model:'oaw-sol',store:false,max_output_tokens:1000,
    instructions:'You review Trade Desk conversions. Reply in concise plain text within 80 words. Use only this evidence. You cannot act. Local pilot with manual sign-in and submission, signed-in account terms and draft tools, Chrome experimental WebMCP. Evidence '+JSON.stringify({checks:state.checks,capabilities:state.capabilities,pendingReview:!!candidate}),input:question})})
 if(!response.ok)throw Error('Model unavailable')
 const body=await response.json()
 const result=body.output?.filter(m=>m.type==='message').flatMap(m=>m.content.map(t=>t.text)).join('')
 if(!result)throw Error('No answer')
 return result
}
async function agent(body,res){
 const {runId,threadId,messages}=RunAgentInputSchema.parse(body)
 const question=messages.at(-1)?.content
 if(typeof question!=='string'||!question.trim()||question.length>1200||talking)throw Error('Invalid request')
 talking=true
 const encoder=new EventEncoder()
 res.writeHead(200,{'Content-Type':encoder.getContentType(),'Cache-Control':'no-store'})
 const send=(type,data)=>res.write(encoder.encode({type,...data}))
 try{
  send('RUN_STARTED',{runId,threadId})
  send('STATE_SNAPSHOT',{snapshot:{revision:(candidate||current).id,checks:(candidate||current).checks}})
  const messageId=randomUUID()
  send('TEXT_MESSAGE_START',{messageId,role:'assistant'})
  const message=await answer(question)
  send('TEXT_MESSAGE_CONTENT',{messageId,delta:message})
  send('TEXT_MESSAGE_END',{messageId})
  send('RUN_FINISHED',{runId,threadId})
 }catch{send('RUN_ERROR',{message:'Azure unavailable. Check the CLI session and retry.'})}
 finally{talking=false;res.end()}
}
const app=http.createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'")
 const send=(status,value,type='application/json')=>{
   res.writeHead(status,{'Content-Type':type})
   res.end(type==='application/json'?JSON.stringify(value):value)
 }
 try{
  if(req.headers.host!==host)return send(403,{})
  const path=req.url
  if(req.method==='GET'){
   if(path==='/api/state')return send(200,view())
   if(path==='/api/patch'){
     res.setHeader('Content-Disposition','attachment; filename="trade-desk.patch"')
     return send(200,view().patch,'text/plain')
   }
   const file=path==='/'?'/index.html':path
   if(!/^\/(assets\/)?[\w.-]+$/.test(file)||file.includes('..')||!existsSync('../../dist'+file))return send(404,{})
   return send(200,readFileSync('../../dist'+file),{'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'}[extname(file)]||'application/octet-stream')
  }
  if(req.method!=='POST'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return send(403,{})
  let raw=''
  for await(const part of req){raw+=part;if(raw.length>64000)return send(413,{})}
  const body=JSON.parse(raw)
  if(path==='/api/agent')return await agent(body,res)
  if(stage)return send(409,{})
  if(path==='/api/convert'&&!candidate){void convert();return send(202,view())}
  if(path==='/api/verify'&&!candidate){
    stage='Running browser checks'
    try{current=await verify(active);failure=''}finally{stage=''}
    return send(200,view())
  }
  if(candidate&&body.id===candidate.id&&body.digest===candidate.digest){
    if(path==='/api/discard'){candidate=null;return send(200,view())}
    if(path==='/api/approve'&&bundle(candidate.id).digest===body.digest){
      stage='Activating revision'
      try{
       const next=await launchPortal(candidate.id)
       writeFileSync(pointer,candidate.id)
       portal.child.kill();portal=next;current=candidate;active=current.id;candidate=null
      }finally{stage=''}
      return send(200,view())
    }
  }
  send(409,{})
 }catch(error){console.error(error.name,error.message.slice(0,100));if(!res.headersSent)send(400,{});else res.end()}
})
app.listen(4510,'127.0.0.1',()=>console.log(origin))
process.on('exit',()=>portal.child.kill())
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>process.exit(0))
