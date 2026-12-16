function readingStyle(href){
 const prior=document.querySelector('link[rel=stylesheet][href="'+href+'"]');
 if(prior)return Promise.resolve();
 return new Promise((ok,fail)=>{
  const link=document.createElement('link');link.rel='stylesheet';link.href=href;
  link.onload=ok;link.onerror=()=>{link.remove();fail(Error('Не удалось загрузить оформление.'));};
  document.head.append(link);
 });
}
const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,handler,cls='minor')=>{const b=el('button',text,cls);b.type='button';b.onclick=handler;return b;};
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const kcal=n=>fmt.format(n)+' ккал';
function dialog(title){
 const d=el('dialog',null,'cal-dialog'),p=el('div',null,'panel cal-panel'),h=el('header');
 const h2=el('h2',title);h2.id='cal-title-'+document.querySelectorAll('.cal-dialog').length;
 d.setAttribute('aria-labelledby',h2.id);
 const x=button('×',()=>d.close(),'close');x.setAttribute('aria-label','Закрыть');
 h.append(h2,x);p.append(h);d.append(p);document.body.append(d);
 return {d,p};
}
function field(name,input){const label=el('label',name);label.append(input);return label;}
function numeric(placeholder){
 const input=el('input');input.type='text';input.inputMode='decimal';input.maxLength=9;input.required=true;input.placeholder=placeholder;return input;
}
export function openOwnerSpaces(initData,route,{isOwner=true,scope=""}={}){
 if(!initData)return;
 const space=dialog('Куда зайдём?');
 const choice=el('div',null,'cal-choice');
 const tasks=button('Задачи',()=>space.d.close());
 const diaryButton=button('Отчёт калорий',()=>{space.d.close();main.d.showModal();void load();},'primary');
 let notes;
 async function openNotes(){
  if(notesButton.disabled)return;
  notesButton.disabled=true;readingError.textContent='';
  try{
   notes??=Promise.all([import('./important-notes.js?v=1'),readingStyle('./important-notes.css?v=1')])
    .then(([mod])=>mod.createImportantNotes(initData)).catch(e=>{notes=null;throw e;});
   const open=await notes;space.d.close();await open();
  }catch{readingError.textContent='Не удалось открыть заметки. Попробуйте ещё раз.';if(!space.d.open)space.d.showModal();}
  finally{notesButton.disabled=false;}
 }
 const notesButton=button('Важные заметки',()=>void openNotes());
 let reading;
 async function openReading(){
  if(readingButton.disabled)return;
  readingButton.disabled=true;
  const notice=space.p.querySelector('[data-reading-error]');
  notice.textContent='';
  try{
   reading??=Promise.all([import('./reading.js?v=12'),readingStyle('./reading.css?v=53'),readingStyle('./epub-reader.css?v=1')])
    .then(([mod])=>mod.createReading(initData,scope)).catch(e=>{reading=null;throw e;});
   const open=await reading;space.d.close();open();
  }catch{notice.textContent='Не удалось открыть «Саморазвитие». Попробуйте ещё раз.';if(!space.d.open)space.d.showModal();}
  finally{readingButton.disabled=false;}
 }
 const readingButton=button('Саморазвитие',()=>void openReading());
 const readingError=el('p',null,'cal-error');readingError.dataset.readingError='';readingError.setAttribute('role','alert');
 choice.append(tasks,notesButton);if(isOwner)choice.append(diaryButton);choice.append(readingButton);space.p.append(choice,readingError);
 const switcher=document.querySelector('#spaces');
 switcher.hidden=false;switcher.onclick=()=>space.d.showModal();
 if(!isOwner){if(route==='reading')openReading();return;}

 const main=dialog('Отчёт калорий'), body=el('div',null,'cal-content'), error=el('p',null,'cal-error');
 error.setAttribute('role','alert');
 main.p.append(body,error);
 let state=null, pending=false;
 async function call(input){
  const res=await fetch('/api/calories',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({initData,input})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error||'Не удалось открыть отчёт.');
  return data;
 }
 async function load(){
  error.textContent='';body.replaceChildren(el('p','Загружаю отчёт…','cal-muted'));
  try{state=await call({action:'list'});render();}
  catch(e){body.replaceChildren(button('Повторить',load));error.textContent=e.message;}
 }
 function totals(){
  const p=el('div',null,'cal-totals');
  const balance=state.balance===null?'—':state.balance<0?'−'+kcal(-state.balance):state.balance>0?'+'+kcal(state.balance):kcal(0);
  for(const [label,value] of [['Съедено',kcal(state.intake)],['Потрачено',state.expenditure===null?'—':kcal(state.expenditure)],['Баланс',balance]]){
   const tile=el('div');tile.append(el('span',label,'cal-muted'),el('strong',value));p.append(tile);
  }
  return p;
 }
 function render(){
  const date=state.day.split('-').reverse().join('.');
  const info=el('p',date+' · Личный дневник','cal-muted');
  const mealSection=el('section',null,'cal-section');
  mealSection.append(el('h3','Что съели'));
  if(!state.meals.length)mealSection.append(el('p','Блюд пока нет.','cal-muted'));
  for(const row of state.meals){
   const b=button('',()=>editMeal(row),'cal-row');
   b.append(el('span',row.title),el('small',fmt.format(row.grams)+' г · '+kcal(row.kcal)));
   b.setAttribute('aria-label','Изменить блюдо: '+row.title);
   mealSection.append(b);
  }
  mealSection.append(button('＋ Open Food',()=>editMeal(null),'primary'));
  const spending=el('section',null,'cal-section');
  spending.append(el('h3','Расход'));
  if(state.expense){
   const {mode,kcal:value}=state.expense;
   spending.append(el('p',mode==='total'?'Общий расход по устройству: '+kcal(value):'Активный: '+kcal(value)+' · база: 2 000 ккал (оценка)','cal-muted'));
  }else spending.append(el('p','Укажите активный или общий расход за день.','cal-muted'));
  spending.append(button(state.expense?'Изменить расход':'Указать расход',editExpense));
  const end=el('section',null,'cal-section');
  end.append(button('Подвести итог сейчас',showReport,'primary'),el('p',state.shared?'Если не отправить отчёт вручную, в 23:59 МСК он придёт вам и Роме. Рома не видит дневник.':'Если не отправить отчёт вручную, в 23:59 МСК он придёт вам. Рома пока не подключён.','cal-muted'));
  body.replaceChildren(info,totals(),mealSection,spending,end);
 }
 const edit=dialog('Open Food'), editor=el('form',null,'cal-form'), editError=el('p',null,'cal-error');
 editError.setAttribute('role','alert');
 edit.p.append(editor,editError);
 function openEditor(title,fields,submit,remove){
  edit.p.querySelector('h2').textContent=title;
  editError.textContent='';
  const save=el('button','Сохранить','primary');save.type='submit';
  const actions=el('div',null,'cal-actions');actions.append(save);
  if(remove)actions.append(button('Удалить',e=>{
   const b=e.currentTarget;
   if(b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='Подтвердить удаление';return;}
   void update(remove(),b);
  }));
  editor.replaceChildren(...fields,actions);
  editor.onsubmit=e=>{e.preventDefault();void update(submit(),save);};edit.d.showModal();
 }
 async function update(input,control){
  if(pending)return;
  pending=control.disabled=true;
  editError.textContent='';
  try{state=await call({...input,day:state.day,rev:state.rev});edit.d.close();render();}
  catch(e){editError.textContent=e.message;}
  finally{pending=control.disabled=false;}
 }
 function editMeal(row){
  const name=el('input');name.required=true;name.maxLength=90;name.placeholder='Например, гречка и курица';name.value=row?.title??'';
  const grams=numeric('250'), energy=numeric('420');
  grams.value=row?.grams??'';energy.value=row?.kcal??'';
  openEditor(row?'Изменить блюдо':'Open Food',[
   field('Название блюда',name),field('Вес, г',grams),field('Калории за всю порцию, ккал',energy),
   el('p','Калорийность вы рассчитываете отдельно. Здесь укажите готовое число за порцию.','cal-muted')
  ],()=>({action:'saveMeal',id:row?.id,title:name.value,grams:grams.value,kcal:energy.value}),row?()=>({action:'deleteMeal',id:row.id}):null);
 }
 function editExpense(){
  const mode=el('select');
  for(const [value,title] of [['active','Только активный расход'],['total','Общий расход по устройству']]){const o=el('option',title);o.value=value;mode.append(o);}
  mode.value=state.expense?.mode??'active';
  const value=numeric('0');value.value=state.expense?.kcal??'';
  const hint=el('p',null,'cal-muted');
  function explain(){hint.textContent=mode.value==='active'?'Олег добавит вашу базовую оценку 2 000 ккал. Если активного расхода не было, впишите 0.':'Олег возьмёт общий расход без прибавления 2 000 ккал.';}mode.onchange=explain;explain();
  openEditor('Расход за день',[field('Что указано на устройстве?',mode),field('Расход, ккал',value),hint],()=>({action:'expense',mode:mode.value,kcal:value.value}));
 }
 const report=dialog('Итог дня');
 const reportBody=el('div',null,'cal-content');report.p.append(reportBody);
 function showReport(){
  const heading=el('p',state.shared?'Получатели: вы и Рома.':'Получатель: вы.','cal-muted');
  const text=el('p',state.preview,'cal-preview'), outcome=el('p',null,'cal-muted');outcome.setAttribute('role','status');
  const send=button('Отправить сейчас',async()=>{
   if(pending)return;
   pending=send.disabled=true;outcome.textContent='Отправляю…';let keepDisabled=false;
   try{
    const next=await call({action:'send',day:state.day,rev:state.rev});state=next;
    const r=next.result;
    outcome.textContent=r.failed?'Не всем получателям удалось отправить отчёт.':r.sent?'Отчёт отправлен. Автоматического повтора в 23:59 МСК не будет.':'Этот вариант уже отправлялся.';
    keepDisabled=!r.failed;
   }catch(e){outcome.textContent=e.message;}
   finally{pending=false;send.disabled=keepDisabled;}
  },'primary');
  send.disabled=!state.complete;
  if(!state.complete)outcome.textContent='Для отправки заполните блюда и расход.';
  reportBody.replaceChildren(heading,text,send,outcome);
  report.d.showModal();
 }
 if(route==='choose')space.d.showModal();
 else if(route==='calories'){main.d.showModal();void load();}
 else if(route==='reading')openReading();
}
