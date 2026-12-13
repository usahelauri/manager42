import {bookKey,bookTopics,topicFor} from './reading-topics.js?v=1';
import {openPrivatePdf} from './private-pdf-reader.js?v=3';
const make=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,action,cls='minor')=>{const b=make('button',text,cls);b.type='button';b.onclick=action;return b;};
export function catalogBookTitle(value){
 const full=String(value??'').trim().replace(/^#+\s*/u,'');
 // Prefer a real subtitle separator, not the period in an initial or abbreviation.
 const parts=full.split(/\.\s+(?=\p{Lu})|\s+[—–]\s+/u,2);
 return parts.length>1&&parts[0].length>=6?parts[0]:full;
}
export function createPrivateLibrary(initData,openBlob,{openEpub,openDisk,scope='',onOpened}={}){
 const dialog=make('dialog',null,'cal-dialog disk-reader'),panel=make('div',null,'panel cal-panel');
 const header=make('header'),h=make('h2','Библиотека Олега'),close=button('×',()=>dialog.close(),'close');
 h.id='private-library-title';dialog.setAttribute('aria-labelledby',h.id);close.setAttribute('aria-label','Закрыть');header.append(h,close);
 const body=make('div',null,'cal-content'),status=make('p',null,'cal-error');status.setAttribute('role','status');
 status.className='cal-muted';
 const sources=make('details',null,'reading-sources');
 const sourceActions=make('div',null,'cal-actions');
 const showSource=async (action,failure)=>{status.textContent='';try{await action();}catch{status.textContent=failure;}};
 if(openEpub)sourceActions.append(button('Открыть файл с устройства',()=>showSource(openEpub,'Не удалось открыть файлы на устройстве.')));
 if(openDisk)sourceActions.append(button('Книги на Яндекс Диске',()=>showSource(openDisk,'Не удалось открыть Яндекс Диск.')));
 sources.append(make('summary','Другие источники'),sourceActions);
 panel.append(header,sources,status,body);dialog.append(panel);document.body.append(dialog);
 let entries=[],busy=false,sending=false;
 async function call(input,binary=false,signal){
  const progress=input.action==='setReaderProgress'||input.action==='getReaderProgress';
  const res=await fetch(progress?'/api/reading':'/api/reading-library',{signal,method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
  if(!res.ok){
   let message='Библиотека недоступна. Попробуйте ещё раз.';
   try{message=(await res.json()).error||message;}catch{}
   throw Error(message);
  }
  return binary==='range'?res.arrayBuffer():binary?res.blob():res.json();
 }
 async function openBook(entry,active=()=>true){
  if(busy)return;
  busy=true;
  try{
   const format=entry.format==='pdf'?'pdf':'epub';
   let opened=false;
   if(format==='pdf'){
    if(active())opened=await openPrivatePdf(entry,(start,end,signal)=>call({action:'pdfRange',id:entry.id,start,end},'range',signal),call,scope);
   }else{
    const bytes=await call({action:'open',id:entry.id},true);
    if(active())opened=(await openBlob(bytes,entry.title+'.epub'))?.opened;
   }
   if(opened&&onOpened)onOpened((await call({action:'recordOpened',id:entry.id,format})).books);
   return !!opened;
  }finally{busy=false;}
 }
 function render(){
  const counts=new Map();
  for(const entry of entries){const t=topicFor(entry);counts.set(t,(counts.get(t)??0)+1);}
  function categories(focus=false){
   const heading=make('h3','Выберите категорию');
   const list=make('div',null,'reading-catalog-categories');
   for(const [id,title] of Object.entries(bookTopics))if(counts.has(id)){
    const pick=button('',()=>category(id,title));
    pick.append(make('span',title),make('small',String(counts.get(id))));
    list.append(pick);
   }
   body.replaceChildren(heading,list);
   if(!list.children.length)body.append(make('p','Здесь пока нет книг.','cal-muted'));
   if(focus){heading.tabIndex=-1;heading.focus();}
  }
  function category(group,title){
   const back=button('‹ Категории',()=>categories(true));
   const heading=make('h3',title);
   const search=make('input'),grid=make('div',null,'reading-catalog');
   search.type='search';search.placeholder='Поиск в категории';search.setAttribute('aria-label','Поиск в категории');
   body.replaceChildren(back,heading,search,grid);
   search.oninput=paint;paint();heading.tabIndex=-1;heading.focus();
   function paint(){
   const q=bookKey(search.value).trim();
   const items=entries.filter(b=>topicFor(b)===group&&(!q||bookKey(b.title).includes(q)));
   grid.replaceChildren();
   if(!items.length){grid.append(make('p','Здесь пока нет книг.','cal-muted'));return;}
   const shelf=make('div',null,'reading-shelves');grid.append(shelf);let end=0;
   const more=button('Показать ещё',add);
   function add(){
    for(const entry of items.slice(end,end+60)){
     const b=button('',async()=>{
      if(busy)return;b.disabled=true;status.textContent='Открываю книгу…';
      try{await openBook(entry,()=>dialog.open);status.textContent='';}
      catch(e){status.textContent=e.message;}
      finally{b.disabled=false;}
     },'minor reading-shelf');
     b.append(make('span',catalogBookTitle(entry.title),'reading-catalog-title'));
     b.title=entry.title;
     b.setAttribute('aria-label',entry.title+(entry.format==='pdf'?' · PDF':''));
     if(entry.format==='pdf')b.append(make('small','PDF','reading-catalog-format'));
     const row=make('div',null,'reading-download-row');
     const send=button('Отправить',async()=>{
      if(sending||busy)return;
      sending=send.disabled=true;status.textContent='Отправляю файл…';
      try{await call({action:'sendFile',id:entry.id,format:entry.format==='pdf'?'pdf':'epub'});status.textContent='Файл отправлен в личный чат с Олегом.';}
      catch(e){status.textContent=e.message;}
      finally{sending=send.disabled=false;}
     });
     send.setAttribute('aria-label','Отправить в Telegram: '+entry.title);
     if(entry.size>50_000_000){send.disabled=true;send.textContent='Больше 50 МБ';send.setAttribute('aria-label','Файл больше 50 МБ, Telegram не может отправить его документом');}
     row.append(b,send);shelf.append(row);
    }
    end+=60;more.hidden=end>=items.length;
   }
   grid.append(more);add();
  }
  }
  categories();
 }
 async function open(){
  if(dialog.open)return;sources.open=false;dialog.showModal();status.textContent='Открываю библиотеку…';
  try{const result=await call({action:'list'});entries=result.books.sort((a,b)=>a.title.localeCompare(b.title,'ru'));render();status.textContent='';}
  catch(e){status.textContent=e.message;}
 }
 return {open,openBook};
}
