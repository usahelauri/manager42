import {isBookId,shaHex} from './epub-store.mjs';
import {maxBookDocument} from './book-document.mjs';
export const PDF_CHUNK=1024*1024;
const MAX=288*PDF_CHUNK,LIMIT=2880*PDF_CHUNK;
const key=(id,i)=>'pdf:'+id+':'+i;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>Response.json(data,{status,headers});
const fail=(status,error)=>json({error},status);
const blank=()=>({items:{},bytes:0});
const catalogKey='pdf-catalogue';
const pendingKey='pdf-pending';
function titleFrom(req){
 try{return decodeURIComponent(req.headers.get('x-pdf-title')??'').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,180);}catch{return '';}
}
async function bounded(req,size){
 const reader=req.body?.getReader();
 if(!reader)return null;
 const data=new Uint8Array(size);
 let at=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;
  if(at+value.byteLength>size){await reader.cancel();return null;}
  data.set(value,at);at+=value.byteLength;}
 }catch{return null;}
 return at===size?data:null;
}
export async function handlePdfStore(req,s){
 const u=new URL(req.url),id=u.searchParams.get('id');
 if(req.method==='GET'){
  const c=await s.get(catalogKey)??blank();
  if(id===null)return json({books:Object.values(c.items)});
  if(!isBookId(id)||!Object.hasOwn(c.items,id))return fail(404,'Книга не найдена.');
  const book=c.items[id];
  if(u.searchParams.get('document')==='1'){
   if(book.size>maxBookDocument)return fail(413,'Файл превышает лимит Telegram.');
   let index=0;
   const stream=new ReadableStream({async pull(controller){
    if(index>=book.parts){controller.close();return;}
    const bytes=await s.get(key(id,index++));
    if(!bytes){controller.error(Error('Часть PDF недоступна.'));return;}
    controller.enqueue(new Uint8Array(bytes));
   }});
   return new Response(stream,{headers:{...headers,'Content-Type':'application/pdf','Content-Length':String(book.size)}});
  }
  const start=Number(u.searchParams.get('start')),end=Number(u.searchParams.get('end'));
  if(!u.searchParams.has('start')||!u.searchParams.has('end')||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>book.size||end-start>4*PDF_CHUNK)return fail(416,'Неверный диапазон.');
  const data=new Uint8Array(end-start);
  for(let i=Math.floor(start/PDF_CHUNK);i<=Math.floor((end-1)/PDF_CHUNK);i++){
   const part=await s.get(key(id,i));
   if(!part)return fail(503,'Часть книги недоступна.');
   const offset=i*PDF_CHUNK,lo=Math.max(start,offset),hi=Math.min(end,offset+part.byteLength);
   if(hi>lo)data.set(new Uint8Array(part,lo-offset,hi-lo),lo-start);
  }
  return new Response(data,{status:206,headers:{...headers,'Content-Type':'application/pdf','Content-Range':`bytes ${start}-${end-1}/${book.size}`,'Content-Length':String(data.byteLength)}});
 }
 if(req.method!=='PUT'||!isBookId(id))return fail(400,'Недопустимый импорт.');
 const action=u.searchParams.get('action');
 if(action==='begin'){
  const size=Number(req.headers.get('x-pdf-size')),title=titleFrom(req);
  if(!Number.isSafeInteger(size)||size<64||size>MAX||!/[\p{L}\p{N}]/u.test(title))return fail(400,'Недопустимый PDF.');
  return s.transaction(async t=>{
   const c=await t.get(catalogKey)??blank();
   if(Object.hasOwn(c.items,id))return json({book:c.items[id],added:false});
   const pending=await t.get(pendingKey);
   if(pending)return pending.id===id&&pending.size===size?json({next:pending.next}):fail(409,'Сначала завершите предыдущий импорт.');
   if(c.bytes+size>LIMIT||Object.keys(c.items).length>=256)return fail(409,'Достигнут лимит PDF-библиотеки.');
   await t.put(pendingKey,{id,title,size,format:'pdf',parts:Math.ceil(size/PDF_CHUNK),next:0});
   return json({next:0});
  });
 }
 if(action==='finish')return s.transaction(async t=>{
  const c=await t.get(catalogKey)??blank();
  if(Object.hasOwn(c.items,id))return json({book:c.items[id],added:false});
  const p=await t.get(pendingKey);
  if(p?.id!==id||p.next!==p.parts)return fail(409,'Загружены не все части.');
  const {next,...book}=p;
  c.items[id]=book;c.bytes+=book.size;
  await t.put(catalogKey,c);await t.delete(pendingKey);
  return json({book,added:true});
 });
 if(action==='abort')return s.transaction(async t=>{
  const p=await t.get(pendingKey);
  if(p?.id!==id)return fail(404,'Импорт не найден.');
  for(let i=0;i<p.next;i++)await t.delete(key(id,i));
  await t.delete(pendingKey);return json({aborted:true});
 });
 if(action!=='part')return fail(400,'Неизвестное действие.');
 const index=Number(u.searchParams.get('part')),count=Number(req.headers.get('x-pdf-count')??1),hash=req.headers.get('x-pdf-part-sha256'),p=await s.get(pendingKey);
 if(!u.searchParams.has('part')||!Number.isSafeInteger(index)||index<0||!Number.isSafeInteger(count)||count<1||count>8||!isBookId(hash)||req.headers.get('Content-Type')!=='application/octet-stream')return fail(400,'Недопустимая часть.');
 if(p?.id!==id||index>p.next||index+count>p.parts)return fail(409,'Нарушена последовательность частей.');
 const size=Math.min(count*PDF_CHUNK,p.size-index*PDF_CHUNK);
 const data=await bounded(req,size);
 if(!data||await shaHex(data)!==hash)return fail(400,'Часть повреждена.');
 if(index===0&&!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))return fail(400,'Неверный PDF.');
 return s.transaction(async t=>{
  const current=await t.get(pendingKey);
  if(current?.id!==id||current.size!==p.size||index>current.next)return fail(409,'Импорт изменился.');
  if(index<current.next){
   if(index+count>current.next)return fail(409,'Часть пакета уже загружена.');
   for(let j=0;j<count;j++){
    const old=await t.get(key(id,index+j));
    const incoming=data.subarray(j*PDF_CHUNK,(j+1)*PDF_CHUNK);
    if(!old||old.byteLength!==incoming.byteLength||await shaHex(old)!==await shaHex(incoming))return fail(409,'Часть уже загружена с другими данными.');
   }
   return json({next:current.next});
  }
  for(let j=0;j<count;j++)await t.put(key(id,index+j),data.slice(j*PDF_CHUNK,(j+1)*PDF_CHUNK).buffer);
  current.next+=count;
  await t.put(pendingKey,current);return json({next:current.next});
 });
}
