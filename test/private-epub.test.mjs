import test from 'node:test';
import assert from 'node:assert/strict';
import {handleEpubStore} from '../cloudflare/epub-store.mjs';
test('EPUB catalogue stores, deduplicates and streams a private file',async()=>{
 const mem=new Map();
 const store={get:k=>mem.get(k),put:(k,v)=>mem.set(k,v),transaction:fn=>fn(store)};
 const raw=new Uint8Array(4*1024*1024+40);raw.set([80,75,3,4]);raw[raw.length-1]=37;
 const req=()=>new Request('https://storage.invalid/epub-library',{method:'PUT',body:raw,headers:{'Content-Type':'application/epub+zip','x-epub-size':String(raw.length),'x-epub-title':encodeURIComponent('Тестовая книга')}});
 const initial=await (await handleEpubStore(req(),store)).json();
 assert.equal(initial.added,true);assert.equal(initial.book.parts,2);
 assert.equal((await (await handleEpubStore(req(),store)).json()).added,false);
 const list=await (await handleEpubStore(new Request('https://storage.invalid/epub-library'),store)).json();
 assert.deepEqual(list.books,[initial.book]);
 const opened=await handleEpubStore(new Request('https://storage.invalid/epub-library?id='+initial.book.id),store);
 assert.equal(opened.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(new Uint8Array(await opened.arrayBuffer()),raw);
 const audio=new Request('https://storage.invalid/epub-library',{method:'PUT',body:raw,headers:{'Content-Type':'audio/mpeg','x-epub-size':String(raw.length),'x-epub-title':'audio'}});
 assert.equal((await handleEpubStore(audio,store)).status,400);
});
