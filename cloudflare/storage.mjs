import {DurableObject,env} from 'cloudflare:workers';
import {apply,empty} from './metrics-core.mjs';
const fresh=()=>({enabled:false,items:[],drafts:{},delivered:{},seq:0});
export class OlegState extends DurableObject {
 async fetch(request){
  const path=new URL(request.url).pathname;
  if(path==='/metrics'&&request.method==='POST'){
   const input=await request.json();
   const now=Date.now();
   const key='metrics';
   const result=await this.ctx.storage.transaction(async txn=>{
    const data=(await txn.get(key))??empty();
    const out=apply(data,input,now);
    if(!['status','read'].includes(input.type)&&out!==null)await txn.put(key,data);
    return out;
   });
   return Response.json(result);
  }
  if(path==='/report'&&request.method==='POST'){
   const {week,release}=await request.json();
   const result=await this.ctx.storage.transaction(async txn=>{
    if(release){if(await txn.get('sentWeek')===week)await txn.delete('sentWeek');return false;}
    if(await txn.get('sentWeek')===week)return false;
    await txn.put('sentWeek',week);return true;
   });
   return Response.json(result);
  }
  if(request.method==='GET'){
   const snapshot=await this.ctx.storage.get('snapshot');
   return Response.json(snapshot??{version:0,data:fresh()});
  }
  if(request.method!=='PUT')return new Response(null,{status:405});
  const {version,data}=await request.json();
  const ok=await this.ctx.storage.transaction(async txn=>{
   const prev=await txn.get('snapshot');
   if((prev?.version??0)!==version)return false;
   await txn.put('snapshot',{version:version+1,data});
   return true;
  });
  return new Response(null,{status:ok?204:409});
 }
}
const stub=owner=>env.OLEG_STATE.get(env.OLEG_STATE.idFromName('owner:'+owner));
async function get(s){
 const r=await s.fetch('https://storage.invalid/state');
 if(!r.ok)throw new Error('Не удалось загрузить задачи.');
 return r.json();
}
export async function read(owner){return (await get(stub(owner))).data;}
export async function mutate(owner,fn){
 const s=stub(owner);
 for(let i=0;i<5;i++){
  const {data,version}=await get(s);
  const out=fn(data);
  const r=await s.fetch('https://storage.invalid/state',{method:'PUT',body:JSON.stringify({version,data})});
  if(r.ok)return out;
  if(r.status!==409)throw new Error('Не удалось сохранить задачи.');
 }
 throw new Error('Одновременное изменение. Повторите ещё раз.');
}

export async function metric(user,input){
 const r=await stub(user).fetch('https://storage.invalid/metrics',{method:'POST',body:JSON.stringify(input)});
 if(!r.ok)throw new Error('Metrics unavailable');
 return r.json();
}
export async function reserveReport(owner,week,release=false){
 const r=await stub(owner).fetch('https://storage.invalid/report',{method:'POST',body:JSON.stringify({week,release})});
 if(!r.ok)throw new Error('Report storage unavailable');
 return r.json();
}
