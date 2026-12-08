import {env} from 'cloudflare:workers';
export class EndpointError extends Error{}
const methods=new Set(['sendMessage','answerCallbackQuery','editMessageReplyMarkup','getFile']);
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

export async function downloadVoice(id,limit){
 if(typeof id!=='string'||!id||id.length>512)throw new Error('invalid voice id');
 const meta=await api.getFile({file_id:id});
 const path=meta?.file_path;
 if(typeof path!=='string'||!path||!/^[A-Za-z0-9_.\/-]+$/.test(path)||path.split('/').some(s=>!s||s==='.'||s==='..')||meta.file_size>limit)throw new Error('invalid audio path');
 const res=await fetch('https://api.telegram.org/file/bot'+env.OLEG_BOT_TOKEN+'/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok||!res.body||Number(res.headers.get('Content-Length'))>limit)throw Object.assign(new Error('download failed'),{status:res.status});
 const reader=res.body.getReader(), chunks=[];let bytes=0;
 try{
  for(;;){
   const {value,done}=await reader.read();if(done)break;
   bytes+=value.length;
   if(bytes>limit)throw new Error('audio too large');
   chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{});}
 const buffer=new Uint8Array(bytes);let offset=0;
 for(const c of chunks){buffer.set(c,offset);offset+=c.length;}
 return buffer;
}
