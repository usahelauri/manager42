import {DurableObject,env} from 'cloudflare:workers';
import {apply,empty} from './metrics-core.mjs';
import {makeReaderProgress,validateReaderProgress,ReaderProgressError} from './reader-progress.mjs';
import {handleEpubStore} from './epub-store.mjs';
import {handlePdfStore} from './pdf-store.mjs';
import {userCategories} from '../bot/lib/core.js';
import {NotesError,updateNotes} from './notes.mjs';
import {OWNER} from './config.mjs';
import {accountList,hasAccess} from '../bot/lib/access.js';
import {delegationDirectory} from '../bot/lib/directory.js';
import {quiet,local} from '../bot/lib/core.js';
import {hasDelegationNotice,nextNotificationAt} from '../bot/lib/notification-plan.js';
import {tickUser} from '../bot/tasks/tick.js';
import {stickerService,emojiService} from './bot-decoration.mjs';
const fresh=()=>({enabled:false,items:[],drafts:{},delivered:{},seq:0});
const currentState=async storage=>(await storage.get('snapshot'))??{version:0,data:fresh()};
const alarmActor='notification-alarm-actor-v1';
const activeClock='notification-alarm-ready-v1';
async function adjustAlarm(txn,state,now,actor){
 const next=nextNotificationAt(state,now,actor),prior=await txn.getAlarm();
 if(next===null){if(prior!==null)await txn.deleteAlarm();}
 else if(prior!==next)await txn.setAlarm(next);
 return next;
}
export class OlegState extends DurableObject {
 async alarm(){
  const storage=this.ctx.storage,actor=await storage.get(alarmActor);
  if(!Number.isSafeInteger(actor)||actor<=0||!this.env.OLEG_BOT_TOKEN)return;
  try{
   if(!(await hasAccess(actor)))return; // Hourly reconciliation rechecks permission and repairs missed alarms.
   const now=Date.now();
   if(!quiet(now)){
    const {data}=await currentState(storage);
    const people=actor!==OWNER&&hasDelegationNotice(data,now)?await delegationDirectory():[];
    await tickUser({alarm:true},actor,now,people,stickerService(this.env).reply,emojiService(this.env).send,{
     get:async()=> (await currentState(storage)).data,
     change:(_id,fn)=>storage.transaction(async txn=>{
      const snapshot=await currentState(txn);
      const out=fn(snapshot.data);
      await txn.put('snapshot',{version:snapshot.version+1,data:snapshot.data});
      return out;
     })
    });
   }
   await storage.transaction(async txn=>adjustAlarm(txn,(await currentState(txn)).data,Date.now(),actor));
  }catch(e){
   // A reseed or temporary runtime failure does not drop the user's alarm.
   // Any send whose result is uncertain remains guarded by its persisted claim.
   console.error('Notification alarm failed',e?.name??'unknown');
   const pending=await storage.getAlarm();
   const retryAt=Date.now()+30000;
   if(pending===null||pending>retryAt)await storage.setAlarm(retryAt);
  }
 }
 async fetch(request){
  const path=new URL(request.url).pathname;
  if(path==='/notifications/enable'&&request.method==='POST'){
   const {actor}=await request.json();
   if(!Number.isSafeInteger(actor)||actor<=0)return new Response(null,{status:400});
   await this.ctx.storage.transaction(async txn=>{
    if((await txn.get(alarmActor))!==actor)await txn.put(alarmActor,actor);
    await adjustAlarm(txn,(await currentState(txn)).data,Date.now(),actor);
   });
   return new Response(null,{status:204});
  }
  if(path==='/notifications/ready'){
   if(request.method==='GET')return Response.json({ready:(await this.ctx.storage.get(activeClock))===true});
   if(request.method==='POST'){await this.ctx.storage.put(activeClock,true);return new Response(null,{status:204});}
   return new Response(null,{status:405});
  }
  if(path==='/notes'&&request.method==='POST'){
   try{
    const {input,legacy}=await request.json();
    const data=await this.ctx.storage.transaction(async txn=>{
     const snapshot=await txn.get('snapshot');
     const result=updateNotes(await txn.get('important-notes')??[],userCategories(snapshot?.data,legacy===true),input);
     if(result.changed){
      if(result.notes.length)await txn.put('important-notes',result.notes);
      else await txn.delete('important-notes');
     }
     return {notes:result.notes,categories:result.categories};
    });
    return Response.json(data);
   }catch(e){
    if(e instanceof NotesError)return Response.json({error:e.message},{status:e.status});
    throw e;
   }
  }
  if(path==='/pdf-library')return handlePdfStore(request,this.ctx.storage);
  if(path==='/epub-library')return handleEpubStore(request,this.ctx.storage);
  if(path==='/epub-progress'&&request.method==='POST'){
   try{return Response.json(await makeReaderProgress(this.ctx.storage,validateReaderProgress(await request.json())));}
   catch(e){if(e instanceof ReaderProgressError)return new Response(null,{status:400});throw e;}
  }
  if(path==='/voice'&&request.method==='POST'){
   const input=await request.json();
   const value=await this.ctx.storage.transaction(async txn=>{
    const state=(await txn.get('voice'))??{};
    if(input.type==='status')return {announced:state.announce==='sent',tested:!!state.tested,live:!!state.live};
    if(input.type==='reserveAnnouncement'){
     if(state.announce)return false;
     state.announce='pending';
    }else if(input.type==='announcementRelease')delete state.announce;
    else if(input.type==='announcementSent')state.announce='sent';
    else if(input.type==='tested')state.tested=true;
    else if(input.type==='launch')state.live=true;
    else if(input.type==='claim'){
     const day=new Date(Date.now()+3*3600000).toISOString().slice(0,10);
     if(state.day!==day){state.day=day;state.ids=[];}
     if(state.ids.includes(input.id))return 'duplicate';
     if(state.ids.length>=10)return 'limit';
     state.ids.push(input.id);
    }else return false;
    await txn.put('voice',state);
    return true;
   });
   return Response.json(value);
  }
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
  const {version,data,owner}=await request.json();
  const ok=await this.ctx.storage.transaction(async txn=>{
   const prev=await txn.get('snapshot');
   if((prev?.version??0)!==version)return false;
   await txn.put('snapshot',{version:version+1,data});
   let actor=await txn.get(alarmActor);
   if(!actor&&Number.isSafeInteger(owner)&&owner>0){
    actor=owner;await txn.put(alarmActor,actor);
   }
   if(actor)await adjustAlarm(txn,data,Date.now(),actor);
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
  const r=await s.fetch('https://storage.invalid/state',{method:'PUT',body:JSON.stringify({version,data,owner})});
  if(r.ok)return out;
  if(r.status!==409)throw new Error('Не удалось сохранить задачи.');
 }
 throw new Error('Одновременное изменение. Повторите ещё раз.');
}

export async function notificationClockReady(){
 if(!OWNER)return false;
 const response=await stub(OWNER).fetch('https://storage.invalid/notifications/ready');
 if(!response.ok)throw Error('Notification clock status unavailable');
 return (await response.json()).ready===true;
}
export async function reconcileNotificationClocks(now){
 const ready=await notificationClockReady();
 if(ready&&local(now).slice(14,16)!=='00')return true;
 const ids=accountList((await read(OWNER)).invitedGuestIds),results=await Promise.allSettled(ids.map(actor=>stub(actor).fetch('https://storage.invalid/notifications/enable',{
  method:'POST',body:JSON.stringify({actor})
 }).then(r=>{if(!r.ok)throw Error('Alarm could not be set');})));
 if(results.some(r=>r.status==='rejected'))throw Error('Notification clock setup incomplete');
 if(!ready){
  const response=await stub(OWNER).fetch('https://storage.invalid/notifications/ready',{method:'POST'});
  if(!response.ok)throw Error('Notification clock migration not recorded');
 }
 return true;
}
export function privateNotes(owner,input,legacy){
 return stub(owner).fetch('https://storage.invalid/notes',{method:'POST',body:JSON.stringify({input,legacy})});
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

export async function voiceState(user,input){
 const r=await stub(user).fetch('https://storage.invalid/voice',{method:'POST',body:JSON.stringify(input)});
 if(!r.ok)throw new Error('Voice storage unavailable');
 return r.json();
}

export async function readerProgress(owner,input){
 const r=await stub(owner).fetch('https://storage.invalid/epub-progress',{method:'POST',body:JSON.stringify(input)});
 if(r.status===400)throw new ReaderProgressError('Не удалось сохранить позицию чтения.');
 if(!r.ok)throw Error('Reader progress unavailable');
 return r.json();
}

export async function epubLibrary(owner,options={}){
 const bucket=env.OLEG_STATE.get(env.OLEG_STATE.idFromName('private-epub:'+owner));
 const url=new URL('https://storage.invalid/epub-library');
 if(options.id)url.searchParams.set('id',options.id);
 return bucket.fetch(url,options.init);
}

export async function pdfLibrary(owner,options={},init){
 const bucket=env.OLEG_STATE.get(env.OLEG_STATE.idFromName('private-pdf:'+owner));
 const url=new URL('https://storage.invalid/pdf-library');
 for(const [k,v] of Object.entries(options))url.searchParams.set(k,String(v));
 return bucket.fetch(url,init);
}
