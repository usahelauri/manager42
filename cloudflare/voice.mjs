import {api,downloadVoice} from './api.mjs';
import {OWNER,accounts,allowed} from './config.mjs';
import {voiceState} from './storage.mjs';
import message from '../bot/handlers/message.js';
import {bold,appKeyboard} from '../bot/lib/messages.js';
const cap=1024*1024;
export const direct=m=>Number.isSafeInteger(m?.from?.id)&&allowed(m.from.id)&&m.chat?.type==='private'&&m.chat.id===m.from.id;
const say=(user,text)=>api.sendMessage({chat_id:user,text:bold(text),parse_mode:'HTML',reply_markup:appKeyboard()});
const notice='«Олег» теперь принимает голосовые до одной минуты. Для расшифровки бот передаёт в Cloudflare только запись, которую вы отправили ему в личку. Аудио в базе задач не хранится. Перед сохранением я покажу текст и предложу подтвердить задачу.';
export function voiceFile(m){
 if(m?.voice)return m.voice;
 // The owner can also check the pipeline with a synthetic Telegram audio attachment.
 if(m?.from?.id===OWNER){
  if(m.audio)return m.audio;
  if(m.document?.mime_type==='audio/ogg'&&/\.ogg$/i.test(m.document?.file_name??''))return m.document;
 }
 return null;
}
export async function transcribe(ai,bytes){
 const a=new Uint8Array(bytes);
 if(!(a.length>0&&a.length<=cap))throw new Error('audio bounds');
 let binary='';
 for(let i=0;i<a.length;i+=16384)binary+=String.fromCharCode(...a.subarray(i,i+16384));
 const result=await ai.run('@cf/openai/whisper-large-v3-turbo',{audio:btoa(binary),task:'transcribe',vad_filter:true});
 return typeof result?.text==='string'?result.text.trim().slice(0,1200):'';
}
async function announceGuest(user){
 if(!await voiceState(user,{type:'reserveAnnouncement'}))return 'previous';
 try{
  await say(user,notice);
  await voiceState(user,{type:'announcementSent'});
  return 'sent';
 }catch(e){
  // Retry definite non-delivery only. If transport outcome is unknown, avoid duplicate notices.
  if(e?.error_code)await voiceState(user,{type:'announcementRelease'});
  return 'failed';
 }
}
export async function launchVoice(owner,ai){
 if(owner!==OWNER||!ai)return;
 if(!(await voiceState(OWNER,{type:'status'})).tested)return say(owner,'Сначала пришлите голосовое, чтобы проверить расшифровку. Задачу подтверждать не нужно.');
 const guests=accounts().filter(u=>u!==OWNER);
 const results=await Promise.allSettled(guests.map(announceGuest));
 const count=name=>results.filter(r=>r.status==='fulfilled'&&r.value===name).length;
 return say(owner,'Голосовые проверены. Telegram принял уведомления для '+count('sent')+' из '+guests.length+' участников. Уже уведомляли: '+count('previous')+'. Не удалось: '+(guests.length-count('sent')-count('previous'))+'.');
}
export async function handleVoice(m,env){
 if(!direct(m))return;
 const user=m.from.id, file=voiceFile(m);
 if(!file)return;
 if(!env.AI)return say(user,'Расшифровка пока недоступна. Отправьте задачу текстом.');
 if(user!==OWNER&&!(await voiceState(user,{type:'status'})).announced){
  if(!(await voiceState(OWNER,{type:'status'})).tested)return say(user,'Голосовые пока проверяются. Отправьте задачу текстом.');
  if(await announceGuest(user)==='sent')return say(user,'Чтобы я расшифровал запись после уведомления, отправьте её ещё раз.');
  return;
 }
 if(!Number.isSafeInteger(m.message_id)||m.message_id<1)return;
 if((file.duration!=null&&(!Number.isFinite(file.duration)||file.duration<0||file.duration>60))||
    (file.file_size!=null&&(!Number.isSafeInteger(file.file_size)||file.file_size<1||file.file_size>cap)))return say(user,'Лимит голосового: 60 секунд и 1 МБ. Запишите задачу короче или отправьте текстом.');
 const claim=await voiceState(user,{type:'claim',id:m.message_id});
 if(claim==='duplicate')return;
 if(claim==='limit')return say(user,'Сегодня уже расшифровано 10 записей. Следующую задачу отправьте текстом.');
 let text;
 try{
  text=await transcribe(env.AI,await downloadVoice(file.file_id,cap));
 }catch{
  await say(user,'Не удалось расшифровать голосовое. Попробуйте ещё раз или отправьте задачу текстом.');
  return 'failed';
 }
 if(!text)return say(user,'В записи не разобрал слова. Говорите ближе к микрофону или отправьте задачу текстом.');
 await message({...m,text,voice:undefined,audio:undefined,document:undefined},{transcript:text});
 if(user===OWNER)await voiceState(user,{type:'tested'});
 return 'ok';
}
