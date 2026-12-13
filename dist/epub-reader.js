import {inspectEpub} from './epub-container.js?v=1';
const make=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(cls)e.className=cls;return e;};
const button=(txt,fn,cls='minor')=>{const b=make('button',txt,cls);b.type='button';b.onclick=fn;return b;};
function loadLocal(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
function putLocal(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* optional local draft */}}
function savedPosition(obj){
 const integer=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
 return obj&&integer(obj.chapter,1499)&&integer(obj.anchor,40000)&&integer(obj.ratio,10000)&&Number.isSafeInteger(obj.at)&&obj.at>0?obj:null;
}
function makeCache(scope){
 const temporary=new Map();let opening;
 function db(){
  return opening??=new Promise(resolve=>{
   let query;
   try{query=indexedDB.open('oleg-private-epub-cache-v1'+scope,1);}catch{resolve(null);return;}
   query.onupgradeneeded=()=>{
    for(const name of ['epub-meta','epub-blob'])query.result.createObjectStore(name);
   };
   query.onblocked=query.onerror=()=>resolve(null);
   query.onsuccess=()=>{query.result.onversionchange=()=>{query.result.close();opening=null;};resolve(query.result);};
  });
 }
 function request(handle,store,method,arg){
  return new Promise((ok,fail)=>{
   const q=handle.transaction(store).objectStore(store)[method](...(arg===undefined?[]:[arg]));q.onsuccess=()=>ok(q.result);q.onerror=()=>fail(q.error);
  });
 }
 function write(handle,mode,meta,blob){
  return new Promise((ok,fail)=>{
   const t=handle.transaction(['epub-meta','epub-blob'],'readwrite');
   if(mode==='put'){
    t.objectStore('epub-meta').put(meta,meta.id);
    if(blob)t.objectStore('epub-blob').put(blob,meta.id);
   }else for(const name of ['epub-meta','epub-blob'])t.objectStore(name).delete(meta.id);
   t.oncomplete=ok;t.onerror=t.onabort=()=>fail(t.error??new Error('Не удалось сохранить файл.'));
  });
 }
 return {
  async all(){
   const handle=await db(),stored=handle?await request(handle,'epub-meta','getAll').catch(()=>[]):[];
   return {items:Array.from(new Map([...stored,...Array.from(temporary.values(),x=>x.meta)].map(m=>[m.id,m])).values())
    .sort((a,b)=>b.lastOpened-a.lastOpened||a.title.localeCompare(b.title,'ru')),available:!!handle};
  },
  async blob(id){const handle=await db();return temporary.get(id)?.blob??(handle?await request(handle,'epub-blob','get',id):null);},
  async add(meta,blob){
   const handle=await db();
   try{if(!handle)throw Error();await write(handle,'put',meta,blob);temporary.delete(meta.id);return true;}
   catch{temporary.set(meta.id,{meta,blob});return false;}
  },
  async touch(meta){const temp=temporary.get(meta.id);if(temp){temp.meta=meta;return;}
   const handle=await db();if(handle)await write(handle,'put',meta,null).catch(()=>{});
  },
  async remove(id){
   const handle=await db();if(handle)await write(handle,'delete',{id});
   temporary.delete(id);
  }
 };
}
function sheet(id,cls,title){
 const d=make('dialog',null,cls),h=make('h2',title);h.id=id;d.setAttribute('aria-labelledby',id);
 const header=make('header');header.append(h);return {d,h,header};
}
export function createEpubReader(rpc,account=''){
 const scope=/^\d{1,16}$/.test(account)?':'+account:'';
 const lastKey='oleg-epub-style-1'+scope;
 const cache=makeCache(scope);
 const shelf=sheet('epub-shelf-title','cal-dialog epub-shelf','Книги на устройстве');
 const panel=make('div',null,'panel cal-panel'),list=make('div',null,'epub-shelf-list');
 const note=make('p',null,'cal-muted'),failure=make('p',null,'cal-error');
 failure.setAttribute('role','alert');shelf.header.append(button('×',()=>shelf.d.close(),'close epub-x'));
 const file=make('input');file.type='file';file.accept='.epub,application/epub+zip';file.setAttribute('aria-label','Выберите файл EPUB');
 const label=make('label','Добавить файл EPUB');label.append(file);
 panel.append(shelf.header,label,note,failure,list);shelf.d.append(panel);
 const book=sheet('epub-book-title','epub-reader','Книга'), metaLine=make('p',null,'epub-where');
 const where=make('select');where.setAttribute('aria-label','Оглавление');
 const toolbar=make('div',null,'epub-toolbar'),fontDown=button('А−',()=>restyle(-1)),fontUp=button('А+',()=>restyle(1));
 fontDown.setAttribute('aria-label','Уменьшить шрифт');fontUp.setAttribute('aria-label','Увеличить шрифт');
 const tone=make('select');tone.setAttribute('aria-label','Тема чтения');
 for(const [key,name] of [['paper','Светлая'],['sepia','Бумага'],['night','Тёмная']]){const opt=make('option',name);opt.value=key;tone.append(opt);}
 const initial=loadLocal(lastKey)??{}, preferences={size:Number.isInteger(initial.size)?Math.max(16,Math.min(32,initial.size)):20,tone:['paper','sepia','night'].includes(initial.tone)?initial.tone:'paper'};
 tone.value=preferences.tone;tone.onchange=()=>restyle(0);
 toolbar.append(where,fontDown,fontUp,tone);
 const scroller=make('section',null,'epub-scroll'),article=make('article',null,'epub-text'),notice=make('p',null,'epub-notice');
 scroller.setAttribute('aria-label','Текст книги');scroller.tabIndex=0;
 const footer=make('footer'),prev=button('‹ Предыдущий',()=>void advance(-1)),next=button('Следующий ›',()=>void advance(1));
 const exit=button('‹ Книги',()=>book.d.close(),'minor epub-back');exit.setAttribute('aria-label','Вернуться к книгам');
 book.header.prepend(exit);book.header.append(metaLine);footer.append(prev,notice,next);
 book.d.append(book.header,toolbar,scroller,footer);scroller.append(article);
 notice.setAttribute('role','status');document.body.append(shelf.d,book.d);
 let busy=false,session=null,anchors=[],renderTicket=0,readingBits=false,saveTimer,sendTimer,pending=null;
 const posKey=id=>'oleg-epub-pos-1'+scope+':'+id;
 function styling(){
  book.d.dataset.tone=preferences.tone;book.d.style.setProperty('--epub-size',preferences.size+'px');
  fontDown.disabled=preferences.size<=16;fontUp.disabled=preferences.size>=32;
 }
 styling();
 function restyle(step){
  const pos=capture();
  preferences.size=Math.max(16,Math.min(32,preferences.size+step));preferences.tone=tone.value;styling();putLocal(lastKey,preferences);
  if(pos)restore(pos);
 }
 function chapterStatus(){
  if(!session)return;
  metaLine.textContent=(session.epub.author?session.epub.author+' · ':'')+(session.chapter+1)+' / '+session.epub.chapters.length;
  where.value=String(session.chapter);prev.disabled=readingBits||session.chapter===0;next.disabled=readingBits||session.chapter===session.epub.chapters.length-1;
 }
 function anchorNodes(){
  const nodes=Array.from(article.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,dd,dt,figcaption,tr,div,section'));
  const picked=nodes.filter(n=>![...n.children].some(child=>child.matches('h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,dd,dt,figcaption,tr,div,section'))&&n.offsetHeight>0);
  return picked.length?picked:[article];
 }
 function capture(){
  if(!session||!book.d.open||readingBits||!anchors.length)return null;
  const target=scroller.getBoundingClientRect().top+12;
  let lo=0,hi=anchors.length-1;
  while(lo<hi){const mid=(lo+hi+1)>>1;if(anchors[mid].getBoundingClientRect().top<=target)lo=mid;else hi=mid-1;}
  const r=anchors[lo].getBoundingClientRect(),at=Math.max(Date.now(),(session.lastAt??0)+1);
  return {chapter:session.chapter,anchor:lo,ratio:Math.round(Math.max(0,Math.min(1,(target-r.top)/Math.max(1,r.height)))*10000),at};
 }
 function restore(pos){
  if(!pos||pos.chapter!==session?.chapter||!anchors.length){scroller.scrollTop=0;return;}
  const item=anchors[Math.max(0,Math.min(pos.anchor,anchors.length-1))],r=item.getBoundingClientRect(),top=scroller.getBoundingClientRect().top;
  scroller.scrollTop=Math.max(0,scroller.scrollTop+r.top-top-12+(pos.ratio/10000)*r.height);
 }
 function queue(pos,now=false){
  if(!pos||!session)return;
  const id=session.epub.id,last=loadLocal(posKey(id));
  if(last&&last.chapter===pos.chapter&&last.anchor===pos.anchor&&last.ratio===pos.ratio)return;
  session.lastAt=pos.at;putLocal(posKey(id),pos);
  if(pending&&pending.id!==id)void flush();
  pending={id,position:pos};clearTimeout(sendTimer);
  if(now)void flush();
  else sendTimer=setTimeout(()=>void flush(),1900);
 }
 async function flush(){
  clearTimeout(sendTimer);const item=pending;pending=null;
  if(!item)return;
  try{await rpc({action:'setReaderProgress',...item});}
  catch{if(session?.epub.id===item.id)notice.textContent='Позиция сохранена на этом устройстве.';}
 }
 function checkpoint(){
  clearTimeout(saveTimer);const pos=capture();
  if(pos)queue(pos,true);
  void flush();
 }
 scroller.addEventListener('scroll',()=>{
  if(readingBits)return;clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>queue(capture()),450);
 },{passive:true});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')checkpoint();});
 book.d.addEventListener('cancel',()=>checkpoint());
 exit.onclick=()=>{checkpoint();book.d.close();};
 book.d.addEventListener('close',()=>{session=null;anchors=[];readingBits=false;renderTicket++;article.replaceChildren();if(shelf.d.open)void renderShelf();});
 where.onchange=()=>{if(session){checkpoint();void paint(Number(where.value),null,true);}};
 async function advance(step){if(!session||readingBits)return;const chapter=session.chapter+step;if(chapter<0||chapter>=session.epub.chapters.length)return;checkpoint();await paint(chapter,null,true);}
 async function paint(chapter,position,record,skipEmpty=false){
  if(!session)return;
  const ticket=++renderTicket,epub=session.epub;
  if(!Number.isInteger(chapter)||chapter<0||chapter>=epub.chapters.length)chapter=0;
  readingBits=true;session.chapter=chapter;notice.textContent='';article.replaceChildren(make('p','Открываю раздел…'));
  anchors=[];scroller.scrollTop=0;chapterStatus();
  try{
   let content=await epub.readChapter(chapter);
   if(ticket!==renderTicket)return;
   // Most EPUBs start with a cover-only spine item. Open the first text section
   // on a new book, but do not skip a chapter explicitly chosen or bookmarked.
   if(skipEmpty&&!content.textContent.trim()){
    for(let i=chapter+1;i<Math.min(epub.chapters.length,chapter+7);i++){
     const next=await epub.readChapter(i);
     if(ticket!==renderTicket)return;
     if(next.textContent.trim()){content=next;session.chapter=i;break;}
    }
   }
   if(content.textContent.trim())article.replaceChildren(content);
   else article.replaceChildren(make('p','В этом разделе нет текста. Возможно, он состоит из иллюстраций.'));
   anchors=anchorNodes();restore(position);
  }catch(e){if(ticket===renderTicket)article.replaceChildren(make('p',e.message));}
  finally{
   if(ticket===renderTicket){
    readingBits=false;chapterStatus();
    if(record&&anchors.length)queue(capture());
   }
  }
 }
 async function begin(epub,meta){
  checkpoint();
  let local=savedPosition(loadLocal(posKey(epub.id)));
  session={epub,chapter:0,lastAt:local?.at??0};const starting=session;
  book.h.textContent=epub.title;
  where.replaceChildren(...epub.chapters.map(({title},i)=>{const o=make('option',(i+1)+'. '+title);o.value=String(i);return o;}));
  book.d.scrollTop=0;readingBits=true;anchors=[];scroller.scrollTop=0;article.replaceChildren(make('p','Открываю книгу…'));
  if(!book.d.open)book.d.showModal();
  meta.lastOpened=Date.now();void cache.touch(meta);
  let remote;
  try{
   const result=await Promise.race([rpc({action:'getReaderProgress',id:epub.id}),new Promise(resolve=>setTimeout(resolve,2000))]);
   remote=savedPosition(result?.position);
  }catch{/* local recovery still available */}
  if(session!==starting||!book.d.open)return;
  if(remote&&(!local||remote.at>local.at)){local=remote;putLocal(posKey(epub.id),remote);}
  else if(local&&(!remote||local.at>remote.at)){pending={id:epub.id,position:local};void flush();}
  session.lastAt=local?.at??0;
  await paint(local?.chapter??0,local,false,!local);
  return book.d.open&&session===starting&&anchors.length>0;
 }
 let shelfTicket=0;
 async function renderShelf(){
  const ticket=++shelfTicket,res=await cache.all();if(ticket!==shelfTicket||!shelf.d.open)return;
  note.textContent=res.available?'Файлы хранятся на этом устройстве. Место чтения сохраняется в аккаунте «Олега».':'Это устройство не сохраняет файлы между сеансами.';
  list.replaceChildren();
  if(!res.items.length){list.append(make('p','Добавьте книгу в формате EPUB, чтобы читать здесь.','cal-muted'));return;}
  const continuation=res.items.find(m=>m.lastOpened);
  if(continuation){
   const go=button('',()=>void openStored(continuation),'minor epub-continue');
   go.append(make('small','Продолжить чтение'),make('strong',continuation.title));list.append(go);
  }
  list.append(make('h3','На устройстве'));
  const grid=make('div',null,'epub-covers');
  for(const entry of res.items){
   const card=make('article',null,'epub-card'),face=button('',()=>void openStored(entry),'minor epub-cover');
   face.append(make('strong',entry.title),make('span',entry.author));face.setAttribute('aria-label','Читать: '+entry.title);
   face.dataset.color=String(parseInt(entry.id.slice(0,2),16)%4);
   const rm=button('Убрать файл',async()=>{
    if(busy)return;
    if(rm.dataset.armed!=='yes'){rm.dataset.armed='yes';rm.textContent='Убрать с устройства?';return;}
    rm.disabled=true;
    try{await cache.remove(entry.id);await renderShelf();}
    catch{failure.textContent='Не удалось убрать локальную копию.';rm.disabled=false;}
   });
   rm.setAttribute('aria-label','Убрать файл: '+entry.title);card.append(face,rm);grid.append(card);
  }
  list.append(grid);
 }
 async function openStored(meta){
  if(busy)return;
  busy=true;failure.textContent='';
  try{
   const blob=await cache.blob(meta.id);
   if(!blob)throw Error('Файл недоступен. Добавьте EPUB ещё раз.');
   const epub=await inspectEpub(blob);
   if(epub.id!==meta.id)throw Error('Файл изменился. Добавьте EPUB ещё раз.');
   await begin(epub,meta);
  }catch(e){failure.textContent=e.message;}
  finally{busy=false;}
 }
 async function importBlob(blob,filename,{readNow=true}={}){
  if(busy)throw Error('Подождите, пока откроется книга.');
  busy=true;file.disabled=true;failure.textContent='';
  try{
   if(!(blob instanceof Blob))throw Error('Не удалось открыть файл EPUB.');
   if(!blob.name&&filename)blob=new File([blob],String(filename).slice(0,180),{type:'application/epub+zip'});
   const epub=await inspectEpub(blob),prior=(await cache.all()).items.find(b=>b.id===epub.id);
   const meta={id:epub.id,title:epub.title,author:epub.author,lastOpened:prior?.lastOpened??0};
   const stored=await cache.add(meta,blob);
   if(shelf.d.open){await renderShelf();if(!stored)note.textContent='Копия доступна в этой сессии. Устройство не сохранило её.';}
   const opened=readNow?await begin(epub,meta):false;
   return {...meta,opened:!!opened};
  }finally{busy=false;file.disabled=false;}
 }
 file.onchange=async()=>{
  const selected=file.files[0];file.value='';if(!selected)return;
  try{await importBlob(selected,selected.name);}
  catch(e){failure.textContent=e.message;}
 };
 function open(){
  failure.textContent='';if(!shelf.d.open)shelf.d.showModal();void renderShelf();
 }
 return {open,importBlob};
}
