import test from 'node:test';
import assert from 'node:assert/strict';
import {makeDiskEpub} from '../cloudflare/disk-epub.mjs';
function fixture({redirect='https://mds.storage.yandex.net/book',downloadSize=4}={}){
 const seen=[];
 const state={};
 const root='/Мои книги',file=root+'/Тест.epub';
 const fetcher=async (u,opts)=>{
  seen.push([u.href,opts.redirect]);
  if(u.hostname==='cloud-api.yandex.net'){
   assert.equal(u.searchParams.get('public_key'),'https://disk.yandex.ru/d/TestOnly987');
   if(u.pathname.endsWith('/download'))return Response.json({href:'https://downloader.disk.yandex.ru/temporary'});
   if(u.searchParams.get('path')===file)return Response.json({type:'file',size:4,name:'Тест.epub'});
   if(u.searchParams.get('fields')==='type')return Response.json({type:'dir'});
   return Response.json({type:'dir',_embedded:{total:105,items:[
    {type:'file',path:file,name:'Тест.epub',size:4},
    {type:'file',path:root+'/Аудио.mp3',name:'Аудио.mp3',size:4},
    {type:'file',path:root+'/Слишком большой.epub',name:'Слишком большой.epub',size:28*1024*1024},
    {type:'file',path:'/Другая папка/Чужое.epub',name:'Чужое.epub',size:4},
    {type:'dir',path:root+'/Дальше',name:'Дальше'}
   ]}});
  }
  if(u.hostname==='downloader.disk.yandex.ru')return Response.redirect(redirect,302);
  if(u.hostname==='mds.storage.yandex.net')return new Response('PKok',{headers:{'Content-Length':String(downloadSize)}});
  throw Error('Unexpected fetch');
 };
 return {seen,file,api:makeDiskEpub({owner:11,read:async()=>state,mutate:async(_id,fn)=>fn(state),fetcher}),
  opts:{action:'diskConnect',url:'https://disk.yandex.ru/d/TestOnly987?foo=discarded',path:root}};
}
test('owner can connect a folder and read EPUB via the validated Yandex download origin; no audio',async()=>{
 const {seen,file,api,opts}=fixture();
 await assert.rejects(api(22,opts),/только владельцу/);assert.equal(seen.length,0);
 await assert.rejects(api(11,{action:'diskList'}),/подключите/);
 await assert.rejects(api(11,{...opts,url:'https://example.com/d/TestOnly987'}),/проверить ссылку/);
 assert.equal(seen.length,0);
 assert.deepEqual(await api(11,opts),{connected:true});
 const list=await api(11,{action:'diskList'});
 assert.deepEqual(list.entries.map(e=>e.kind),['epub','folder']);
 assert.equal(list.path,opts.path);assert.equal(list.parent,null);assert.equal(list.more,true);
 assert.equal((await api(11,{action:'diskList',path:opts.path+'/Дальше'})).parent,opts.path);
 for(const path of ['/Соседняя папка','/Мои книги/../Чужое','/Мои книги/Аудио.mp3'])await assert.rejects(api(11,{action:'diskOpen',path}));
 const download=await api(11,{action:'diskOpen',path:file});
 assert.equal(download.headers.get('Cache-Control'),'private, no-store');
 assert.equal(await download.text(),'PKok');
 assert.equal(seen.at(-1)[1],'manual');
});
test('refuses redirects away from the trusted provider and rejects oversized transfers',async()=>{
 for(const fixtureArgs of [{redirect:'https://example.com/unknown'},{downloadSize:26*1024*1024}]){
  const {seen,file,api,opts}=fixture(fixtureArgs);await api(11,opts);
  await assert.rejects(api(11,{action:'diskOpen',path:file}),/размер|проверить/i);
  assert.equal(seen.some(([u])=>u.includes('example.com')),false);
 }
});
