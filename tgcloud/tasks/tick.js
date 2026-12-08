import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { mutate, read } from '../lib/storage.js';
import { local, quiet, reminder, levels } from '../lib/core.js';
import { kb, appButton, digest, doneKey, when } from '../lib/messages.js';
import { reminderLine } from '../lib/reminder-voice.js';
const nightPrompt='Какие задачи поставим, чтобы в ближайшее время получить новые результаты?';
async function once(key,now,make){
 const send=await mutate(OWNER,d=>{
  if(!d.enabled||d.delivered[key])return null;
  const spec=make(d);
  if(!spec)return null;
  for(const [k,v] of Object.entries(d.delivered))if(now-v>10*86400000)delete d.delivered[k];
  d.delivered[key]=now;
  return spec;
 });
 if(!send)return;
 try{await api.sendMessage({chat_id:OWNER,...send});}
 catch(e){
  // Retry only explicit Telegram flood-control refusals. Ambiguous failures could have delivered.
  if(e?.parameters?.retry_after)await mutate(OWNER,d=>{delete d.delivered[key];});
  console.error('Notification delivery failed',e?.error_code??'transport');
 }
}
export default async function(input){
 const now=Date.now();if(!OWNER||quiet(now))return;
 const d=await read(OWNER);if(!d.enabled)return;
 const [day,hm]=local(now).split('T');
 const h=Number(hm.slice(0,2)), minute=Number(hm.slice(3)), mins=60*h+minute;
 const button=appButton(), plan=appButton(true);
 if(input?.daily==='morning'||(mins>=540&&mins<545))await once('morning:'+day,now,live=>({text:digest(live,now),...(button?{reply_markup:kb([button])}:{})}));
 if(input?.daily==='evening'||(mins>=1290&&mins<1295))await once('evening:'+day,now,()=>({text:nightPrompt,...(plan?{reply_markup:kb([plan])}:{})}));
 if(input?.daily)return;
 let count=0;
 const queue=d.items.map(x=>[x,reminder(x,now)]).filter(([,e])=>e&&!d.delivered[e.id]).sort(([x,xe],[y,ye])=>Number(ye.late)-Number(xe.late)||x.due-y.due);
 for(const [item,ev] of queue){
  if(count++>=6)break;
  await once(ev.id,now,live=>{
   const t=live.items.find(x=>x.id===item.id);
   if(!t||reminder(t,now)?.id!==ev.id)return null;
   const body=ev.late?'🚨 ЧП · КОСМОДЕМЬЯНЕЦ\nДедлайн просрочен':'Напоминание · за '+ev.label;
   return {text:body+'\n\n'+t.title+'\n'+levels[t.priority]+' · '+when(t.due)+'\n\n'+reminderLine(t,ev),reply_markup:kb([doneKey(t)])};
  });
 }
}
