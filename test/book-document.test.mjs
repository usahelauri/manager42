import test from 'node:test';
import assert from 'node:assert/strict';
import {documentParts,framedDocument,maxBookDocument,requestBookDocument} from '../cloudflare/book-document.mjs';
const id='a'.repeat(64), data=Uint8Array.of(0,1,255,13,10);
test('byte-for-byte multipart preserves the original document and sanitizes Russian filenames',async()=>{
 const parts=documentParts(102,'“Книга”\r\n" / \\','epub');
 const raw=Buffer.from(await new Response(framedDocument(parts,new Response(data).body,data.length)).arrayBuffer());
 assert.equal(raw.length,parts.intro.length+data.length+parts.outro.length);
 const form=await new Response(raw,{headers:{'Content-Type':'multipart/form-data; boundary='+parts.boundary}}).formData();
 assert.equal(form.get('chat_id'),'102');
 assert.deepEqual(new Uint8Array(await form.get('document').arrayBuffer()),data);
 assert.equal(form.get('document').name,'“Книга”.epub');
 await assert.rejects(new Response(framedDocument(parts,new Response(data).body,data.length+1)).arrayBuffer(),/incomplete/i);
});
test('a shared book is only sent to the verified requester; missing and oversized files never reach Telegram',async()=>{
 let called=0;
 const deps={actor:102,account:101,input:{id,format:'pdf',chat_id:666},
  list:async(account,format)=>{assert.equal(account,101);assert.equal(format,'pdf');return Response.json({books:[{id,title:'Книга',size:data.length}]});},
  open:async(account,format,lookup)=>{assert.equal(account,101);assert.equal(lookup,id);return new Response(data,{headers:{'Content-Type':'application/pdf','Content-Length':String(data.length)}});},
  send:async(to,title,format,size,body)=>{called++;assert.equal(to,102);assert.equal(title,'Книга');assert.deepEqual(new Uint8Array(await new Response(body).arrayBuffer()),data);}
 };
 assert.deepEqual(await requestBookDocument(deps),{sent:true});
 await assert.rejects(requestBookDocument({...deps,input:{id:'b'.repeat(64),format:'pdf'}}),e=>e.status===404);
 await assert.rejects(requestBookDocument({...deps,list:async()=>Response.json({books:[{id,title:'Книга',size:maxBookDocument+1}]})}),e=>e.status===413);
 assert.equal(called,1);
});
