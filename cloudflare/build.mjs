import { mkdir, readFile, writeFile, cp, rm, readdir } from 'node:fs/promises';
const out='.cf-build';
await rm(out,{recursive:true,force:true});
await mkdir(out,{recursive:true});
await cp('dist',out+'/assets',{recursive:true});
const pdf='node_modules/pdfjs-dist/',vendor=out+'/assets/pdfjs/';
await mkdir(vendor,{recursive:true});
for(const f of ['pdf.min.mjs','pdf.worker.min.mjs'])await cp(pdf+'legacy/build/'+f,vendor+f);
for(const f of ['cmaps','standard_fonts','wasm','iccs','LICENSE'])await cp(pdf+f,vendor+f,{recursive:true});
await cp('tgcloud',out+'/bot',{recursive:true});
await cp('cloudflare',out+'/runtime',{recursive:true,filter:s=>!s.endsWith('build.mjs')});
const readingPath=out+'/runtime/reading.mjs';
await writeFile(readingPath,(await readFile(readingPath,'utf8')).replace('../dist/reading-topics.js','../assets/reading-topics.js'));
for(const name of ['handlers','endpoints','tasks']){
 for(const file of await readdir(out+'/bot/'+name)){
  const p=out+'/bot/'+name+'/'+file;
  await writeFile(p,(await readFile(p,'utf8')).replaceAll("from 'sdk'","from '../../runtime/api.mjs'"));
 }
}
await rm(out+'/bot/schema.js');
for(const [file,code] of Object.entries({
 'config.js':"export { OWNER, accounts, allowed, delegates, BOT_USERNAME, APP_NAME, appLink } from '../../runtime/config.mjs';\n",
 'storage.js':"export { read, mutate } from '../../runtime/storage.mjs';\n",
}))await writeFile(out+'/bot/lib/'+file,code);
const app=out+'/assets/app.js';
const source=await readFile(app,'utf8');
const x=source.indexOf(" if(!tg?.initData||typeof tg.Serverless");
const y=source.indexOf("\n}",x);
if(x<0||y<0)throw new Error('Mini App API adapter: entry point changed');
await writeFile(app,source.slice(0,x)+` if(!tg?.initData)return Promise.reject(Error('Откройте мини-приложение из бота в Telegram.'));
 return fetch('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData:tg.initData,input})}).then(async res=>{
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Запрос не прошёл.');
  return data;
 });`+source.slice(y));
