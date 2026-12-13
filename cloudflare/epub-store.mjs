const CHUNK=4*1024*1024, MAX=25*1024*1024, LIMIT=1024*1024*1024;
const encoded='application/epub+zip';
const fail=(status,error)=>Response.json({error},{status,headers:{'Cache-Control':'no-store'}});
export const isBookId=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export async function shaHex(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}
function decode(s){try{return decodeURIComponent(s??'').normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,180);}catch{return '';}}
export async function handleEpubStore(req,storage){
 const url=new URL(req.url);
 if(req.method==='GET'){
  const id=url.searchParams.get('id');
  const catalogue=await storage.get('catalogue')??{items:{},bytes:0};
  if(id===null)return Response.json({books:Object.values(catalogue.items)}, {headers:{'Cache-Control':'private, no-store'}});
  if(!isBookId(id)||!Object.hasOwn(catalogue.items,id))return fail(404,'Книга не найдена.');
  const book=catalogue.items[id];let i=0;
  const stream=new ReadableStream({
   async pull(controller){if(i>=book.parts){controller.close();return;}
    const bytes=await storage.get('book:'+id+':'+(i++));
    if(!bytes){controller.error(Error('Копия EPUB недоступна'));return;}
    controller.enqueue(new Uint8Array(bytes));
   }
  });
  return new Response(stream,{headers:{'Content-Type':encoded,'Content-Length':String(book.size),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(req.method!=='PUT')return fail(405,'Метод не поддерживается.');
 const size=Number(req.headers.get('x-epub-size')), title=decode(req.headers.get('x-epub-title'));
 if(req.headers.get('Content-Type')!==encoded||!Number.isSafeInteger(size)||size<=22||size>MAX||!/[\p{L}\p{N}]/u.test(title))return fail(400,'Недопустимый EPUB.');
 const data=new Uint8Array(size);
 let at=0;
 const reader=req.body?.getReader();
 if(!reader)return fail(400,'Файл не получен.');
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   if(at+value.byteLength>size){await reader.cancel();return fail(413,'Неверный размер файла.');}
   data.set(value,at);at+=value.byteLength;}
 }catch{return fail(400,'Файл не получен.');}
 if(at!==size||data[0]!==80||data[1]!==75||data[2]!==3||data[3]!==4)return fail(400,'Неверный EPUB.');
 const id=await shaHex(data);
 const result=await storage.transaction(async txn=>{
  const catalogue=(await txn.get('catalogue'))??{items:{},bytes:0};
  if(Object.hasOwn(catalogue.items,id))return {book:catalogue.items[id],added:false};
  if(catalogue.bytes+size>LIMIT||Object.keys(catalogue.items).length>=1000)return null;
  const parts=Math.ceil(size/CHUNK),book={id,title,size,parts};
  for(let i=0;i<parts;i++)await txn.put('book:'+id+':'+i,data.slice(i*CHUNK,(i+1)*CHUNK).buffer);
  catalogue.items[id]=book;catalogue.bytes+=size;await txn.put('catalogue',catalogue);
  return {book,added:true};
 });
 return result?Response.json(result,{headers:{'Cache-Control':'no-store'}}):fail(409,'Достигнут лимит личной библиотеки.');
}
