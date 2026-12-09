import { api } from 'sdk';
import { OWNER, accounts, delegates } from '../lib/config.js';
import { mutate, read } from '../lib/storage.js';
import { local, quiet, reminder, userCategories } from '../lib/core.js';
import { kb, appButton, digest, reminderKeyboard, missedMoveLine, bold, compose, taskText } from '../lib/messages.js';
import { reminderLine } from '../lib/reminder-voice.js';
const releaseId='compact-task-guide-v25';
const releaseNews=[
 'Дни в «Ближайших» можно сворачивать, а категории теперь идут компактным списком. Обучение показывает, как открыть категорию.',
 'В настройках три новые темы: «Светлая», «Тёмная» и «Аркада».',
 'У задач новые подписи: «Простая», «Важная», «Паническая» и «Просрочка».',
 'Поручения от владельца выделены чёрно-белым и подписаны «Поручение».',
 'Олег теперь называется «Олег Ассистент». Ссылка та же.',
 'Для повторов только расписание и время, дату посчитаю сам.',
 'Срок можно перенести из напоминания. Если он сорван, отметка остаётся, а напоминания идут по новому сроку.',
 'Фразы вроде «до понедельника 21.00» распознаются. Срок и категория не дублируются в названии, а черновик можно исправить.',
 'На главной задачи разделены на сегодня, завтра и послезавтра. Остальные — в «Позже».'
].join('\n• ');
const nightPrompt='Какие задачи поставим, чтобы в ближайшее время получить новые результаты?';
async function once(user,key,now,make){
 const send=await mutate(user,d=>{
  if(!d.enabled||d.delivered[key])return null;
  const spec=make(d);
  if(!spec)return null;
  for(const [k,v] of Object.entries(d.delivered))if(now-v>10*86400000)delete d.delivered[k];
  d.delivered[key]=now;
  return spec;
 });
 if(!send)return;
 const {release,...payload}=send;
 try{await api.sendMessage({chat_id:user,parse_mode:'HTML',...payload});}
 catch(e){
  // Retry only explicit Telegram flood-control refusals. Ambiguous failures could have delivered.
  if(e?.parameters?.retry_after)await mutate(user,d=>{delete d.delivered[key];if(release&&d.lastReleaseDigest===release)delete d.lastReleaseDigest;});
  console.error('Notification delivery failed',e?.error_code??'transport');
 }
}
async function delegationUpdates(user,now){
 const person=delegates().find(p=>p.id===user);
 if(!person||!OWNER)return;
 const d=await read(user);
 const candidates=d.items.filter(t=>t.delegated&&t.due<=now||t.delegated&&t.done);
 const notifyOne=async (t,status)=>{
  const mark=status+':'+t.occ;
  if(t.delegateNotified?.[mark])return;
  const claim=await mutate(user,live=>{
   const item=live.items.find(x=>x.id===t.id&&x.occ===t.occ);
   if(!item||item.delegateNotified?.[mark])return false;
   (item.delegateNotified??={})[mark]=true;
   return true;
  });
  if(!claim)return;
  try{
   const button=appButton();
   await api.sendMessage({chat_id:OWNER,parse_mode:'HTML',text:compose(status==='done'?'Поручение выполнено':'Поручение · Просрочка',person.name+' · '+t.title),...(button?{reply_markup:kb([button])}:{})});
  }catch(e){
   if(e?.parameters?.retry_after)await mutate(user,live=>{const item=live.items.find(x=>x.id===t.id&&x.occ===t.occ);if(item?.delegateNotified)delete item.delegateNotified[mark];});
   console.error('Delegation update failed',e?.error_code??'transport');
  }
 };
 for(const t of candidates.filter(t=>t.done&&!t.delegateNotified?.['done:'+t.occ]||t.due<=now&&(!t.done||t.completed>t.due)&&!t.delegateNotified?.['late:'+t.occ]).slice(0,12)){
  if(t.due<=now&&(!t.done||t.completed>t.due))await notifyOne(t,'late');
  if(t.done)await notifyOne(t,'done');
 }
}
async function tickUser(input,user,now){
 const d=await read(user);if(!d.enabled)return;
 const [day,hm]=local(now).split('T');
 const h=Number(hm.slice(0,2)), minute=Number(hm.slice(3)), mins=60*h+minute;
 const button=appButton(), plan=appButton(true);
 if(input?.daily==='morning'||(mins>=540&&mins<545))await once(user,'morning:'+day,now,live=>{
  let release;
  const block=live.lastReleaseDigest===releaseId?'':'\n\n'+bold('Что нового')+'\n'+bold('• '+releaseNews);
  let rows=12,text=digest(live,now,rows)+block;
  while(text.length>4096&&rows>2){rows-=2;text=digest(live,now,rows)+block;}
  if(block&&text.length<=4096)live.lastReleaseDigest=release=releaseId;
  return {text,release,...(button?{reply_markup:kb([button])}:{})};
 });
 if(input?.daily==='evening'||(mins>=1290&&mins<1295))await once(user,'evening:'+day,now,()=>({text:bold(nightPrompt),...(plan?{reply_markup:kb([plan])}:{})}));
 if(input?.daily)return;
 await delegationUpdates(user,now);
 let count=0;
 const queue=d.items.map(x=>[x,reminder(x,now)]).filter(([,e])=>e&&!d.delivered[e.id]).sort(([x,xe],[y,ye])=>Number(ye.late)-Number(xe.late)||x.due-y.due);
 for(const [item,ev] of queue){
  if(count++>=6)break;
  await once(user,ev.id,now,live=>{
   const t=live.items.find(x=>x.id===item.id);
   if(!t||reminder(t,now)?.id!==ev.id)return null;
   const body=t.delegated?(ev.late?'Поручение · Просрочка':'Поручение · за '+ev.label):ev.late?'🚨 ЧП · ПРОСРОЧКА\nДедлайн просрочен':'Напоминание · за '+ev.label;
   const voice=user===OWNER?(t.lastMissedDue!=null&&!ev.late?missedMoveLine(t)+' '+reminderLine(t,ev):reminderLine(t,ev)):ev.late?'Задача ещё открыта. Отметьте её, когда закончите.':'Проверьте, всё ли идёт по плану.';
   return {text:compose(body,taskText(t,userCategories(live,user===OWNER)),voice),reply_markup:reminderKeyboard(t,now)};
  });
 }
}

export default async function(input){
 const now=Date.now();if(quiet(now))return;
 const results=await Promise.allSettled(accounts().map(user=>tickUser(input,user,now)));
 if(results.some(r=>r.status==='rejected'))console.error('One or more notification schedules failed.');
}
