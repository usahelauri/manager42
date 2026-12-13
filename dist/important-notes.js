const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls='minor')=>{const n=make('button',text,cls);n.type='button';n.onclick=fn;return n;};
const field=(text,input)=>{const label=make('label',text);label.append(input);return label;};
const titleOf=n=>n.title||[...n.body.split(/\r?\n/u)[0]].slice(0,85).join('');

export function createImportantNotes(initData){
 const dialog=make('dialog',null,'cal-dialog notes-dialog'),panel=make('div',null,'cal-panel panel');
 const heading=make('h2','Важные заметки'),header=make('header'),close=button('×',()=>{if(!pending)dialog.close();},'close');
 heading.id='important-notes-title';close.setAttribute('aria-label','Закрыть заметки');
 dialog.setAttribute('aria-labelledby',heading.id);header.append(heading,close);
 const area=make('div',null,'cal-content'),error=make('p',null,'cal-error');
 error.setAttribute('role','alert');panel.append(header,error,area);dialog.append(panel);document.body.append(dialog);
 let state={categories:{},notes:[]},category=null,pending=false,loadSeq=0;
 dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
 async function request(input){
  const res=await fetch('/api/notes',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'Не удалось открыть заметки.');
  return data;
 }
 function selectCategory(id){error.textContent='';category=id;render();}
 function render(){
  const cats=state.categories;
  area.replaceChildren();
  if(!category){
   const list=make('div',null,'notes-categories');
   for(const [key,name] of Object.entries(cats)){
    const row=button('',()=>selectCategory(key),'minor note-category');
    row.append(make('span',name),make('small',String(state.notes.filter(n=>n.category===key).length),'cal-muted'));list.append(row);
   }
   area.append(make('p','Выберите категорию. Заметки видны только вам.','cal-muted'),list);
   return;
  }
  area.append(button('‹ Категории',()=>selectCategory(null)),make('h3',cats[category]??'Без категории'));
  const group=state.notes.filter(n=>n.category===category),list=make('div',null,'notes-list');
  for(const note of group){
   const row=button('',()=>editor(note),'minor note-card');
   row.append(make('strong',titleOf(note)),make('span',note.body,'cal-muted note-preview'));list.append(row);
  }
  area.append(button('＋ Новая заметка',()=>editor(null),'primary'));
  area.append(group.length?list:make('p','Здесь пока нет заметок.','cal-muted'));
 }
 async function write(input){
  if(pending)return;
  pending=true;error.textContent='';close.disabled=true;
  const controls=[...area.querySelectorAll('button,input,textarea,select')];
  controls.forEach(e=>e.disabled=true);
  try{
   state=await request(input);
   if(input.action!=='delete')category=input.category;
   render();
  }catch(e){error.textContent=e.message;}
  finally{pending=false;close.disabled=false;controls.forEach(e=>e.disabled=false);}
 }
 function editor(note){
  error.textContent='';area.replaceChildren();
  const form=make('form',null,'cal-form'),title=make('input'),body=make('textarea'),select=make('select');
  title.maxLength=100;title.value=note?.title??'';title.placeholder='Необязательно';
  body.rows=8;body.required=true;body.maxLength=4000;body.value=note?.body??'';
  body.placeholder='Что важно запомнить?';
  for(const [id,caption] of Object.entries(state.categories)){const o=make('option',caption);o.value=id;select.append(o);}
  select.value=note?.category??category;
  const save=make('button','Сохранить','primary');save.type='submit';
  const actions=make('div',null,'cal-actions');
  actions.append(save,button('Отмена',()=>selectCategory(category)));
  if(note)actions.append(button('Удалить',()=>{
   if(pending)return;
   const confirm=make('div',null,'notes-confirm');
   confirm.append(make('p','Удалить заметку навсегда? Восстановить её не получится.'),button('Удалить навсегда',()=>void write({action:'delete',id:note.id,rev:note.rev})),button('Оставить',()=>confirm.remove()));
   if(!form.querySelector('.notes-confirm'))form.append(confirm);
  }));
  form.append(field('Категория',select),field('Заголовок',title),field('Текст',body),actions);
  form.onsubmit=e=>{e.preventDefault();void write({action:note?'edit':'create',...(note?{id:note.id,rev:note.rev}:{}),category:select.value,title:title.value,body:body.value});};
  area.append(button('‹ К заметкам',()=>selectCategory(category)),form);
  (note?title:body).focus();
 }
 async function open(){
  if(dialog.open)return;
  category=null;error.textContent='';dialog.showModal();
  const seq=++loadSeq;
  area.replaceChildren(make('p','Открываю заметки…','cal-muted'));
  try{
   const next=await request({action:'list'});
   if(seq===loadSeq&&dialog.open){state=next;render();}
  }catch(e){if(seq===loadSeq&&dialog.open){error.textContent=e.message;area.replaceChildren(button('Повторить',()=>{dialog.close();void open();}));}}
 }
 return open;
}
