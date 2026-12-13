const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,action,cls='minor')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
export function createDiskEpub(initData,openBlob){
 const dialog=el('dialog',null,'cal-dialog disk-reader'),panel=el('div',null,'panel cal-panel');
 const head=el('header'),h=el('h2','Книги на Яндекс Диске'),content=el('div',null,'cal-content');
 const status=el('p',null,'cal-error');status.setAttribute('role','status');
 const close=button('×',()=>dialog.close(),'close');close.setAttribute('aria-label','Закрыть');
 h.id='disk-reading-title';dialog.setAttribute('aria-labelledby',h.id);head.append(h,close);
 panel.append(head,content,status);dialog.append(panel);document.body.append(dialog);
 let current=null,pending=false,loadId=0;
 function onClose(){loadId++;pending=false;}
 dialog.addEventListener('close',onClose);
 async function rpc(input,binary=false){
  const res=await fetch('/api/reading-disk',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
  if(!res.ok){
   let message='Яндекс Диск недоступен. Попробуйте ещё раз.';
   try{message=(await res.json()).error||message;}catch{}
   throw Error(message);
  }
  return binary?res.blob():res.json();
 }
 async function load(path,offset=0){
  const id=++loadId;pending=true;status.textContent='Загружаю папку…';
  try{
   const result=await rpc({action:'diskList',path,offset});
   if(id!==loadId)return;
   current=result;render();status.textContent='';
  }catch(e){if(id===loadId)status.textContent=e.message;}
  finally{if(id===loadId)pending=false;}
 }
 async function open(entry,b){
  if(pending)return;
  const id=++loadId;pending=b.disabled=true;status.textContent='Загружаю книгу…';
  try{
   const bytes=await rpc({action:'diskOpen',path:entry.path},true);
   if(id!==loadId)return;
   status.textContent='';
   await openBlob(bytes,entry.name);
   if(id===loadId)dialog.close();
  }catch(e){if(id===loadId)status.textContent=e.message;}
  finally{if(id===loadId){pending=false;b.disabled=false;}}
 }
 function render(){
  const view=current;content.replaceChildren();
  const head=el('div',null,'cal-actions');
  if(view.parent!=null)head.append(button('‹ Назад',()=>{if(!pending)void load(view.parent);}));
  head.append(button('Сменить папку',()=>{if(!pending)setup();}));
  content.append(head,el('h3',view.path.split('/').filter(Boolean).at(-1)||'Библиотека'));
  if(!view.entries.length)content.append(el('p','На этой странице нет EPUB или папок. Аудио и другие форматы скрыты.','cal-muted'));
  const shelf=el('div',null,'reading-shelves');
  for(const entry of view.entries){
   const b=button(entry.name,()=>entry.kind==='folder'?(!pending&&load(entry.path)):open(entry,b),'reading-shelf minor');
   const kind=el('small',entry.kind==='folder'?'Папка':'EPUB','cal-muted');b.append(kind);shelf.append(b);
  }
  content.append(shelf);
  const pager=el('div',null,'cal-actions');
  if(view.offset>0)pager.append(button('‹ Предыдущая',()=>{if(!pending)void load(view.path,Math.max(0,view.offset-100));}));
  if(view.more)pager.append(button('Следующая ›',()=>{if(!pending)void load(view.path,view.offset+100);}));
  content.append(pager);
 }
 function setup(){
  content.replaceChildren();status.textContent='';
  const form=el('form',null,'cal-form'),link=el('label','Ссылка на папку Яндекс Диска'),input=el('input');
  input.type='url';input.required=true;input.maxLength=220;input.placeholder='https://disk.yandex.ru/d/…';link.append(input);
  const submit=el('button','Подключить папку','primary');submit.type='submit';
  form.append(link,el('p','Олег скачивает только выбранную книгу. Файлы остаются на Диске, аудио не показывается.','cal-muted'),submit);
  if(current)form.append(button('Отмена',render));
  content.append(form);
  form.onsubmit=async e=>{
   e.preventDefault();if(pending)return;
   pending=submit.disabled=true;
   const id=++loadId;status.textContent='Проверяю папку…';
   try{await rpc({action:'diskConnect',url:input.value});if(id!==loadId)return;current=null;await load();}
   catch(e){if(id===loadId)status.textContent=e.message;}
   finally{if(id===loadId)pending=submit.disabled=false;}
  };
 }
 return async ()=>{
  if(dialog.open)return;
  dialog.showModal();
  status.textContent='Проверяю папку…';content.replaceChildren();
  const id=++loadId;
  try{
   const r=await rpc({action:'diskStatus'});if(id!==loadId)return;
   if(r.connected)await load();else setup();
  }catch(e){if(id===loadId){setup();status.textContent=e.message;}}
 };
}
