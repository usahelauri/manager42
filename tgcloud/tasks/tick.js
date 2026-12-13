import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { activeAccounts } from '../lib/access.js';
import { delegationDirectory } from '../lib/directory.js';
import { mutate, read } from '../lib/storage.js';
import { local, quiet, reminder, userCategories, categoryGoals, goalProgress, goalValue } from '../lib/core.js';
import { kb, appButton, digest, reminderKeyboard, missedMoveLine, bold, compose, reminderText, italic, phraseMood } from '../lib/messages.js';
import { reminderSticker } from '../lib/sticker-choices.js';
import { reminderLine } from '../lib/reminder-voice.js';
// These are announcements, not deployment versions. Only add genuinely new
// copy under a new ID, with a limited delivery window in the morning digest.
const morningAnnouncements=[
 {id:'important-notes-v62',from:'2026-12-14',through:'2026-12-17',text:'В «Разделах» появились «Важные заметки». Они используют те же категории, что задачи, но не имеют сроков и напоминаний. Заметки можно менять или удалять. Их видите только вы.'},
 {id:'digest-news-once',from:'2026-12-13',through:'2026-12-15',text:'«Что нового» теперь появляется в утренней сводке только один раз для каждого обновления.'},
 {id:'reading-library-access-v52',from:'2026-12-14',through:'2026-12-17',text:'В разделе «Саморазвитие» открылась библиотека. Книги можно читать в приложении или получить файлом в личном чате с Олегом, если файл не больше 50 МБ. Открытые книги сохраняются в «К прочтению». Там же есть подсказка «Как пользоваться». Список, отметки и прогресс видны только вам. В напоминаниях теперь видны время до дедлайна и цвет важности. Мини-приложение загружает задачи раньше, а читалку только при открытии.'},
];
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
async function once(user,key,now,make,sendSticker,sendReminderMessage){
 const send=await mutate(user,d=>{
  if(!d.enabled||d.delivered[key])return null;
  const spec=make(d);
  if(!spec)return null;
  for(const [k,v] of Object.entries(d.delivered))if(now-v>10*86400000)delete d.delivered[k];
  d.delivered[key]=now;
  return spec;
 });
 if(!send)return;
 const {announcements,sticker,mood,...payload}=send;
 let message;
 try{const input={chat_id:user,parse_mode:'HTML',...payload};message=await (mood&&sendReminderMessage?sendReminderMessage(input,mood):api.sendMessage(input));}
 catch(e){
  // Retry only explicit Telegram flood-control refusals. Ambiguous failures could have delivered.
  if(e?.parameters?.retry_after)await mutate(user,d=>{delete d.delivered[key];for(const id of announcements??[])if(d.morningNewsSent?.[id]===now)delete d.morningNewsSent[id];});
  console.error('Notification delivery failed',e?.error_code??'transport');
 }
 if(message?.message_id&&sticker&&sendSticker)await sendSticker({user,key:sticker,messageId:message.message_id});
}
async function delegationUpdates(user,now,people,sendSticker){
 const person=people.find(p=>p.id===user);
 if(!person||!OWNER)return;
 const d=await read(user);
 const candidates=d.items.filter(t=>t.delegated&&t.due<=now||t.delegated&&t.done);
 const notifyOne=async (t,status)=>{
  const mark=status+':'+t.occ;
  if(t.delegateNotified?.[mark])return;
  const claim=await mutate(user,live=>{
   const item=live.items.find(x=>x.id===t.id&&x.occ===t.occ);
   if(!item?.delegated||item.rev!==t.rev||item.delegateNotified?.[mark])return false;
   if(status==='done'?!item.done:!(item.due<=now&&(!item.done||item.completed>item.due)))return false;
   (item.delegateNotified??={})[mark]=true;
   return true;
  });
  if(!claim)return;
  try{
   const button=appButton();
   const receipt=await api.sendMessage({chat_id:OWNER,parse_mode:'HTML',text:compose(status==='done'?'Поручение выполнено':'Поручение · Просрочка',person.name+' · '+t.title),...(button?{reply_markup:kb([button])}:{})});
   if(receipt?.message_id&&sendSticker)await sendSticker({user:OWNER,key:status==='done'?'praise':'overdue',messageId:receipt.message_id});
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
async function tickUser(input,user,now,people,sendSticker,sendReminderMessage){
 const d=await read(user);if(!d.enabled)return;
 const [day,hm]=local(now).split('T');
 const h=Number(hm.slice(0,2)), minute=Number(hm.slice(3)), mins=60*h+minute;
 const button=appButton(), plan=appButton(true);
 if(input?.daily==='morning'||(mins>=540&&mins<545))await once(user,'morning:'+day,now,live=>{
  const pending=morningAnnouncements.filter(n=>n.from<=day&&day<=n.through&&!Object.hasOwn(live.morningNewsSent??{},n.id));
  const block=pending.length?'\n\n'+bold('Что нового')+'\n'+pending.map(n=>bold('• '+n.text)).join('\n'):'';
  let rows=12, planText=digest(live,now,rows);
  while(planText.length+block.length>4096&&rows>2){rows-=2;planText=digest(live,now,rows);}
  let announcements;
  if(block&&planText.length+block.length<=4096){
   planText+=block;
   announcements=pending.map(n=>n.id);
   for(const id of announcements)(live.morningNewsSent??={})[id]=now;
  }
  return {text:planText,announcements,...(button?{reply_markup:kb([button])}:{})};
 });
 if(input?.daily==='evening'||(mins>=1290&&mins<1295))await once(user,'evening:'+day,now,live=>({text:eveningText(live,user===OWNER),...(plan?{reply_markup:kb([plan])}:{})}));
 if(input?.daily)return;
 await delegationUpdates(user,now,people,sendSticker);
 let count=0;
 const queue=d.items.map(x=>[x,reminder(x,now)]).filter(([,e])=>e&&!d.delivered[e.id]).sort(([x,xe],[y,ye])=>Number(ye.late)-Number(xe.late)||x.due-y.due);
 for(const [item,ev] of queue){
  if(count++>=6)break;
  await once(user,ev.id,now,live=>{
   const t=live.items.find(x=>x.id===item.id);
   if(!t||reminder(t,now)?.id!==ev.id)return null;
   const voice=user===OWNER?(t.lastMissedDue!=null&&!ev.late?missedMoveLine(t)+' '+reminderLine(t,ev):reminderLine(t,ev)):ev.late?'Задача ещё открыта. Отметьте её, когда закончите.':'Проверьте, всё ли идёт по плану.';
   const text=reminderText(t,userCategories(live,user===OWNER),voice,ev);
   return {text,reply_markup:reminderKeyboard(t,now),sticker:reminderSticker(ev),mood:phraseMood(t,ev)};
  },sendSticker,sendReminderMessage);
 }
}

export default async function(input,{sendSticker,sendReminderMessage}={}){
 const now=Date.now();if(quiet(now))return;
 const people=OWNER?await delegationDirectory().catch(()=>[]):[];
 const results=await Promise.allSettled((await activeAccounts()).map(user=>tickUser(input,user,now,people,sendSticker,sendReminderMessage)));
 if(results.some(r=>r.status==='rejected'))console.error('One or more notification schedules failed.');
}
