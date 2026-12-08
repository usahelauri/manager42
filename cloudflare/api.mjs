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

function downloadError(detail,source){
 return Object.assign(new Error('Telegram voice download failed'),{detail,status:source?.status,error_code:source?.error_code});
}
export async function downloadVoice(id,limit){
 if(typeof id!=='string'||!id||id.length>512)throw downloadError('идентификатор записи');
 let meta;
 try{meta=await api.getFile({file_id:id});}catch(e){throw downloadError('получение файла',e);}
 const path=meta?.file_path;
 if(typeof path!=='string'||!path||path.length>450||meta.file_size>limit)throw downloadError('адрес файла');
 const parts=path.replace(/^\//,'').split('/');
 if(parts.some(s=>!s||s==='.'||s==='..'||/[\\\u0000-\u001f]/.test(s)))throw downloadError('путь файла');
 const root='https://api.telegram.org';
 let url=new URL('/file/bot'+env.OLEG_BOT_TOKEN+'/'+parts.map(encodeURIComponent).join('/'),root);
 let res;
 for(let redirects=0;redirects<=2;redirects++){
  try{res=await fetch(url.toString(),{method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000)});}
  catch(e){throw downloadError(e?.name==='TimeoutError'?'Telegram не ответил вовремя':'соединение для скачивания');}
  if(res.status<300||res.status>=400)break;
  const loc=res.headers.get('Location');
  if(!loc)throw downloadError('переадресация без адреса',res);
  const next=new URL(loc,url);
  if(next.origin!==root||next.username||next.password||!next.pathname.startsWith('/file/'))throw downloadError('внешняя переадресация',res);
  url=next;
 }
 if(!res.ok||Number(res.headers.get('Content-Length'))>limit)throw downloadError('ответ при скачивании',res);
 let bytes;
 try{bytes=await res.arrayBuffer();}catch{throw downloadError('чтение файла');}
 if(!bytes.byteLength||bytes.byteLength>limit)throw downloadError('размер файла');
 return new Uint8Array(bytes);
}
