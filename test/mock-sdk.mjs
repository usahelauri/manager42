export const sent=[];
export const reset=()=>{row=undefined;sent.length=0;};
let row;
const method={primaryKey(){return this;},notNull(){return this;}};
export const table=(_n,c)=>Object.fromEntries(Object.keys(c).map(k=>[k,k]));
export const integer=()=>({...method});
export const json=()=>({...method});
export const eq=(k,v)=>(r)=>r?.[k]===v;
export const and=(...f)=>(r)=>f.every(fn=>fn(r));
export const db={
 select:()=>({from:()=>({where:p=>({get:async()=>p(row)?structuredClone(row):undefined})})}),
 insert:()=>({values:data=>({onConflictDoNothing:()=>({returning:async()=>row?[]:([row=structuredClone(data)])})})}),
 update:()=>({set:data=>({where:p=>({returning:async()=>p(row)?([row={...row,...structuredClone(data)}]):[]})})})
};
export class EndpointError extends Error{}
export const api={
 async sendMessage(x){sent.push(x);},
 async answerCallbackQuery(){},
 async editMessageReplyMarkup(){}
};
