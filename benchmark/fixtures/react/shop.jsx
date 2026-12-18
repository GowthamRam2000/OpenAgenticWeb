import React,{useSyncExternalStore} from 'react'
import {createRoot} from 'react-dom/client'
let state={sku:'P17',price:20,quantity:0,version:0}
const listeners=new Set()
export const read=()=>({...state,total:state.quantity*state.price})
export function setQuantity(q){
  if(!Number.isInteger(q)||q<0||q>20)return {ok:false,reason:'invalid quantity'}
  state={...state,quantity:q,version:state.version+1}
  listeners.forEach(fn=>fn())
  return read()
}
function Cart(){
  const s=useSyncExternalStore(fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},()=>state)
  return <main><h1>{s.sku}</h1><p>Unit price USD {s.price}</p>
  <button onClick={()=>setQuantity(s.quantity+1)}>Add</button>
  <button onClick={()=>setQuantity(0)}>Clear</button>
  <output>{s.quantity} items, USD {s.quantity*s.price}</output></main>
}
createRoot(document.querySelector('#root')).render(<Cart/>)
