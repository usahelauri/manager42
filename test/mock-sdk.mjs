export const sent=[], edited=[];
const rows=new Map();
export const reset=()=>{rows.clear();sent.length=0;edited.length=0;};
const method={primaryKey(){return this;},notNull(){return this;}};
export const table=(_n,c)=>Object.fromEntries(Object.keys(c).map(k=>[k,k]));
export const integer=()=>({...method});
export const json=()=>({...method});
export const eq=(k,v)=>(r)=>r?.[k]===v;
export const and=(...f)=>(r)=>f.every(fn=>fn(r));
export const db={
 select:()=>({from:()=>({where:p=>({get:async()=>structuredClone([...rows.values()].find(p))})})}),
 insert:()=>({values:data=>({onConflictDoNothing:()=>({returning:async()=>rows.has(data.owner)?[]:(rows.set(data.owner,structuredClone(data)),[data])})})}),
 update:()=>({set:data=>({where:p=>({returning:async()=>{
  const prev=[...rows.values()].find(p);if(!prev)return [];
  const row={...prev,...structuredClone(data)};rows.set(prev.owner,row);return [row];
 }})})})
};
export class EndpointError extends Error{}
export const api={
 async sendMessage(x){sent.push(x);return {message_id:sent.length,chat:{id:x.chat_id}};},
 async answerCallbackQuery(){},
 async editMessageReplyMarkup(x){edited.push(x);}
};
