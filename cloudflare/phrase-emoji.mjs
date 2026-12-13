import {phraseFaces} from '../tgcloud/lib/messages.js';

export function decoratePhrase(text,mood,id){
 const symbol=phraseFaces[mood]?.emoji;
 if(!symbol||typeof id!=='string'||!/^\d{1,24}$/u.test(id))return text;
 const anchor='\n\n<i>'+symbol+' «';
 return text.replace(anchor,'\n\n<i><tg-emoji emoji-id="'+id+'">'+symbol+'</tg-emoji> «');
}
export function makePhraseSender({api,files,now=Date.now}){
 let coolOff=0;
 return async function send(payload,mood){
  let formatted=payload.text;
  if(now()>=coolOff){
   try{formatted=decoratePhrase(formatted,mood,(await files())?.[mood]);}catch{}
  }
  if(formatted===payload.text)return api.sendMessage(payload);
  try{
   const sent=await api.sendMessage({...payload,text:formatted});
   if(!sent?.entities?.some(e=>e.type==='custom_emoji'))coolOff=now()+3600000;
   return sent;
  }catch(e){
   // A definite invalid request is safe to retry; transport errors are ambiguous.
   if(e?.error_code!==400)throw e;
   coolOff=now()+3600000;
   return api.sendMessage(payload);
  }
 };
}
