import {bookTopics,bookKey,topicFor} from './reading-topics.js?v=1';
const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,action,cls='minor')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
export function createReading(initData,scope=""){
 const d=el('dialog',null,'cal-dialog reading-dialog'),panel=el('div',null,'panel cal-panel');
 const head=el('header'),h=el('h2','Саморазвитие'),close=button('×',()=>d.close(),'close');
 h.id='reading-title';d.setAttribute('aria-labelledby',h.id);close.setAttribute('aria-label','Закрыть');head.append(h,close);
 const body=el('div',null,'cal-content'),notice=el('p',null,'cal-error'),status=el('p',null,'cal-muted');
 notice.setAttribute('role','alert');status.setAttribute('role','status');
 panel.append(head,body,notice,status);d.append(panel);document.body.append(d);
 let books=[],pending=false,filter='all',topic=null,query='',visible=60;
 let epubReader,disk,privateLibrary;
 const getEpubReader=()=>epubReader??=import('./epub-reader.js?v=4').then(m=>m.createEpubReader(call,scope)).catch(e=>{epubReader=null;throw e;});
 const openEpub=()=>getEpubReader().then(reader=>reader.open());
 const openDisk=()=>{
  disk??=import('./disk-epub.js?v=2').then(m=>m.createDiskEpub(initData,async(blob,name)=>(await getEpubReader()).importBlob(blob,name,{readNow:true}))).catch(e=>{disk=null;throw e;});
  return disk.then(open=>open());
 };


 const getLibrary=()=>{
  privateLibrary??=import('./private-epub-library.js?v=6').then(m=>m.createPrivateLibrary(initData,async(blob,name)=>(await getEpubReader()).importBlob(blob,name,{readNow:true}),{openEpub,openDisk,scope,onOpened:list=>{books=list;if(d.open&&!pending)render();}})).catch(e=>{privateLibrary=null;throw e;});
  return privateLibrary;
 };
 const openPrivateLibrary=()=>{
  void getLibrary().then(library=>library.open()).catch(()=>{notice.textContent='Не удалось открыть библиотеку.';});
 };
 async function call(input){
  const res=await fetch('/api/reading',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Не удалось открыть список книг.');
  return data;
 }
 async function load(){
  status.textContent=notice.textContent='';body.replaceChildren(el('p','Загружаю список…','cal-muted'));
  try{books=(await call({action:'list'})).books;render();}
  catch(e){notice.textContent=e.message;body.replaceChildren(button('Повторить',load));}
 }
 async function setRead(book,checkbox){
  if(pending){checkbox.checked=book.read;return;}
  pending=true;checkbox.disabled=true;notice.textContent=status.textContent='';
  try{
   const next=checkbox.checked;
   books=(await call({action:'setRead',id:book.id,read:next})).books;
   render();
   (nextFocusable(book.id)??body.querySelector('[aria-pressed=true]')??close).focus();
   status.textContent=next?'Книга отмечена как прочитанная.':'Отметка о прочтении снята.';
  }catch(e){checkbox.checked=book.read;notice.textContent=e.message;}
  finally{pending=false;checkbox.disabled=false;}
 }
 function nextFocusable(id){return Array.from(body.querySelectorAll('input[type=checkbox]')).find(el=>el.value===id);}
 function addForm(){
  if(pending)return;
  status.textContent=notice.textContent='';
  const form=el('form',null,'cal-form'),label=el('label','Названия книг'),
   names=el('textarea'),controls=el('div',null,'cal-actions'),save=el('button','Добавить в список','primary');
  names.rows=6;names.required=true;names.maxLength=30000;names.placeholder='По одному названию на строку';
  label.append(names);save.type='submit';controls.append(save,button('Отмена',()=>{if(!pending)render();}));
  const fileLabel=el('label','Или выберите текстовый список (.txt)');
  const file=el('input'); file.type='file';file.accept='.txt,text/plain';fileLabel.append(file);
  file.onchange=async()=>{
   const selected=file.files[0];if(!selected)return;
   if(selected.size>500000){notice.textContent='Выберите текстовый файл не больше 500 КБ.';file.value='';return;}
   save.disabled=true;
   try{names.value=(await selected.text()).replace(/^\uFEFF/u,'');notice.textContent='';}
   catch{notice.textContent='Не удалось прочитать файл.';}
   finally{save.disabled=false;}
  };
  names.maxLength=182000;
  form.append(label,fileLabel,el('p','По одному названию на строку. Уже добавленные книги и отметки останутся на месте.','cal-muted'),controls);
  body.append(form);body.querySelector('[data-reading-add]').hidden=true;
  names.focus();
  form.onsubmit=async e=>{
   e.preventDefault();if(pending)return;
   pending=save.disabled=true;notice.textContent='';
   try{
    const lines=names.value.normalize('NFC').split(/\r?\n/u).map(x=>x.trim()).filter(Boolean);
    if(!lines.length||lines.length>1000||lines.some(x=>x.replace(/^[a-z]+ \| /u,'').length>180||!/[\p{L}\p{N}]/u.test(x)||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(x)))
     throw Error('Проверьте список: от 1 до 1000 названий, до 180 символов на строку.');
    let added=0,duplicates=0;
    for(let i=0;i<lines.length;i+=100){
     const data=await call({action:'import',text:lines.slice(i,i+100).join('\n')});
     books=data.books;added+=data.added;duplicates+=data.duplicates;
     status.textContent='Импорт: '+Math.min(i+100,lines.length)+' из '+lines.length+'.';
    }
    filter='all';topic=null;query='';visible=60;render();body.querySelector('[data-reading-add]').focus();
    status.textContent='Добавлено: '+added+'.'+(duplicates?' Уже в списке: '+duplicates+'.':'');
   }catch(e){notice.textContent=e.message;}
   finally{pending=save.disabled=false;}
  };
 }
 function topicEditor(book){
  const modal=el('dialog',null,'cal-dialog'),p=el('div',null,'panel cal-panel'),h=el('h2','Тема книги');
  h.id='reading-topic-title';modal.setAttribute('aria-labelledby',h.id);
  const label=el('label','Тема'),select=el('select');select.setAttribute('aria-label','Тема');
  for(const [id,title] of Object.entries(bookTopics)){const opt=el('option',title);opt.value=id;select.append(opt);}
  select.value=topicFor(book);label.append(select);
  const error=el('p',null,'cal-error');error.setAttribute('role','alert');
  const cancel=button('Отмена',()=>{if(!pending)modal.close();});
  const save=button('Сохранить',async()=>{
   if(pending)return;
   pending=save.disabled=cancel.disabled=true;
   try{books=(await call({action:'setTopic',id:book.id,topic:select.value})).books;modal.close();render();status.textContent='Тема изменена.';}
   catch(e){error.textContent=e.message;}
   finally{pending=save.disabled=cancel.disabled=false;}
  },'primary');
  modal.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
  modal.addEventListener('close',()=>modal.remove(),{once:true});
  p.append(h,el('p',book.title),label,error,cancel,save);modal.append(p);document.body.append(modal);modal.showModal();select.focus();
 }
 function render(){
  const complete=books.filter(book=>book.read).length;
  const tabs=el('div',null,'reading-filters'),view=el('div'),search=el('input');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Статус книг');
  for(const [id,title] of [['all','Все'],['todo','К прочтению'],['read','Прочитано']]){
   const b=button(title,()=>{if(pending)return;filter=id;topic=null;visible=60;render();body.querySelector('[aria-pressed=true]')?.focus();});
   b.setAttribute('aria-pressed',String(filter===id));tabs.append(b);
  }
  search.type='search';search.placeholder='Поиск по названию';search.setAttribute('aria-label','Поиск по названию');search.value=query;
  search.addEventListener('input',()=>{query=search.value;visible=60;paint();});
  const add=button('＋ Добавить книги',addForm,'primary');add.dataset.readingAdd='';
  const readActions=el('div',null,'cal-actions');readActions.append(button('Библиотека Олега',openPrivateLibrary,'primary'));
  const help=el('details',null,'reading-help');
  const steps=el('ol');
  steps.append(el('li','Откройте книгу в библиотеке, и она появится в «К прочтению». Олег запомнит, где вы остановились.'),
   el('li','Сначала выберите категорию, затем книгу. «Отправить» пришлёт файл в личный чат с Олегом. Оттуда его можно открыть в другой читалке. Telegram принимает файлы до 50 МБ.'),
   el('li','Чтобы вести свой список, добавьте названия ниже. Отмечайте прочитанное галочкой: эти отметки видите только вы.'));
  help.append(el('summary','Как пользоваться'),steps);
  body.replaceChildren(readActions,help,el('p','Прочитано: '+complete+' из '+books.length,'cal-muted'),tabs,search,view,add);
  search.hidden=!books.length;paint();
  function paint(){
   const base=books.filter(book=>filter==='all'||(filter==='read')===book.read);
   const needle=bookKey(query).trim(),group=topic?base.filter(b=>topicFor(b)===topic):base;
   const matching=needle?group.filter(b=>bookKey(b.title).includes(needle)):group;
   view.replaceChildren();
   if(topic){
    view.append(button('‹ Все темы',()=>{if(pending)return;topic=null;visible=60;render();}));
    view.append(el('h3',bookTopics[topic]));
   }
   if(filter!=='todo'&&!topic&&!needle&&matching.length){
    const overview=el('div',null,'reading-shelves');
    const counts=new Map();
    for(const book of matching){const id=topicFor(book);counts.set(id,(counts.get(id)??0)+1);}
    for(const [id,title] of Object.entries(bookTopics)){
     if(!counts.has(id))continue;
     const b=button(title,()=>{if(pending)return;topic=id;visible=60;render();},'minor reading-shelf');
     const counter=el('span',String(counts.get(id)),'cal-muted');b.append(counter);
     overview.append(b);
    }
    view.append(overview);return;
   }
   if(!matching.length){
    view.append(el('p',needle?'По этому запросу ничего не нашлось.':books.length?'Здесь пока нет книг.':'Добавьте книги, которые хотите прочитать.','cal-muted'));return;
   }
   const rows=el('ul',null,'reading-list');
   for(const book of matching.slice(0,visible)){
    const row=el('li'),label=el('label',null,'cal-row reading-row'),check=el('input');
    check.type='checkbox';check.checked=book.read;check.value=book.id;
    check.setAttribute('aria-label','Прочитано: '+book.title);
    check.onchange=()=>void setRead(book,check);
    const description=el('span');description.append(el('span',book.title));
    if(!topic){description.append(el('small',bookTopics[topicFor(book)],'cal-muted reading-book-topic'));}
    label.append(check,description);
    const move=button('Тема',()=>{if(!pending)topicEditor(book);},'minor reading-change-topic');
    move.setAttribute('aria-label','Тема: '+book.title);
    row.append(label);
    if(book.libraryBook){
     const read=button('Читать',async()=>{
      if(read.disabled)return;
      read.disabled=true;notice.textContent='';
      try{await (await getLibrary()).openBook(book.libraryBook,()=>d.open);}
      catch(e){notice.textContent=e.message;}
      finally{read.disabled=false;}
     },'minor reading-change-topic');
     read.setAttribute('aria-label','Читать: '+book.title);
     row.append(read);
    }
    row.append(move);rows.append(row);
   }
   view.append(rows);
   if(visible<matching.length)view.append(button('Показать ещё',()=>{if(!pending){visible+=60;paint();}}));
  }
 }
 return ()=>{if(!d.open)d.showModal();void load();};
}
