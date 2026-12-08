import {env} from 'cloudflare:workers';
export class EndpointError extends Error{}
const methods=new Set(['sendMessage','answerCallbackQuery','editMessageReplyMarkup']);
async function telegram(method,input){
 if(!methods.has(method))throw new Error('Unsupported request.');
 const token=env.OLEG_BOT_TOKEN;
 if(typeof token!=='string'||!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token))throw new Error('Bot not configured.');
 let res;
 try{
  res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
  });
 }catch{throw new Error('Telegram transport error.');}
 const body=await res.json();
 if(!res.ok||!body.ok)throw Object.assign(new Error('Telegram API error.'),{error_code:body.error_code,parameters:body.parameters});
 return body.result;
}
export const api=Object.fromEntries([...methods].map(m=>[m,input=>telegram(m,input)]));
