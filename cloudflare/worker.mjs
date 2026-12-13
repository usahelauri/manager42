import {OWNER,appLink,BOT_USERNAME} from './config.mjs';
import {EndpointError,api,sendBookDocument} from './api.mjs';
import {secureEqual,verifiedUser} from './auth.mjs';
import {activeAccounts,hasAccess} from '../bot/lib/access.js';
import {tasksForVerifiedAccount} from '../bot/endpoints/tasks.js';
import message from '../bot/handlers/message.js';
import callback from '../bot/handlers/callback_query.js';
import tick from '../bot/tasks/tick.js';
import {metric,reserveReport,read,mutate,readerProgress,epubLibrary,pdfLibrary,privateNotes} from './storage.mjs';
import {actionMetric,period,reportTime,summary} from './metrics-core.mjs';
import {direct,voiceFile,handleVoice,launchVoice} from './voice.mjs';
import {calorieClock, CaloriesError, makeCalories} from './calories.mjs';
import {ReaderProgressError} from './reader-progress.mjs';
import {DiskError,makeDiskEpub} from './disk-epub.mjs';
import {shaHex,isBookId} from './epub-store.mjs';
import {digest,deadline} from './epub-import-permit.mjs';
import {ReadingError,makeReading} from './reading.mjs';
import {BookDocumentError,requestBookDocument} from './book-document.mjs';
import {makePhraseSender} from './phrase-emoji.mjs';
import {phraseFaces} from '../bot/lib/messages.js';
import {createStickerService} from './sticker-pack.mjs';
import {delegationDirectory} from '../bot/lib/directory.js';
export {OlegState} from './storage.mjs';
const sharedReadingLibrary=true;
const stickerServices=new WeakMap();
function stickerService(runtime){
 let service=stickerServices.get(runtime);
 if(!service){
  service=createStickerService({api,owner:OWNER,botName:BOT_USERNAME,async readAsset(key){
   const image=await runtime.ASSETS.fetch(new Request('https://assets.invalid/oleg-stickers/'+key+'.webp'));
   if(!image.ok)throw Error('Sticker asset unavailable');
   return image.blob();
  }});
  stickerServices.set(runtime,service);
 }
 return service;
}
const emojiServices=new WeakMap();
function emojiService(runtime){
 let service=emojiServices.get(runtime);
 if(!service){
  const pack=createStickerService({api,owner:OWNER,botName:BOT_USERNAME,definitions:phraseFaces,kind:'custom_emoji',prefix:'miniOlegFaces',title:'Эмодзи Олега',async readAsset(key){
   const image=await runtime.ASSETS.fetch(new Request('https://assets.invalid/oleg-emoji/'+key+'.webp'));
   if(!image.ok)throw Error('Emoji asset unavailable');
   return image.blob();
  }});
  service={install:pack.install,send:makePhraseSender({api,files:pack.files})};
  emojiServices.set(runtime,service);
 }
 return service;
}
const reading=makeReading({owner:OWNER,read,mutate,canAccess:hasAccess});
const diskEpub=makeDiskEpub({owner:OWNER,read,mutate,canAccess:hasAccess});
const calories=makeCalories({owner:OWNER,read,mutate,send:x=>api.sendMessage(x),async canReceive(id,first){
 if(!await hasAccess(id))return false;
 if(!first)return true;
 return (await delegationDirectory()).some(person=>person.id===id&&person.name.trim().toLowerCase()==='рома');
}});
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const error=(message,status)=>json({error:message},status);
const note=(ctx,user,event)=>{if(event&&Number.isSafeInteger(user)&&user!==OWNER )ctx.waitUntil(hasAccess(user).then(ok=>ok?metric(user,{type:'event',event}):null).catch(()=>{}));};
async function weekly(now){
 if(!reportTime(now))return;
 const week=period(now,1);
 // Read all guest totals before reserving delivery so a storage error can be retried.
 const rows=await Promise.all((await activeAccounts()).filter(id=>id!==OWNER).map(id=>metric(id,{type:'read',week})));
 if(!await reserveReport(OWNER,week))return;
 try{await api.sendMessage({chat_id:OWNER,text:summary(week,rows)});}
 catch(e){
  if(e?.parameters?.retry_after)await reserveReport(OWNER,week,true);
  else console.error('Weekly report delivery failed',e?.error_code??'transport');
 }
}
export default {
 async fetch(req,env,ctx){
  const path=new URL(req.url).pathname;
  if(path==='/mini-assistant'||path==='/mini-assistant/'){
   if(!['GET','HEAD'].includes(req.method))return error('Метод не поддерживается.',405);
   return new Response(null,{status:302,headers:{Location:appLink(),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  }
  if(path==='/health')return json({service:'oleg',release:'important-notes-v62',voiceConfigured:Boolean(env.AI),configured:Boolean(OWNER&&env.OLEG_BOT_TOKEN&&env.OLEG_WEBHOOK_SECRET)});
  if(path==='/api/reading-import'||path==='/api/reading-pdf-import'){
   const key=req.headers.get('X-Oleg-Epub-Key');
   if(req.method!=='PUT'||!OWNER||Date.now()>deadline||!key||!/^[a-f0-9]{64}$/.test(key)||!secureEqual(await shaHex(new TextEncoder().encode(key)),digest))return error('Доступ запрещён.',403);
   if(path==='/api/reading-pdf-import'){
    const q=new URL(req.url).searchParams;
    return pdfLibrary(OWNER,Object.fromEntries(['id','action','part'].filter(k=>q.has(k)).map(k=>[k,q.get(k)])),{method:'PUT',body:req.body,headers:Object.fromEntries(['Content-Type','x-pdf-title','x-pdf-size','x-pdf-part-sha256','x-pdf-count'].filter(k=>req.headers.has(k)).map(k=>[k,req.headers.get(k)]))});
   }
   return epubLibrary(OWNER,{init:{method:'PUT',body:req.body,headers:{'Content-Type':req.headers.get('Content-Type')??'','x-epub-size':req.headers.get('x-epub-size')??'','x-epub-title':req.headers.get('x-epub-title')??''}}});
  }
  if(path!=='/api/tasks'&&path!=='/api/notes'&&path!=='/api/calories'&&path!=='/api/reading'&&path!=='/api/reading-disk'&&path!=='/api/reading-library'&&path!=='/telegram/webhook')return env.ASSETS.fetch(req);
  if(req.method!=='POST')return error('Метод не поддерживается.',405);
  if(!OWNER||!env.OLEG_BOT_TOKEN||!env.OLEG_WEBHOOK_SECRET)return error('Приложение ещё не подключено.',503);
  if(path==='/telegram/webhook'&&!secureEqual(req.headers.get('X-Telegram-Bot-Api-Secret-Token'),env.OLEG_WEBHOOK_SECRET))return error('Доступ запрещён.',403);
  let body;
  try{
   if(Number(req.headers.get('Content-Length'))>65536)return error('Запрос слишком длинный.',413);
   const raw=await req.text();
   if(raw.length>65536)return error('Запрос слишком длинный.',413);
   body=JSON.parse(raw);
  }catch{return error('Неверный запрос.',400);}
  let actor;
  try{
   if(path==='/api/notes'){
    const user=(await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN))?.id;
    if(!await hasAccess(user))return error('Доступ по приглашению.',403);
    const result=await privateNotes(user,body?.input,user===OWNER);
    return json(await result.json(),result.status);
   }
   if(path==='/api/reading-library'){
    const actor=(await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN))?.id;
    if(!await hasAccess(actor))return error('Доступ по приглашению.',403);
    const account=sharedReadingLibrary?OWNER:actor;
    if(body?.input?.action==='list'){
     const [epub,pdf]=await Promise.all([epubLibrary(account),pdfLibrary(account)]);
     if(!epub.ok)return epub;
     if(!pdf.ok)return pdf;
     return json({books:[...(await epub.json()).books,...(await pdf.json()).books],shared:sharedReadingLibrary});
    }
    if(body?.input?.action==='pdfRange'&&isBookId(body.input.id)&&Number.isSafeInteger(body.input.start)&&Number.isSafeInteger(body.input.end)){
     const {id,start,end}=body.input;
     return pdfLibrary(account,{id,start,end});
    }

    if(body?.input?.action==='open'&&isBookId(body.input.id))return epubLibrary(account,{id:body.input.id});
    if(body?.input?.action==='recordOpened'&&isBookId(body.input.id)&&['pdf','epub'].includes(body.input.format)){
     const {id,format}=body.input;
     const catalog=await (format==='pdf'?pdfLibrary(account):epubLibrary(account));
     if(!catalog.ok)return catalog;
     const book=(await catalog.json()).books.find(b=>b.id===id);
     if(!book)return error('Книга не найдена в библиотеке.',404);
     return json(await reading(actor,{action:'recordOpened',book:{...book,format}}));
    }
    if(body?.input?.action==='sendFile')return json(await requestBookDocument({actor,account,input:body.input,
     list:(owner,format)=>format==='pdf'?pdfLibrary(owner):epubLibrary(owner),
     open:(owner,format,id)=>format==='pdf'?pdfLibrary(owner,{id,document:1}):epubLibrary(owner,{id}),send:sendBookDocument}));
    return error('Неизвестное действие.',400);
   }
   if(path==='/api/reading-disk'){
    const actor=(await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN))?.id;
    if(!await hasAccess(actor))return error('Доступ по приглашению.',403);
    const result=await diskEpub(actor,body?.input);
    return result instanceof Response?result:json(result);
   }
   if(path==='/api/reading'){
    const actor=(await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN))?.id;
    if(!await hasAccess(actor))return error('Доступ по приглашению.',403);
    if(body?.input?.action==='getReaderProgress'||body?.input?.action==='setReaderProgress')return json(await readerProgress(actor,body.input));
    if(body?.input?.action==='recordOpened')return error('Откройте книгу через библиотеку.',400);
    return json(await reading(actor,body?.input));
   }
   if(path==='/api/calories'){
    const actor=(await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN))?.id;
    if(actor!==OWNER)return error('Раздел доступен только владельцу.',403);
    return json(await calories.endpoint(actor,body?.input));
   }
   if(path==='/api/tasks'){
    const user=await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN);
    if(!(await hasAccess(user?.id)))return error('Доступ по приглашению. Если окно давно открыто, откройте его заново.',403);
    actor=user.id;
    const input=body?.input, action=input?.action;
    if(['metricsStatus','metricsNotice','metricsFeedback'].includes(action)){
     if(actor===OWNER)return error('Доступно участникам.',403);
     const data=await metric(actor,action==='metricsStatus'?{type:'status'}:action==='metricsNotice'?{type:'notice'}:{type:'feedback',rating:input.rating,topic:input.topic});
     return data===null?error('Проверьте выбранные ответы.',400):json(data);
    }
    const result=await tasksForVerifiedAccount(input,actor);
    note(ctx,actor,actionMetric(action));
    return json({...result,groupMember:actor!==OWNER,readingScope:actor===OWNER?'':String(actor)});
   }
   const incoming=body?.message??body?.callback_query;
   const chat=incoming?.chat??incoming?.message?.chat;
   if(chat?.type==='private'&&chat.id===incoming?.from?.id)actor=incoming.from.id;
   if(await direct(body?.message)&&actor===OWNER&&/^\/voice_launch(?:@OlegPitlaneTasksBot)?$/i.test(body.message.text??'')){
    ctx.waitUntil(launchVoice(actor,env.AI).catch(()=>console.error('Voice announcement unavailable')));
    return json({ok:true});
   }
   const text=body?.message?.text;
   if(chat?.type==='private'&&body?.message?.from?.id===OWNER&&chat.id===OWNER&&typeof text==='string'&&/^\/calorie_recipient(?:@OlegPitlaneTasksBot)?(?:\s|$)/i.test(text)){
    let response='Рома подключён к отчёту калорий. Автоотправка в 22:00.';
    try{
     const match=/^\/calorie_recipient(?:@OlegPitlaneTasksBot)?\s+([1-9]\d{0,15})\s*$/i.exec(text);
     await calories.setRecipient(OWNER,Number(match?.[1]));
    }catch(e){if(!(e instanceof CaloriesError))throw e;response=e.message;}
    await api.sendMessage({chat_id:OWNER,text:response});
    return json({ok:true});
   }
   if(actor===OWNER&&typeof text==='string'&&/^\/oleg_stickers(?:@OlegPitlaneTasksBot)?$/iu.test(text)){
    ctx.waitUntil((async()=>{
     try{
      const link=await stickerService(env).install(actor);
      const posted=await api.sendMessage({chat_id:OWNER,text:'Стикерпак Олега: '+link});
      await stickerService(env).reply({user:OWNER,key:'done',messageId:posted?.message_id});
     }catch(e){
      console.error('Sticker pack not available',e?.error_code??'setup');
      await api.sendMessage({chat_id:OWNER,text:'Стикерпак пока не подключён.'}).catch(()=>{});
     }
    })());
    return json({ok:true});
   }
   if(actor===OWNER&&typeof text==='string'&&/^\/oleg_emojis(?:@OlegPitlaneTasksBot)?$/iu.test(text)){
    ctx.waitUntil((async()=>{
     const emoji=emojiService(env);let link;
     try{link=await emoji.install(actor);}catch(e){console.error('Emoji pack unavailable',e?.error_code??'setup');}
     const receipt=await message({...body.message,text:'/test_reminder'},{sendReminderMessage:emoji.send,sendSticker:stickerService(env).reply});
     if(!receipt)return;
     const inline=receipt.entities?.some(x=>x.type==='custom_emoji');
     await api.sendMessage({chat_id:OWNER,disable_notification:true,text:link?
      'Эмодзи Олега: '+link+(inline?'':'\nВ тесте пока отображается обычный эмодзи: Telegram не подтвердил фирменный эмодзи в строке.'):
      'Набор эмодзи пока не подключился. Тест отправлен с обычным эмодзи.'});
    })().catch(()=>console.error('Emoji test not delivered')));
    return json({ok:true});
   }
   const replay=body?.message?.reply_to_message;
   if(await direct(body?.message)&&actor===OWNER&&replay?.from?.id===OWNER&&/^\/voice_test(?:@OlegPitlaneTasksBot)?$/i.test(body.message.text??'')&&voiceFile(replay)){
    ctx.waitUntil(handleVoice({...replay,chat:body.message.chat,message_id:body.message.message_id},env).catch(()=>console.error('Voice test unavailable')));
    return json({ok:true});
   }
   if(await direct(body?.message)&&voiceFile(body.message)){
    ctx.waitUntil(handleVoice(body.message,env).then(r=>note(ctx,actor,r==='failed'?'failed':'bot')).catch(()=>note(ctx,actor,'failed')));
    return json({ok:true});
   }
   if(body?.message)await message(body.message,{sendReminderMessage:emojiService(env).send,sendSticker:stickerService(env).reply});
   if(body?.callback_query)await callback(body.callback_query,{sendSticker:stickerService(env).reply});
   note(ctx,actor,'bot');
   return json({ok:true});
  }catch(e){
   if(path==='/api/reading-library'&&e instanceof BookDocumentError)return error(e.message,e.status);
   if(path==='/api/reading-disk'&&e instanceof DiskError)return error(e.message,400);
   if((path==='/api/calories'&&e instanceof CaloriesError)||(path==='/api/reading'&&(e instanceof ReadingError||e instanceof ReaderProgressError)))return error(e.message,400);
   if(path==='/api/tasks'&&e instanceof EndpointError){note(ctx,actor,'invalid');return error(e.message,400);}
   note(ctx,actor,'failed');
   return error('Не удалось обработать запрос. Повторите позже.',503);
  }
 },
 scheduled(_event,env,ctx){
  if(OWNER&&env.OLEG_BOT_TOKEN&&env.OLEG_WEBHOOK_SECRET){ctx.waitUntil(tick({},{sendSticker:stickerService(env).reply,sendReminderMessage:emojiService(env).send}));const now=Date.now();if(calorieClock(now).report)ctx.waitUntil(calories.scheduled(now).catch(()=>console.error('Calorie report unavailable')));if(reportTime(now))ctx.waitUntil(weekly(now).catch(()=>console.error('Weekly report unavailable')));}
 }
};
