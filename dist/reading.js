const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,action,cls='minor')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
export function createReading(initData){
 const d=el('dialog',null,'cal-dialog reading-dialog'),panel=el('div',null,'panel cal-panel');
 const head=el('header'),h=el('h2','Саморазвитие'),close=button('×',()=>d.close(),'close');
 h.id='reading-title';d.setAttribute('aria-labelledby',h.id);close.setAttribute('aria-label','Закрыть');head.append(h,close);
 const body=el('div',null,'cal-content'),notice=el('p',null,'cal-error'),status=el('p',null,'cal-muted');
 notice.setAttribute('role','alert');status.setAttribute('role','status');
 panel.append(head,body,notice,status);d.append(panel);document.body.append(d);
 let books=[],pending=false,filter='all',visible=60;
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
    if(!lines.length||lines.length>1000||lines.some(x=>x.length>180||!/[\p{L}\p{N}]/u.test(x)||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(x)))
     throw Error('Проверьте список: от 1 до 1000 названий, до 180 символов на строку.');
    let added=0,duplicates=0;
    for(let i=0;i<lines.length;i+=100){
     const data=await call({action:'import',text:lines.slice(i,i+100).join('\n')});
     books=data.books;added+=data.added;duplicates+=data.duplicates;
     status.textContent='Импорт: '+Math.min(i+100,lines.length)+' из '+lines.length+'.';
    }
    filter='all';visible=60;render();body.querySelector('[data-reading-add]').focus();
    status.textContent='Добавлено: '+added+'.'+(duplicates?' Уже в списке: '+duplicates+'.':'');
   }catch(e){notice.textContent=e.message;}
   finally{pending=save.disabled=false;}
  };
 }
 function render(){
  const complete=books.filter(book=>book.read).length;
  const rows=el('ul',null,'reading-list'),tabs=el('div',null,'reading-filters');
  tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Фильтр книг');
  for(const [id,title] of [['all','Все'],['todo','К прочтению'],['read','Прочитано']]){
   const b=button(title,()=>{if(pending)return;filter=id;visible=60;render();body.querySelector('[aria-pressed=true]')?.focus();});
   b.setAttribute('aria-pressed',String(filter===id));tabs.append(b);
  }
  const matching=books.filter(book=>filter==='all'||(filter==='read')===book.read);
  for(const book of matching.slice(0,visible)){
   const row=el('li'),label=el('label',null,'cal-row reading-row'),check=el('input');
   check.type='checkbox';check.checked=book.read;check.value=book.id;
   check.setAttribute('aria-label','Прочитано: '+book.title);
   check.onchange=()=>void setRead(book,check);
   label.append(check,el('span',book.title));row.append(label);rows.append(row);
  }
  const add=button('＋ Добавить книги',addForm,'primary');add.dataset.readingAdd='';
  body.replaceChildren(el('p','Прочитано: '+complete+' из '+books.length,'cal-muted'),tabs,
   rows.childElementCount?rows:el('p',books.length?'В этом списке пока нет книг.':'Добавьте книги, которые хотите прочитать.','cal-muted'));
  if(visible<matching.length)body.append(button('Показать ещё',()=>{if(!pending){visible+=60;render();}}));
  body.append(add);
 }
 return ()=>{if(!d.open)d.showModal();void load();};
}
