const MAX_BYTES=25*1024*1024, PAGE=100;
const endpoint='https://cloud-api.yandex.net/v1/disk/public/resources';
const shareHosts=new Set(['disk.yandex.ru','disk.yandex.com']);
const dataHosts=new Set(['downloader.disk.yandex.ru','downloader.disk.yandex.com','mds.storage.yandex.net']);
export class DiskError extends Error{}
const bad=text=>{throw new DiskError(text);};
function pinnedUrl(value,hosts){
 let url;try{url=new URL(value);}catch{bad('Не удалось прочитать ссылку Яндекс Диска.');}
 if(url.protocol!=='https:'||url.port||url.username||url.password||!hosts.has(url.hostname))bad('Не удалось проверить ссылку Яндекс Диска.');
 return url;
}
function shareKey(value){
 if(typeof value!=='string'||value.trim().length>220)bad('Вставьте ссылку на папку Яндекс Диска.');
 const u=pinnedUrl(value.trim(),shareHosts);
 if(!/^\/d\/[A-Za-z0-9_-]{9,120}\/?$/.test(u.pathname))bad('Нужна публичная ссылка на папку Яндекс Диска.');
 return 'https://'+u.hostname+u.pathname.replace(/\/$/,'');
}
function cleanPath(path){
 if(typeof path!=='string'||path.length>900||/[\\\u0000-\u001f\u007f]/u.test(path)||!path.startsWith('/'))bad('Недопустимый путь к книге.');
 if(path!=='/'&&path.slice(1).split('/').some(s=>!s||s==='.'||s==='..'))bad('Недопустимый путь к книге.');
 return path;
}
const permitted=(path,root)=>root==='/'||path===root||path.startsWith(root+'/');
const asEpub=name=>typeof name==='string'&&/\.epub$/iu.test(name);
const allowedSize=n=>Number.isSafeInteger(n)&&n>0&&n<=MAX_BYTES;
async function getJSON(fetcher,kind,href,path,opts={}){
 const q=new URL(kind==='download'?endpoint+'/download':endpoint);
 q.searchParams.set('public_key',href);
 if(path!=='/')q.searchParams.set('path',path);
 for(const [k,v] of Object.entries(opts))q.searchParams.set(k,String(v));
 let r;try{r=await fetcher(q,{redirect:'manual',signal:AbortSignal.timeout(14000)});}catch{bad('Яндекс Диск не ответил. Попробуйте ещё раз.');}
 if(!r.ok)bad(r.status===429?'Яндекс Диск временно ограничил запросы. Попробуйте позже.':'Яндекс Диск не дал доступ к файлу или папке.');
 try{return await r.json();}catch{bad('Не удалось прочитать ответ Яндекс Диска.');}
}
async function download(fetcher,link,signal){
 let url=pinnedUrl(link,dataHosts);
 for(let i=0;i<4;i++){
  let r;try{r=await fetcher(url,{redirect:'manual',signal});}catch{bad('Не удалось скачать книгу с Яндекс Диска.');}
  if([301,302,303,307,308].includes(r.status)){
   const loc=r.headers.get('Location'); if(!loc)break;
   try{await r.body?.cancel();}catch{}
   url=pinnedUrl(new URL(loc,url).href,dataHosts);continue;
  }
  if(!r.ok||!r.body)bad('Яндекс Диск не дал скачать эту книгу.');
  const size=r.headers.get('Content-Length');if(size!=null&&!allowedSize(Number(size))){try{await r.body.cancel();}catch{} bad('Размер EPUB превышает 25 МБ или файл пуст.');}
  let count=0;
  const limited=r.body.pipeThrough(new TransformStream({transform(chunk,controller){
   count+=chunk.byteLength;
   if(count>MAX_BYTES)throw new DiskError('Размер EPUB превышает 25 МБ.');
   controller.enqueue(chunk);
  }}));
  return new Response(limited,{headers:{'Content-Type':'application/epub+zip','Content-Disposition':'attachment; filename="book.epub"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }
 bad('Яндекс Диск не дал скачать эту книгу.');
}
export function makeDiskEpub({owner,read,mutate,canAccess=async actor=>actor===owner,fetcher=globalThis.fetch}){
 return async function diskEpub(actor,input){
  if(!owner||!Number.isSafeInteger(actor)||!await canAccess(actor))bad('Раздел доступен только владельцу или приглашённым участникам.');
  if(input?.action==='diskStatus')return {connected:Boolean((await read(actor)).readingSource)};
  if(input?.action==='diskConnect'){
   const href=shareKey(input.url);
   const root=cleanPath(input.path??'/');
   const dir=await getJSON(fetcher,'meta',href,root,{limit:1,fields:'type'});
   if(dir.type!=='dir')bad('По ссылке должна открываться папка.');
   await mutate(actor,state=>{state.readingSource={href,root};return true;});
   return {connected:true};
  }
  if(!['diskList','diskOpen'].includes(input?.action))bad('Неизвестное действие.');
  const source=(await read(actor)).readingSource;
  if(!source)bad('Сначала подключите папку Яндекс Диска.');
  const href=shareKey(source.href),root=cleanPath(source.root);
  const path=cleanPath(input.path??root);
  if(!permitted(path,root))bad('Эта папка находится за пределами библиотеки.');
  if(input.action==='diskList'){
   const offset=input.offset??0;
   if(!Number.isSafeInteger(offset)||offset<0||offset>9900||offset%PAGE)bad('Не удалось открыть страницу папки.');
   const limit=PAGE;
   const data=await getJSON(fetcher,'meta',href,path,{limit,offset,fields:'type,_embedded.total,_embedded.items.name,_embedded.items.type,_embedded.items.path,_embedded.items.size'});
   if(data.type!=='dir'||!Array.isArray(data._embedded?.items))bad('Папка не найдена.');
   const entries=[];
   for(const item of data._embedded.items.slice(0,PAGE)){
    const name=item?.name;if(typeof name!=='string'||!name||name.includes('/')||name.length>500)continue;
    const candidate=path==='/'?'/'+name:path+'/'+name;
    try{cleanPath(candidate);}catch{continue;}
    if(item.path!==candidate||!permitted(candidate,root))continue;
    if(item.type==='dir'&&!/^(?:аудиокниги|аудио|audiobooks|audio)$/iu.test(name.trim()))entries.push({name,path:candidate,kind:'folder'});
    if(item.type==='file'&&asEpub(name)&&allowedSize(item.size))entries.push({name,path:candidate,kind:'epub'});
   }
   const total=Number(data._embedded.total);
   return {path,parent:path===root?null:path.slice(0,path.lastIndexOf('/'))||'/',entries,offset,more:Number.isSafeInteger(total)&&offset+limit<total};
  }
  if(!asEpub(path))bad('С Яндекс Диска пока открываются только EPUB.');
  const data=await getJSON(fetcher,'meta',href,path,{fields:'type,name,size'});
  if(data.type!=='file'||!asEpub(data.name)||!allowedSize(data.size))bad('Файл EPUB не найден или его размер превышает 25 МБ.');
  const desc=await getJSON(fetcher,'download',href,path);
  return await download(fetcher,desc.href,AbortSignal.timeout(30000));
 };
}
