import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { hasAccess } from '../lib/access.js';
import { finishTask, newTask, pendingDraft } from '../lib/core.js';
import { bold, appKeyboard, reminderKeyboard } from '../lib/messages.js';
import { mutate, read } from '../lib/storage.js';
export default async function(q,{sendSticker}={}){
 const user=q?.from?.id;
 if(!(await hasAccess(user))||q.message?.chat?.type!=='private'||q.message.chat.id!==user)return;
 if(q.data==='test-reminder-done'&&user===OWNER&&typeof q.id==='string')return api.answerCallbackQuery({callback_query_id:q.id,text:'Это тест. Ни одна задача не изменена.'});
 const m=/^(confirm|again|done|move):(\d{1,16})(?::(\d{1,16}))?$/.exec(q.data??'');
 if(!m||(['done','move'].includes(m[1]))!==Boolean(m[3])||typeof q.id!=='string')return;
 const [,op,id,occ]=m, now=Date.now();
 if(op==='move'){
  await api.answerCallbackQuery({callback_query_id:q.id,text:'Откройте задачи и измените срок в карточке.'});
  const t=(await read(user)).items.find(x=>x.id===id&&!x.done&&x.occ===+occ);
  try{await api.editMessageReplyMarkup({chat_id:user,message_id:q.message.message_id,reply_markup:(t?reminderKeyboard(t):appKeyboard())??{inline_keyboard:[]}});}catch{}
  return;
 }
 const result=await mutate(user,d=>{
   if(op==='done'){
    return finishTask(d.items,id,+occ,now)?'Выполнено.':'Эта отметка уже не актуальна.';
   }
   const draft=pendingDraft(d,id,now);
   if(!draft)return 'Этот черновик уже закрыт.';
   if(op==='again'){draft.status='cancelled';return 'Отправьте задачу заново.';}
   if(d.items.filter(t=>!t.done).length>=250)return 'Слишком много открытых задач.';
   draft.status='saved';
   d.items.push(newTask(draft.f,String(++d.seq),now));
   return 'Задача сохранена.';
 });
 const toast=result;
 await api.answerCallbackQuery({callback_query_id:q.id,text:toast});
 if(result==='Слишком много открытых задач.')return;
 try{await api.editMessageReplyMarkup({chat_id:user,message_id:q.message.message_id,reply_markup:appKeyboard()??{inline_keyboard:[]}});}catch{}
 if(op==='confirm'&&result==='Задача сохранена.'){
  const receipt=await api.sendMessage({chat_id:user,text:bold(result),parse_mode:'HTML',reply_markup:appKeyboard()});
  if(receipt?.message_id&&sendSticker)await sendSticker({user,key:'recorded',messageId:receipt.message_id});
 }
 if(op==='done'&&result==='Выполнено.'&&sendSticker)
  await sendSticker({user,key:'done',messageId:q.message?.message_id});
}
