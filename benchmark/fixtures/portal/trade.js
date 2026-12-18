const el=id=>document.getElementById(id)
async function api(path,body){
 const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
 return r.json()
}
export const terms=()=>api('terms')
export const submit=quantity=>api('rfq',{quantity})
for(const [id,fn] of Object.entries({login:()=>api('login',{}),read:terms,send:()=>submit(Number(el('qty').value))})){
 el(id).onclick=async()=>document.querySelector('output').textContent=JSON.stringify(await fn())
}
