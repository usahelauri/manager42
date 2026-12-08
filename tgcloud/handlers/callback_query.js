import { api } from 'sdk';
import { allowed } from '../lib/config.js';
import { finishTask, newTask } from '../lib/core.js';
import { bold, appKeyboard } from '../lib/messages.js';
import { mutate } from '../lib/storage.js';
export default async function(q){
 const user=q?.from?.id;
 if(!allowed(user)||q.message?.chat?.type!=='private'||q.message.chat.id!==user)return;
 const m=/^(confirm|again|done):([\d]+)(?::([\d]+))?$/.exec(q.data??'');
 if(!m||(m[1]==='done')!==Boolean(m[3])||typeof q.id!=='string')return;
 const [,op,id,occ]=m, now=Date.now();
 const result=await mutate(user,d=>{
   if(op==='done'){
    return finishTask(d.items,id,+occ,now)?'Выполнено.':'Эта отметка уже не актуальна.';
   }
   const draft=d.drafts[id];
   if(!draft||draft.status!=='pending'||now-draft.at>86400000)return 'Этот черновик уже закрыт.';
   if(op==='again'){draft.status='cancelled';return 'Отправьте задачу заново.';}
   if(d.items.filter(t=>!t.done).length>=250)return 'Слишком много открытых задач.';
   draft.status='saved';
   d.items.push(newTask(draft.f,String(++d.seq),now));
   return 'Задача сохранена.';
 });
 await api.answerCallbackQuery({callback_query_id:q.id,text:result});
 if(result==='Слишком много открытых задач.')return;
 try{await api.editMessageReplyMarkup({chat_id:user,message_id:q.message.message_id,reply_markup:appKeyboard()??{inline_keyboard:[]}});}catch{}
 if(op==='confirm'&&result==='Задача сохранена.')await api.sendMessage({chat_id:user,text:bold(result),parse_mode:'HTML',reply_markup:appKeyboard()});
}
