import { api } from 'sdk';
import { hasAccess } from '../lib/access.js';
import { OWNER } from '../lib/config.js';
import { infer, InputError, userCategories } from '../lib/core.js';
import { mutate } from '../lib/storage.js';
import { storeDelegateNames, inviteDelegates } from '../lib/directory.js';
import { kb, appKeyboard, bold, compose, greetingTone, taskText, actionLink, reminderText } from '../lib/messages.js';

export default async function (msg,options={}) {
 const user=msg?.from?.id;
 if(!(await hasAccess(user))||msg.chat?.type!=='private'||msg.chat.id!==user)return;
 const send=(text,keyboard,mood)=>{const reply_markup=appKeyboard(keyboard);
  const input={chat_id:user,text,parse_mode:'HTML',...(reply_markup?{reply_markup}:{})};
  return mood&&options.sendReminderMessage?options.sendReminderMessage(input,mood):api.sendMessage(input);
 };
 const say=(text,reply_markup)=>send(bold(text),reply_markup);
 if(typeof msg.text!=='string')return say('Отправьте задачу текстом.');
 const text=msg.text.trim();
 if(!options.transcript&&/^\/test_reminder(?:@OlegPitlaneTasksBot)?$/iu.test(text)){
  if(user!==OWNER)return;
  if(!Number.isSafeInteger(msg.message_id)||msg.message_id<1)return;
  const claimed=await mutate(user,d=>{
   if(d.lastTestReminder===msg.message_id)return false;
   d.lastTestReminder=msg.message_id;return true;
  });
  if(!claimed)return;
  const sample={title:'Тест: подготовить заметки к встрече',category:'work',priority:'yellow',repeat:'none',due:Date.now()+86400000};
  const sent=await send(reminderText(sample,{work:'Работа'},'Важное тоже нужно ставить в расписание.',{lead:1440}),kb([{text:'✓ Выполнено',callback_data:'test-reminder-done'}]),'strict');
  if(options.sendSticker&&sent?.message_id)await options.sendSticker({user,key:'check',messageId:sent.message_id});
  return sent;
 }
 if(!options.transcript&&/^\/(start|help|tasks)(?:\s|$)/u.test(text)){
  await mutate(user,d=>{d.enabled=true;});
  return say('Привет! Я Олег. Помогаю разложить дела по полочкам и напоминаю о сроках.\n\n'+greetingTone+'\n\nНапишите задачу, например: «Личное, позвонить маме завтра в 15:00». Перед сохранением покажу черновик.');
 }
 if(!options.transcript&&/^\/delegate_names(?:\s|$)/u.test(text)){
  if(user!==OWNER)return say('Для подсказки отправьте /help.');
  try{
   const names=await storeDelegateNames(user,text.replace(/^\/delegate_names\s*/u,''));
   return say('Исполнители сохранены: '+names.join(', ')+'.');
  }catch(e){if(e instanceof InputError)return say(e.message);throw e;}
 }
 if(!options.transcript&&/^\/delegate_invite(?:\s|$)/u.test(text)){
  if(user!==OWNER)return say('Для подсказки отправьте /help.');
  try{
   const names=await inviteDelegates(user,text.replace(/^\/delegate_invite\s*/u,''));
   return say('Доступ открыт: '+names.join(', ')+'.');
  }catch(e){if(e instanceof InputError)return say(e.message);throw e;}
 }
 if(!options.transcript&&text.startsWith('/'))return say('Для подсказки отправьте /help.');
 if(!Number.isSafeInteger(msg.message_id)||msg.message_id<1)return;
 const id=String(msg.message_id), now=Date.now();
 let preview;
 try{
  preview=await mutate(user,d=>{
   const categories=userCategories(d,user===OWNER);
   const f=infer(text,now,categories);
   d.enabled=true;
   for(const [key,draft] of Object.entries(d.drafts)) if(now-draft.at>86400000)delete d.drafts[key];
   if(d.drafts[id]&&d.drafts[id].status!=='pending')return null;
   if(!d.drafts[id]){
    if(Object.keys(d.drafts).length>=150)throw new InputError('Слишком много черновиков. Подтвердите или отмените старые.');
    d.drafts[id]={f,at:now,status:'pending'};
   }
   return taskText(d.drafts[id].f,categories);
  });
 }catch(e){
  if(e instanceof InputError)return options.transcript?send(compose(e.message,'Расшифровка: '+options.transcript)):say(e.message);
  throw e;
 }
 if(preview){
  const fix=actionLink('Исправить черновик','draft_'+id);
  return send(compose('Проверьте перед сохранением.',options.transcript?'Расшифровка: '+options.transcript+'\n\n'+preview:preview),
   kb([{text:'Подтвердить',callback_data:'confirm:'+id}],...(fix?[[fix]]:[]),[{text:'Отправить заново',callback_data:'again:'+id}]));
 }
}
