import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
const sessions=new Set()
let accepted=0
http.createServer(async(req,res)=>{
 const send=(status,body)=>{res.writeHead(status,{'content-type':'application/json'});res.end(JSON.stringify(body))}
 const url=req.url
 if(!url.startsWith('/api/')){
  try{
   const file=url==='/'?'index.html':url.slice(1)
   if(!/^[\w.-]+(\/[\w.-]+)*$/.test(file)||file.includes('..')||file.endsWith('.mjs'))return send(404,{})
   const data=await readFile(file)
   res.setHeader('content-type',({html:'text/html',js:'text/javascript',json:'application/json',css:'text/css'})[file.split('.').pop()]||'text/plain')
   res.end(data)
  }catch{send(404,{})}
  return
 }
 if(req.method==='POST'&&url==='/api/login'){
  const sid=randomUUID();sessions.add('sid='+sid)
  res.setHeader('Set-Cookie','sid='+sid+'; HttpOnly; SameSite=Strict; Path=/api')
  return send(200,{ok:true})
 }
 if(!sessions.has(req.headers.cookie))return send(401,{ok:false,reason:'sign in'})
 const minimum=Number(process.env.MINIMUM||100)
 if(url==='/api/terms')return send(200,{minimum})
 if(url==='/api/rfq'&&req.method==='POST'){
  let raw='';for await(const x of req)raw+=x
  const q=JSON.parse(raw).quantity
  if(!Number.isInteger(q)||q<minimum)return send(422,{ok:false,minimum})
  return send(200,{ok:true,id:++accepted})
 }
 send(404,{})
}).listen(8173,'127.0.0.1')
