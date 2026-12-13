import {isBookId} from './epub-store.mjs';
export const maxBookDocument=50_000_000;
const types={epub:'application/epub+zip',pdf:'application/pdf'};
const text=new TextEncoder();
export function documentParts(chatId,title,format){
 if(!Number.isSafeInteger(chatId)||chatId<=0||typeof title!=='string'||!Object.hasOwn(types,format))throw Error('Invalid book.');
 const base=Array.from(title.normalize('NFC').replace(/[\p{Cc}\p{Cf}<>:"/\\|?*]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,88).join('').replace(/^\.+|\.+$/g,'').trim()||'Книга';
 const name=base+'.'+format, boundary='oleg-'+crypto.randomUUID();
 const intro=text.encode('--'+boundary+'\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n'+chatId+'\r\n--'+boundary+'\r\nContent-Disposition: form-data; name="document"; filename="'+name+'"\r\nContent-Type: '+types[format]+'\r\n\r\n');
 const outro=text.encode('\r\n--'+boundary+'--\r\n');
 return {intro,outro,boundary,name};
}
export function framedDocument(parts,source,size){
 const reader=source.getReader();let at=0,first=true;let eof=false;
 return new ReadableStream({async pull(controller){
  if(first){first=false;controller.enqueue(parts.intro);return;}
  if(eof)return;
  try{
   const next=await reader.read();
   if(next.done){
    eof=true;
    if(at!==size)throw Error('Incomplete document.');
    controller.enqueue(parts.outro);controller.close();
   }else{
    at+=next.value.byteLength;
    if(at>size)throw Error('Document too long.');
    controller.enqueue(next.value);
   }
  }catch(e){await reader.cancel().catch(()=>{});controller.error(e);}
 },cancel(reason){return reader.cancel(reason);}});
}
export class BookDocumentError extends Error {
 constructor(message,status=400){super(message);this.status=status;}
}
export async function requestBookDocument({actor,input,account,list,open,send}){
 if(!Number.isSafeInteger(actor)||!Number.isSafeInteger(account)||!isBookId(input?.id)||!Object.hasOwn(types,input?.format))throw new BookDocumentError('Книга не найдена.',404);
 const {id,format}=input;
 const catalogue=await list(account,format);
 if(!catalogue.ok)throw new BookDocumentError('Библиотека недоступна.',503);
 const {books}=await catalogue.json();
 const entry=books.find(b=>b.id===id);
 if(!entry||typeof entry.title!=='string'||!Number.isSafeInteger(entry.size)||entry.size<=0)throw new BookDocumentError('Книга не найдена.',404);
 if(entry.size>maxBookDocument)throw new BookDocumentError('Этот файл больше 50 МБ. Бот не может отправить его документом, но книгу можно открыть в приложении.',413);
 const res=await open(account,format,id);
 if(!res.ok||!res.body||Number(res.headers.get('Content-Length'))!==entry.size||res.headers.get('Content-Type')!==types[format]){
  await res.body?.cancel().catch(()=>{});
  throw new BookDocumentError('Не удалось получить файл книги.',503);
 }
 try{
  await send(actor,entry.title,format,entry.size,res.body);
 }catch(e){
  if(e?.error_code===403)throw new BookDocumentError('Откройте личный чат с Олегом и нажмите «Старт», затем попробуйте снова.',403);
  if(e?.error_code===429)throw new BookDocumentError('Telegram попросил подождать. Попробуйте чуть позже.',429);
  throw new BookDocumentError('Не удалось подтвердить доставку. Проверьте личный чат Олега.',503);
 }
 return {sent:true};
}
