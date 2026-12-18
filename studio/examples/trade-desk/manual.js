import {terms,submit} from './trade.js'
const $=selector=>document.querySelector(selector)
const say=text=>$('output').textContent=text
const login=$('#login'), qty=$('#qty'), send=$('#send'), confirm=$('dialog')
function display(response){
  if(response.reason==='sign in')return say('Sign in to continue.')
  if(response.id)return say('Request #'+response.id+' accepted.')
  if(response.minimum)return say('Minimum quantity: '+response.minimum+' units.')
  say('Terms unavailable.')
}
login.onclick=async()=>{
  try{
    const res=await fetch('/api/login',{method:'POST'})
    if(!res.ok)throw Error()
    login.textContent='Signed in'
    login.disabled=true
    say('Account connected.')
  }catch{say('Sign-in unavailable.')}
}
$('#read').onclick=async()=>{try{display(await terms())}catch{say('Terms unavailable.')}}
send.onclick=async()=>{
  if(!qty.reportValidity())return
  const value=qty.valueAsNumber
  send.disabled=true
  let sending=false
  try{
    const current=await terms()
    if(!current.minimum||value<current.minimum)return display(current)
    confirm.querySelector('p').textContent='Request a quote for '+value+' units?'
    confirm.returnValue=''
    confirm.showModal()
    await new Promise(resolve=>confirm.addEventListener('close',resolve,{once:true}))
    if(confirm.returnValue!=='ok'||value!==qty.valueAsNumber)return say('Request canceled.')
    sending=true
    display(await submit(value))
  }catch{say(sending?'Status unknown. Check with purchasing before retrying.':'Terms unavailable.')}
  finally{send.disabled=false}
}
