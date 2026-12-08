import {DurableObject,env} from 'cloudflare:workers';
const fresh=()=>({enabled:false,items:[],drafts:{},delivered:{},seq:0});
export class OlegState extends DurableObject {
 async fetch(request){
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
