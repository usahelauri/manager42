import {OWNER,allowed} from './config.mjs';
import {EndpointError} from './api.mjs';
import {secureEqual,verifiedUser} from './auth.mjs';
import taskEndpoint from '../bot/endpoints/tasks.js';
import message from '../bot/handlers/message.js';
import callback from '../bot/handlers/callback_query.js';
import tick from '../bot/tasks/tick.js';
export {OlegState} from './storage.mjs';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const error=(message,status)=>json({error:message},status);
export default {
 async fetch(req,env){
  const path=new URL(req.url).pathname;
  if(path==='/health')return json({service:'oleg',release:'theme-backgrounds-v6',configured:Boolean(OWNER&&env.OLEG_BOT_TOKEN&&env.OLEG_WEBHOOK_SECRET)});
  if(path!=='/api/tasks'&&path!=='/telegram/webhook')return env.ASSETS.fetch(req);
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
  try{
   if(path==='/api/tasks'){
    const user=await verifiedUser(body?.initData,env.OLEG_BOT_TOKEN);
    if(!allowed(user?.id))return error('Доступ по приглашению. Если окно давно открыто, откройте его заново.',403);
    return json(await taskEndpoint(body?.input,{initData:{user}}));
   }
   if(body?.message)await message(body.message);
   if(body?.callback_query)await callback(body.callback_query);
   return json({ok:true});
  }catch(e){
   if(path==='/api/tasks'&&e instanceof EndpointError)return error(e.message,400);
   return error('Не удалось обработать запрос. Повторите позже.',503);
  }
 },
 scheduled(_event,env,ctx){
  if(OWNER&&env.OLEG_BOT_TOKEN&&env.OLEG_WEBHOOK_SECRET)ctx.waitUntil(tick({}));
 }
};
