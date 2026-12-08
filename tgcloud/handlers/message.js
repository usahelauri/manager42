import { api } from 'sdk';
import { OWNER } from '../lib/config.js';
import { infer } from '../lib/core.js';
import { mutate } from '../lib/storage.js';
import { kb, appButton, taskText } from '../lib/messages.js';

export default async function (msg) {
 if(!OWNER||msg.chat?.type!=='private'||msg.from?.id!==OWNER||msg.chat.id!==OWNER)return;
 const send=(text,reply_markup)=>api.sendMessage({chat_id:OWNER,text,...(reply_markup?{reply_markup}:{})});
 if(typeof msg.text!=='string')return send('Отправьте задачу текстом. Можно надиктовать её с клавиатуры.');
 const text=msg.text.trim();
 if(/^\/(start|help|tasks)(?:\s|$)/u.test(text)){
  await mutate(OWNER,d=>{d.enabled=true;});
  const b=appButton();
  return send('Я Олег, ваш помощник с задачами. Напишите задачу, например: «Маркетные, срочно, обновить прайс завтра в 15:00». Перед сохранением покажу черновик.',b?kb([b]):null);
 }
 if(text.startsWith('/'))return send('Для подсказки отправьте /help.');
 if(!text)return;
 if(text.length>1000)return send('Сообщение слишком длинное. Отправьте одну задачу до 1000 знаков.');
 const id=String(msg.message_id), now=Date.now(), f=infer(text,now);
 await mutate(OWNER,d=>{
   d.enabled=true;
   for(const [key,draft] of Object.entries(d.drafts)) if(now-draft.at>86400000)delete d.drafts[key];
   if(!d.drafts[id])d.drafts[id]={f,at:now,status:'pending'};
 });
 return send('Проверьте перед сохранением.\n\n'+taskText(f),kb([{text:'Подтвердить',callback_data:'confirm:'+id}],[{text:'Отправить заново',callback_data:'again:'+id}]));
}
