import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { activeAccounts } from '../lib/access.js';
import { delegationDirectory } from '../lib/directory.js';
import { mutate, read } from '../lib/storage.js';
import { local, quiet, reminder, userCategories, categoryGoals, goalProgress, goalValue } from '../lib/core.js';
import { kb, appButton, digest, reminderKeyboard, missedMoveLine, bold, compose, reminderText, italic, phraseMood } from '../lib/messages.js';
import { reminderSticker } from '../lib/sticker-choices.js';
import {reminderExpiry,digestSlot,reminderHandled} from '../lib/notification-plan.js';
import {reserveNotification,settleNotification,deliveryFailure,yesterdayDeliveryIssues} from '../lib/notification-delivery.js';
import { reminderLine } from '../lib/reminder-voice.js';
// These are announcements, not deployment versions. Only add genuinely new
// copy under a new ID, with a limited delivery window in the morning digest.
const morningAnnouncements=[
 {id:'important-notes-v62',from:'2026-12-14',through:'2026-12-17',text:'В «Разделах» появились «Важные заметки». Они используют те же категории, что задачи, но не имеют сроков и напоминаний. Заметки можно менять или удалять. Их видите только вы. Если Telegram просит подождать, Олег теперь повторяет отправку напоминания.'},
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
async function once(user,key,now,make,sendSticker,sendReminderMessage,change=mutate,metadata,clock=Date.now){
 const job=await change(user,d=>reserveNotification(d,key,now,make,metadata));
 if(!job)return;
 const {announcements,sticker,mood,...payload}=job.payload;
 let message,result;
 try{
  const input={chat_id:user,parse_mode:'HTML',...payload};
  message=await (mood&&sendReminderMessage?sendReminderMessage(input,mood):api.sendMessage(input));
  result=Number.isSafeInteger(message?.message_id)&&message.message_id>0?{type:'accepted'}:{type:'uncertain'};
 }catch(e){
  result=deliveryFailure(e,clock());
  console.error('Notification delivery failed',e?.error_code??'transport');
 }
 await change(user,d=>settleNotification(d,key,clock(),job.attempt,result));
 if(result.type==='accepted'&&sticker&&sendSticker)await sendSticker({user,key:sticker,messageId:message.message_id}).catch(()=>{});
}
async function delegationUpdates(user,now,people,sendSticker,get,change){
 const person=people.find(p=>p.id===user);
 if(!person||!OWNER)return;
 const d=await get(user);
 const candidates=d.items.filter(t=>t.delegated&&t.due<=now||t.delegated&&t.done);
 const notifyOne=async (t,status)=>{
  const mark=status+':'+t.occ;
  if(t.delegateNotified?.[mark]||(t.delegateRetryAt?.[mark]??0)>now)return;
  const claim=await change(user,live=>{
   const item=live.items.find(x=>x.id===t.id&&x.occ===t.occ);
   if(!item?.delegated||item.rev!==t.rev||item.delegateNotified?.[mark])return false;
   if(status==='done'?!item.done:!(item.due<=now&&(!item.done||item.completed>item.due)))return false;
   (item.delegateNotified??={})[mark]=true;
   return true;
  });
  if(!claim)return;
  try{
   const button=appButton();
   const receipt=await api.sendMessage({chat_id:OWNER,parse_mode:'HTML',text:compose(status==='done'?'Просьба выполнена':'Просьба · Просрочка',person.name+' · '+t.title),...(button?{reply_markup:kb([button])}:{})});
   if(receipt?.message_id&&sendSticker)await sendSticker({user:OWNER,key:status==='done'?'praise':'overdue',messageId:receipt.message_id});
  }catch(e){
   const delivery=deliveryFailure(e,Date.now());
   if(delivery.type==='retry')await change(user,live=>{
    const item=live.items.find(x=>x.id===t.id&&x.occ===t.occ);
    if(item?.delegateNotified){
     delete item.delegateNotified[mark];
     (item.delegateRetryAt??={})[mark]=delivery.nextAt;
    }
   });
   console.error('Delegation update failed',e?.error_code??'transport');
  }
 };
 for(const t of candidates.filter(t=>(t.done&&!t.delegateNotified?.['done:'+t.occ]&&(t.delegateRetryAt?.['done:'+t.occ]??0)<=now)||(t.due<=now&&(!t.done||t.completed>t.due)&&!t.delegateNotified?.['late:'+t.occ]&&(t.delegateRetryAt?.['late:'+t.occ]??0)<=now)).slice(0,12)){
  if(t.due<=now&&(!t.done||t.completed>t.due))await notifyOne(t,'late');
  if(t.done)await notifyOne(t,'done');
 }
}
export async function tickUser(input,user,now,people,sendSticker,sendReminderMessage,{get=read,change=mutate,clock=Date.now}={}){
 const d=await get(user);if(!d.enabled)return;
 if(!input?.daily)for(const [key,job] of Object.entries(d.notificationJobs??{}).filter(([,j])=>j.nextAt<=now).slice(0,6)){
  await once(user,key,now,null,sendSticker,sendReminderMessage,change,undefined,clock);
 }
 const [day,hm]=local(now).split('T');
 const h=Number(hm.slice(0,2)), minute=Number(hm.slice(3)), mins=60*h+minute;
 const button=appButton(), plan=appButton(true);
 const at=kind=>digestSlot(input?.alarm?user:0,day,kind);
 if(input?.daily==='morning'||(mins>=540&&mins<545&&now>=at('morning')))await once(user,'morning:'+day,now,live=>{
  const pending=morningAnnouncements.filter(n=>n.from<=day&&day<=n.through&&!Object.hasOwn(live.morningNewsSent??{},n.id));
  const block=pending.length?'\n\n'+bold('Что нового')+'\n'+pending.map(n=>bold('• '+n.text)).join('\n'):'';
  const {failed,uncertain}=yesterdayDeliveryIssues(live,now);
  const issues=failed||uncertain?'\n\n'+bold('Вчера: не отправлено '+failed+' · без подтверждения '+uncertain+'.'):'';
  let rows=12, planText=digest(live,now,rows);
  while(planText.length+block.length+issues.length>4096&&rows>2){rows-=2;planText=digest(live,now,rows);}
  if(issues&&planText.length+issues.length<=4096)planText+=issues;
  let announcements;
  if(block&&planText.length+block.length<=4096){
   planText+=block;
   announcements=pending.map(n=>n.id);
   for(const id of announcements)(live.morningNewsSent??={})[id]=now;
  }
  return {text:planText,announcements,...(button?{reply_markup:kb([button])}:{})};
 },undefined,undefined,change,undefined,clock);
 if(input?.daily==='evening'||(mins>=1290&&mins<1295&&now>=at('evening')))await once(user,'evening:'+day,now,live=>({text:eveningText(live,user===OWNER),...(plan?{reply_markup:kb([plan])}:{})}),undefined,undefined,change,undefined,clock);
 if(input?.daily)return;
 await delegationUpdates(user,now,people,sendSticker,get,change);
 let count=0;
 const queue=d.items.map(x=>[x,reminder(x,now)]).filter(([,e])=>e&&!reminderHandled(d,e)).sort(([x,xe],[y,ye])=>Number(ye.late)-Number(xe.late)||x.due-y.due);
 for(const [item,ev] of queue){
  if(count++>=6)break;
  await once(user,ev.id,now,live=>{
   const t=live.items.find(x=>x.id===item.id);
   if(!t||reminder(t,now)?.id!==ev.id||reminderHandled(live,ev))return null;
   const voice=user===OWNER?(t.lastMissedDue!=null&&!ev.late?missedMoveLine(t)+' '+reminderLine(t,ev):reminderLine(t,ev)):ev.late?'Задача ещё открыта. Отметьте её, когда закончите.':'Проверьте, всё ли идёт по плану.';
   const text=reminderText(t,userCategories(live,user===OWNER),voice,ev);
   return {text,reply_markup:reminderKeyboard(t,now),sticker:reminderSticker(ev),mood:phraseMood(t,ev)};
  },sendSticker,sendReminderMessage,change,{ref:{id:item.id,occ:item.occ,rev:item.rev,due:item.due},expiresAt:reminderExpiry(item,ev,now)},clock);
 }
}

export default async function(input,{sendSticker,sendReminderMessage}={}){
 const now=Date.now();if(quiet(now))return;
 const people=OWNER?await delegationDirectory().catch(()=>[]):[];
 const results=await Promise.allSettled((await activeAccounts()).map(user=>tickUser(input,user,now,people,sendSticker,sendReminderMessage)));
 if(results.some(r=>r.status==='rejected'))console.error('One or more notification schedules failed.');
}
