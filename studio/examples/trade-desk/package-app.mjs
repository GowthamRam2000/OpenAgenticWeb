import {mkdirSync,readFileSync,writeFileSync,copyFileSync,existsSync,lstatSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
export const root=fileURLToPath(new URL('.',import.meta.url))
process.chdir(root)
const hash=s=>createHash('sha256').update(s).digest('hex')
const read=f=>readFileSync(f,'utf8')
export const base='../../../benchmark/fixtures/portal'
const runtime='../../../benchmark/upstream/skills/agentify-website/runtime'
export function bundle(id){
 const path='runs/'+id
 const job='../../../benchmark/sol/private/portal-'+id
 const input=id==='1001'?'adapter':job+'/output'
 const meta=JSON.parse(read(id==='1001'?'adapter/run.json':'../../../benchmark/sol/results/portal-'+id+'.json'))
 if(meta.exit!==0||!meta.source_intact||!meta.skill_intact)throw Error('Integrity check failed')
 const files=['index.html','server.mjs','trade.js']
 const source=hash('['+files.map(f=>'["'+f+'", "'+hash(read(base+'/'+f))+'"]').join(', ')+']')
 if(source!==meta.source)throw Error('Source changed')
 for(const f of ['capabilities.json','webmcp.js'])if(!lstatSync(input+'/'+f).isFile())throw Error('Invalid output')
 const capabilities=JSON.parse(read(input+'/capabilities.json'))
 const names=['get_account_terms','prepare_rfq','submit_rfq','login']
 if(capabilities.length!==4||!names.every(n=>capabilities.some(c=>c.name===n&&typeof c.source==='string')))throw Error('Unexpected scope')
 const raw=read(input+'/webmcp.js')
 // The workspace owns registration, exposure and lifecycle.
 const end=raw.search(/^const manager\s*=/m)
 if(end<0||!raw.includes('export function register('))throw Error('Review adapter registration before packaging')
 const target=path+'/portal'
 mkdirSync(target,{recursive:true})
 for(const f of files)copyFileSync(base+'/'+f,target+'/'+f)
 copyFileSync('portal.html',target+'/index.html')
 for(const f of ['manual.js','binding.js'])copyFileSync(f,target+'/'+f)
 for(const f of ['actions.js','LICENSE.txt'])copyFileSync(runtime+'/'+f,target+'/'+f)
 writeFileSync(target+'/webmcp.js',raw.slice(0,end))
 const parts=[]
 for(const f of ['index.html','manual.js','binding.js','webmcp.js','actions.js','LICENSE.txt']){
   const before=f==='index.html'?base+'/'+f:'/dev/null'
   try{execFileSync('git',['diff','--no-index','--',before,target+'/'+f],{stdio:'pipe'})}
   catch(e){
    if(e.status!==1)throw e
    parts.push(e.stdout.toString().replaceAll('a/'+base+'/','a/').replaceAll('a/'+target+'/','a/').replaceAll('b/'+target+'/','b/'))
   }
 }
 const patch=parts.join('')
 writeFileSync(path+'/conversion.patch',patch)
 return {id,capabilities,source,digest:hash(patch),seconds:meta.seconds,started:meta.started,usage:meta.usage}
}
