import { api } from 'sdk';
import { OWNER, allowed } from '../lib/config.js';
import { finishTask, newTask, pendingDraft, quickMoveDue, updateTask, userCategories } from '../lib/core.js';
import { bold, appKeyboard, when, compose, taskText, missedMoveLine } from '../lib/messages.js';
import { mutate } from '../lib/storage.js';
export default async function(q){
 const user=q?.from?.id;
 if(!allowed(user)||q.message?.chat?.type!=='private'||q.message.chat.id!==user)return;
 const m=/^(confirm|again|done|move):(\d{1,16})(?::(\d{1,16}))?$/.exec(q.data??'');
 if(!m||(['done','move'].includes(m[1]))!==Boolean(m[3])||typeof q.id!=='string')return;
 const [,op,id,occ]=m, now=Date.now();
 const result=await mutate(user,d=>{
   if(op==='done'){
    return finishTask(d.items,id,+occ,now)?'Выполнено.':'Эта отметка уже не актуальна.';
   }
   if(op==='move'){
    const task=d.items.find(t=>t.id===id);
    if(!task||task.done||task.occ!==+occ)return 'Эта отметка уже не актуальна.';
    if(task.delegated)return 'Срок поручения назначает владелец.';
    const due=quickMoveDue(task,now);
    if(!due)return 'Выберите новую дату в приложении.';
    updateTask(task,{due},now);
    return {due,oldMiss:task.lastMissedDue!=null,details:taskText(task,userCategories(d,user===OWNER)),line:missedMoveLine(task)};
   }
   const draft=pendingDraft(d,id,now);
   if(!draft)return 'Этот черновик уже закрыт.';
   if(op==='again'){draft.status='cancelled';return 'Отправьте задачу заново.';}
   if(d.items.filter(t=>!t.done).length>=250)return 'Слишком много открытых задач.';
   draft.status='saved';
   d.items.push(newTask(draft.f,String(++d.seq),now));
   return 'Задача сохранена.';
 });
 const toast=typeof result==='string'?result:'Новый срок: '+when(result.due);
 await api.answerCallbackQuery({callback_query_id:q.id,text:toast});
 if(result==='Слишком много открытых задач.')return;
 try{await api.editMessageReplyMarkup({chat_id:user,message_id:q.message.message_id,reply_markup:appKeyboard()??{inline_keyboard:[]}});}catch{}
 if(op==='move'&&typeof result==='object')await api.sendMessage({chat_id:user,text:compose('Срок перенесён.',result.details,
  result.oldMiss&&user===OWNER?result.line:null),parse_mode:'HTML',reply_markup:appKeyboard()});
 if(op==='confirm'&&result==='Задача сохранена.')await api.sendMessage({chat_id:user,text:bold(result),parse_mode:'HTML',reply_markup:appKeyboard()});
}
