import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { activeAccounts } from '../lib/access.js';
import { delegationDirectory } from '../lib/directory.js';
import { mutate, read } from '../lib/storage.js';
import { local, quiet, reminder, userCategories, categoryGoals, goalProgress, goalValue } from '../lib/core.js';
import { kb, appButton, digest, reminderKeyboard, missedMoveLine, bold, compose, taskText, italic } from '../lib/messages.js';
import { reminderLine } from '../lib/reminder-voice.js';
const releaseId='reading-section-v35';
const releaseNews=[
 'В «Ближайших» дни сворачиваются, а категории теперь в компактном списке. Обучение показывает, как открыть категорию.',
 'В настройках три темы: «Светлая», «Тёмная» и жёлто-красная «Аркада».',
 'Новые подписи задач: «Простая», «Важная», «Паническая» и «Просрочка».',
 'Поручения от владельца выделены чёрно-белым. В «Поручениях» владелец назначает их, а исполнители видят только свои.',
 'В напоминаниях реплика Олега идёт первой. Тон по-прежнему строже к дедлайну, но без мата и оскорблений.',
 'В меню появился отдельный раздел для списка книг и отметок о прочитанном (для владельца).',
 'Распознанная категория теперь записывается отдельно и не дублируется в названии задачи.',
 'В категориях появились измеримые цели. Например, было 25 мин, сейчас 20 мин, цель — 15 мин. Прогресс виден в вечернем сообщении.'
].join('\n• ');
const nightPrompt='Какие задачи поставим, чтобы в ближайшее время получить новые результаты?';
function eveningText(state,legacy){
 const entries=Object.entries(categoryGoals(state,legacy)), categories=userCategories(state,legacy);
 if(!entries.length)return bold(nightPrompt);
 const rows=[];
 let size=0;
 const tail='\n\n'+bold('Остальные цели смотрите в приложении.');
 const head=bold('Ваши цели');
 const question='\n\n'+bold('Какая задача поможет приблизиться к одной из целей?');
 for(const [id,g] of entries){
  const progress=goalProgress(g), number=x=>goalValue(x,'');
  const units=g.unit?' '+g.unit:'';
  const data='Было '+number(g.start)+' → сейчас '+number(g.current)+' → цель '+number(g.target)+units+' · '+(progress.reached?'достигнута':progress.percent+'%');
  const row=bold(categories[id])+': '+italic(g.title)+'\n'+italic(data);
  if(size+row.length+head.length+question.length+tail.length+4>3980)break;
  rows.push(row); size+=row.length+2;
 }
 return head+'\n\n'+rows.join('\n\n')+(rows.length<entries.length?tail:'')+question;
}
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
async function delegationUpdates(user,now,people){
 const person=people.find(p=>p.id===user);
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
async function tickUser(input,user,now,people){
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
 if(input?.daily==='evening'||(mins>=1290&&mins<1295))await once(user,'evening:'+day,now,live=>({text:eveningText(live,user===OWNER),...(plan?{reply_markup:kb([plan])}:{})}));
 if(input?.daily)return;
 await delegationUpdates(user,now,people);
 let count=0;
 const queue=d.items.map(x=>[x,reminder(x,now)]).filter(([,e])=>e&&!d.delivered[e.id]).sort(([x,xe],[y,ye])=>Number(ye.late)-Number(xe.late)||x.due-y.due);
 for(const [item,ev] of queue){
  if(count++>=6)break;
  await once(user,ev.id,now,live=>{
   const t=live.items.find(x=>x.id===item.id);
   if(!t||reminder(t,now)?.id!==ev.id)return null;
   const kind=t.delegated?'Поручение':'Напоминание';
   const timing=ev.late?'ПРОСРОЧКА':'за '+ev.label;
   const icon=ev.late?'🚨':ev.lead<=15?'⏰':t.priority==='red'||ev.lead<=60?'⚠️':t.priority==='yellow'?'🔔':'⏳';
   const voice=user===OWNER?(t.lastMissedDue!=null&&!ev.late?missedMoveLine(t)+' '+reminderLine(t,ev):reminderLine(t,ev)):ev.late?'Задача ещё открыта. Отметьте её, когда закончите.':'Проверьте, всё ли идёт по плану.';
   const details=taskText(t,userCategories(live,user===OWNER));
   const text=bold(icon+' '+voice)+'\n\n'+bold(kind+' · '+timing)+'\n'+italic(details);
   return {text,reply_markup:reminderKeyboard(t,now)};
  });
 }
}

export default async function(input){
 const now=Date.now();if(quiet(now))return;
 const people=OWNER?await delegationDirectory().catch(()=>[]):[];
 const results=await Promise.allSettled((await activeAccounts()).map(user=>tickUser(input,user,now,people)));
 if(results.some(r=>r.status==='rejected'))console.error('One or more notification schedules failed.');
}
