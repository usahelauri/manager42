import { createHash } from 'node:crypto';
import { primeMiniApp } from './miniapp-start.mjs';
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
await cp('cloudflare',out+'/runtime',{recursive:true,filter:s=>!s.endsWith('build.mjs')&&!s.endsWith('miniapp-start.mjs')});
const emojiPath=out+'/runtime/phrase-emoji.mjs';
await writeFile(emojiPath,(await readFile(emojiPath,'utf8')).replace('../tgcloud/lib/messages.js','../bot/lib/messages.js'));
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
// Use a single render-blocking CSS request. Reader styles are fetched on demand.
const page=out+'/assets/index.html';
let html=await readFile(page,'utf8');
const cssLinks=[...html.matchAll(/<link rel="stylesheet" href="\.\/([a-z-]+\.css)(?:\?[^"]*)?">/gu)];
const initial=cssLinks.filter(([,name])=>!['reading.css','epub-reader.css'].includes(name));
if(initial.length!==6)throw Error('Unexpected base stylesheets');
const css=(await Promise.all(initial.map(([,name])=>readFile(out+'/assets/'+name,'utf8')))).join('\n');
const cssName='startup-'+createHash('sha256').update(css).digest('hex').slice(0,16)+'.css';
await writeFile(out+'/assets/'+cssName,css);
await writeFile(out+'/assets/_headers','/'+cssName+'\n  Cache-Control: public, max-age=31536000, immutable\n');
for(const [link] of cssLinks)html=html.replace(link,'');
const sdk='<script defer src="https://telegram.org/js/telegram-web-app.js"></script>';
if(!html.includes(sdk))throw Error('Telegram SDK not found');
html=html.replace(sdk,`<link rel="preconnect" href="https://telegram.org">
<link rel="stylesheet" href="./${cssName}">
<link rel="modulepreload" href="./core.js?v=33">
<link rel="modulepreload" href="./goals.js?v=33">
<script>(function(){
 const request=(initData,input)=>fetch('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
 const take=(${primeMiniApp.toString()})(window,initData=>request(initData,{action:'list'}));
 window.olegTaskRequest=(initData,input)=>input.action==='list'?(take(initData)||Promise.resolve(null)).then(r=>r||request(initData,input)):request(initData,input);
})();</script>
<script defer src="https://telegram.org/js/telegram-web-app.js" onload="window.Telegram?.WebApp?.ready?.()"></script>`);
await writeFile(page,html);
const app=out+'/assets/app.js';
const source=await readFile(app,'utf8');
const x=source.indexOf(" if(!tg?.initData||typeof tg.Serverless");
const y=source.indexOf("\n}",x);
if(x<0||y<0)throw new Error('Mini App API adapter: entry point changed');
await writeFile(app,source.slice(0,x)+` if(!tg?.initData)return Promise.reject(Error('Откройте мини-приложение из бота в Telegram.'));
 return window.olegTaskRequest(tg.initData,input).then(async res=>{
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Запрос не прошёл.');
  return data;
 });`+source.slice(y));
