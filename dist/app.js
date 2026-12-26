import {goalCard} from './goals.js?v=34';
import {openOwnerSpaces} from './calories.js?v=62';
import {cats,themes,profileState,changePreference,userCategories,sortCategory,levels,repeats,local,taskFields,newTask,finishTask,removeCompleted,removeTaskBatch,taskSections,canRemoveInSection,finishedLate,upcomingDays,isLate,laterTasks,updateTask,parseLocal,ruleFor,weekdayNames,scheduledDue} from './core.js?v=34';
const $=s=>document.querySelector(s), root=$('#content'), editor=$('#editor'), form=$('#form');
const deleteDialog=$('#deleteDialog');
const foldedDays=new Set();
let delegation=null, delegationRequest=0;
let deleting=null;
const tg=window.Telegram?.WebApp, demo=new URLSearchParams(location.search).get('demo')==='1'&&!tg?.initData;
const firstProfile=call({action:'list'});
void firstProfile.catch(()=>{});
const smallDate=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
const fullDate=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',weekday:'long',day:'numeric',month:'long'});
const key='secretary-demo-v1';
let state={items:[],now:Date.now()}, active='today', group=null, editing=null, nonce='', loading=false, laterOpen=false, formMode='task', draftId=null;
const mk=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=txt;return x;};
const btn=(txt,fn,cls)=>{const b=mk('button',cls,txt);b.type='button';b.onclick=fn;return b;};
function options(id,map){const m=$(id);for(const [k,v] of Object.entries(map)){const o=mk('option',null,v);o.value=k;m.append(o);}}
options('#ruleWeek',Object.fromEntries([1,2,3,4,5,6,0].map((n,i)=>['day'+i,weekdayNames[n]])));
for(const o of $('#ruleWeek').options)if(o.value)o.value=String(([1,2,3,4,5,6,0])[+o.value.slice(3)]);
options('#ruleMonth',Object.fromEntries(Array.from({length:31},(_,i)=>[String(i+1),String(i+1)])));
options('#category',cats);options('#theme',themes);options('#tourTheme',themes);options('#priority',levels);options('#repeat',repeats);
function preview(input){
 const list=JSON.parse(localStorage.getItem(key)||'[]'), now=Date.now();
 const stored=JSON.parse(localStorage.getItem(key+'-prefs')||'{}');
 const prefs={...stored,items:list};
 if(changePreference(prefs,input)){
  const {items,...settings}=prefs;localStorage.setItem(key+'-prefs',JSON.stringify(settings));
  return profileState(prefs,now);
 }
 if(input.action==='create'){
  if(!list.some(t=>t.id===input.nonce))list.push(newTask(taskFields(input.task,userCategories(prefs),now),input.nonce,now));
 }else if(input.action==='edit'){
  const t=list.find(t=>t.id===input.id);if(!t||t.done||t.occ!==input.occ||t.rev!==input.rev)throw Error('Задача изменилась.');
  const f=taskFields(input.task,userCategories(prefs),now,t);
  updateTask(t,f,now);
 }else if(input.action==='reschedule'){
  const t=list.find(t=>t.id===input.id), due=parseLocal(input.due);
  if(!t||t.done||t.occ!==input.occ||t.rev!==input.rev)throw Error('Задача изменилась.');
  if(!due||due<=now)throw Error('Выберите будущие дату и время.');
  updateTask(t,{due},now);
 }else if(input.action==='done'){
  if(!finishTask(list,input.id,input.occ,now))throw Error('Задача изменилась.');
 }else if(input.action==='deleteTaskBatch'){
  removeTaskBatch(list,input.section,input.refs,now);
 }else if(input.action==='deleteCompleted'){
  if(!removeCompleted(list,input.id))throw Error('Можно удалить только завершённую задачу.');
 }
 localStorage.setItem(key,JSON.stringify(list));return profileState(prefs,now);
}
function call(input){
 if(demo)return Promise.resolve().then(()=>preview(input));
 if(!tg?.initData||typeof tg.Serverless?.call!=='function')return Promise.reject(Error('Откройте мини-приложение из бота в Telegram. Если Telegram давно не обновлялся, обновите его.'));
 return new Promise((ok,err)=>tg.Serverless.call('tasks',input,(e,data)=>e?err(Error(typeof e==='string'?e:e.message||'Запрос не прошёл.')):ok(data)));
}
function message(s,cls='empty'){root.replaceChildren(mk('p',cls,s));}
function card(d,dayGroup=false){
 const late=isLate(d,state.now), closedLate=finishedLate(d);
 const x=mk('div','row'+(late?' openlate':'')+(d.delegated?' delegated-card':'')), b=d.done||d.delegated?mk('div','task'):btn('',()=>openForm(d),'task');
 b.append(mk('strong',null,d.title));
 const info=mk('div','meta');
 const [datePart,timePart]=d.due?local(d.due).split('T'):[];
 const date=d.due?((dayGroup||datePart===local(state.now).slice(0,10))?timePart:datePart.split('-').reverse().join('.')+' · '+timePart):(d.done?'Дедлайн не назначен':'Назначить дедлайн');
 if(d.delegated)info.append(mk('span','delegate-label','Просьба'));
 else info.append(mk('span','prio '+d.priority,levels[d.priority]),mk('span',null,(state.categories??cats)[d.category]));
 info.append(mk('span',null,date));
 if(d.repeat!=='none')info.append(mk('span',null,repeats[d.repeat]));
 if(late)info.append(mk('span','late','🚨 Просрочка'));
 if(d.lastMissedDue!=null)info.append(mk('span','late moved-note','Перенесена после дедлайна'));
 if(d.done)info.append(mk('span','done-tag',closedLate?'Выполнено с опозданием':'Выполнено'));
 b.append(info);x.append(b);
 if(!d.done){const c=btn('✓',()=>mark(d,c),'check');c.setAttribute('aria-label','Выполнено: '+d.title);x.append(c);}
 else if(!d.delegated){const del=btn('Удалить',()=>askDelete(d),'archive-delete minor');del.setAttribute('aria-label','Удалить: '+d.title);x.append(del);}
 return x;
}
function list(name,items,empty){
 if(name)root.append(mk('h2',null,name));
 if(!items.length){root.append(mk('p','empty',empty));return;}
 root.append(...items.map(d=>card(d)));
}
function dayBucket(label,day,extraClass=''){
 const box=mk('details','near-day'+(extraClass?' '+extraClass:''));box.dataset.day=day.date;
 const head=mk('summary','near-day-head'), caption=mk('span','near-day-caption');
 const title=mk('span','near-day-title',label);
 const stamp=mk('time',null,smallDate.format(new Date(day.date+'T12:00:00Z')));
 stamp.dateTime=day.date;caption.append(title,stamp);
 const count=mk('span','near-count',String(day.items.length)), chevron=mk('span','near-chevron');
 chevron.setAttribute('aria-hidden','true');
 const n=day.items.length, noun=n%100>=11&&n%100<=14?'задач':n%10===1?'задача':n%10>=2&&n%10<=4?'задачи':'задач';
 head.setAttribute('aria-label',label+', '+stamp.textContent+', '+n+' '+noun);
 head.append(caption,count,chevron);box.append(head);
 const content=mk('div','near-day-body');
 if(n)content.append(...day.items.map(d=>card(d,true)));
 else content.append(mk('p','near-empty','Нет задач'));
 box.append(content);
 box.open=!foldedDays.has(day.date);
 box.addEventListener('toggle',()=>{if(box.isConnected){if(box.open)foldedDays.delete(day.date);else foldedDays.add(day.date);}});
 return box;
}
function categoryRow(caption,count,selected,select){
 const b=btn('',select,selected?'selected':'');b.setAttribute('aria-pressed',String(selected));
 const glyph=mk('span','category-glyph');glyph.setAttribute('aria-hidden','true');
 const arrow=mk('span','category-arrow');arrow.setAttribute('aria-hidden','true');
 b.append(glyph,mk('span','category-title',caption),mk('small','category-count',count+' открыто'),arrow);return b;
}
function render(){
 const canViewDelegation=state.canDelegate||state.groupMember;
 if(active==='delegation'&&!canViewDelegation)active='today';
 const delegating=active==='delegation';
 $('footer').hidden=delegating&&!state.canDelegate;
 const addLabel=delegating?'Новая просьба':'Новая задача';
 $('#add .add-label').textContent=addLabel;
 $('#add').setAttribute('aria-label',addLabel);
 $('#add').disabled=delegating&&!delegation?.people?.length;
 root.closest('main').dataset.view=active;
 $('#delegateOpen').hidden=!canViewDelegation;
 document.documentElement.dataset.theme=state.theme??'neutral';
 $('#category').replaceChildren();options('#category',state.categories??cats);
 const friendly=fullDate.format(state.now);
 $('#day').textContent=friendly.toUpperCase();
 $('#heading').textContent={today:'Ближайшие',categories:'Категории',done:'Готово',late:'Просрочено',delegation:'Просьбы'}[active];
 const all=state.items??[];
 const score={red:0,yellow:1,green:2};
 const run=all.filter(d=>!d.done).sort((a,b)=>score[a.priority]-score[b.priority]||(a.due??Infinity)-(b.due??Infinity)||a.created-b.created);
 const near=upcomingDays(run,state.now);
 const missing=run.filter(d=>!d.due);
 const {done,late:overdue}=taskSections(all,state.now);
 $('#subtitle').textContent={today:'Сегодня, завтра и послезавтра.',categories:'Откройте нужное направление.',done:'Все выполненные задачи, в том числе закрытые с опозданием.',late:'Только открытые задачи, срок которых прошёл.',delegation:state.canDelegate?'Здесь только открытые просьбы.':'Просьбы к вам.'}[active];
 for(const b of document.querySelectorAll('#nav button'))b.setAttribute('aria-pressed',String(b.dataset.view===active));
 root.replaceChildren();
 if(delegating){renderDelegation();return;}
 if(active==='today'){
  const labels=['Сегодня','Завтра','Послезавтра'];
  root.append(...near.map((d,i)=>dayBucket(labels[i],d,i===0?'near-current':'')));
  const later=laterTasks(run,state.now);
  if(later.length){
   const fold=mk('details','later-tasks'), summary=mk('summary',null,'Позже');
   summary.append(mk('span','near-count',later.length));
   fold.open=laterOpen;fold.ontoggle=()=>{if(fold.isConnected)laterOpen=fold.open;};
   fold.append(summary,...later.map(d=>card(d)));root.append(fold);
  }
  if(missing.length)list('Назначить дедлайн',missing,'');
 }

 if(active==='done'){
  bulkButton('done',done);
  const personal=done.filter(d=>d.category!=='shots'), shots=done.filter(d=>d.category==='shots');
  list('Выполнено',personal,'Пока нет выполненных задач.');
  if(shots.length)list((state.categories??cats).shots,shots,'');
 }
 if(active==='late'){bulkButton('late',overdue);list(null,overdue,'Нет просроченных задач.');}
 if(active==='categories'){
  const catsEl=mk('div','cats');
  for(const [id,caption] of Object.entries(state.categories??cats)){
   const select=()=>{group=id;render();root.querySelector('.cats .selected')?.focus();};
   catsEl.append(categoryRow(caption,run.filter(d=>d.category===id).length,group===id,select));
  }
  root.append(catsEl);
  if(group){
   root.append(mk('h2',null,(state.categories??cats)[group]),btn('＋ Добавить в категорию',()=>openForm(null,group),'minor'));
   const category=group;
   root.append(goalCard(category,(state.categories??cats)[category],state.goals?.[category],async input=>{
    if(loading)throw Error('Дождитесь сохранения предыдущего изменения.');
    loading=true;
    try{state=await call(input);render();}finally{loading=false;}
   }));
   const wrap=mk('label','category-sort','Сортировать');
   const select=mk('select');select.setAttribute('aria-label','Сортировка задач в категории');
   for(const [value,title] of [['deadline','По дедлайну'],['priority','По важности']]){
    const o=mk('option',null,title);o.value=value;select.append(o);
   }
   select.value=state.categorySort??'deadline';
   const err=mk('p','error');err.setAttribute('role','status');
   select.onchange=async()=>{
    const old=state.categorySort??'deadline';
    if(loading){select.value=old;return;}
    select.disabled=loading=true;
    try{state=await call({action:'setCategorySort',sort:select.value});const restore=document.activeElement===select||document.activeElement===document.body;render();if(restore)root.querySelector('.category-sort select')?.focus();}
    catch(e){select.value=old;err.textContent=e.message;}
    finally{loading=false;select.disabled=false;}
   };
   wrap.append(select);root.append(wrap,err);
   list(null,sortCategory(run.filter(d=>d.category===group),state.categorySort),'Здесь пока нет задач.');
  }
 }
}
async function mark(d,b){
 if(loading)return;
 loading=b.disabled=true;
 try{state=await call({action:'done',id:d.id,occ:d.occ});render();}
 catch(e){b.disabled=false;const p=mk('p','error',e.message);b.parentElement.after(p);}
 finally{loading=false;}
}
function bulkButton(section,items){
 const eligible=items.filter(t=>canRemoveInSection(t,section,state.now));
 if(!eligible.length)return;
 const label=section==='done'?'Удалить все выполненные':'Удалить все просроченные';
 const b=btn(label+' ('+eligible.length+')',()=>askBulkDelete(section,eligible),'minor bulk-delete');
 root.append(b);
 if(eligible.length!==items.length)root.append(mk('p','meta','Просьбы других участников не удаляются этой кнопкой.'));
}
function askBulkDelete(section,items){
 if(deleteDialog.open||loading)return;
 deleting={section,refs:items.map(({id,occ,rev})=>({id,occ,rev}))};
 $('#deleteTitle').textContent=section==='done'?'Удалить все выполненные?':'Удалить все просроченные?';
 $('#deleteTaskName').textContent='Количество задач: '+items.length;
 $('#deleteTaskNote').hidden=false;
 $('#deleteTaskNote').textContent='Удаление необратимо. '+(section==='late'?'Напоминания прекратятся. Повторяющиеся задачи из этого списка также будут удалены вместе с расписанием.':'Открытые задачи и будущие повторы останутся.');
 $('#deleteError').textContent='';
 deleteDialog.showModal();
}
function askDelete(t,delegated=false){
 if(deleteDialog.open||loading)return;
 deleting={...t,delegated};
 $('#deleteTitle').textContent=delegated?'Удалить просьбу?':'Удалить завершённую задачу?';
 $('#deleteTaskNote').hidden=!delegated;
 $('#deleteTaskNote').textContent=delegated?(t.done?'Просьба исчезнет из истории у вас и получателя.':'Просьба исчезнет у вас и получателя. Напоминания прекратятся.'):'';
 $('#deleteTaskName').textContent=t.title;
 $('#deleteError').textContent='';
 deleteDialog.showModal();
}
$('#keepTask').onclick=()=>deleteDialog.close();
deleteDialog.addEventListener('cancel',e=>{if(loading)e.preventDefault();});
$('#deleteTask').onclick=async()=>{
 if(!deleting||loading)return;
 loading=true;
 $('#deleteTask').disabled=$('#keepTask').disabled=true;
 try{
  if(deleting.delegated){
   await call({action:'delegateDelete',...delegateRef(deleting)});
   deleteDialog.close();
   void refreshDelegation();
   notice('Просьба удалена.');
   return;
  }
  state=await call(deleting.section?{action:'deleteTaskBatch',section:deleting.section,refs:deleting.refs}:{action:'deleteCompleted',id:deleting.id});
  deleteDialog.close();
  render();
 }catch(e){$('#deleteError').textContent=e.message;}
 finally{loading=false;$('#deleteTask').disabled=$('#keepTask').disabled=false;}
};
const delegateRef=({assignee,id,occ,rev,done})=>({assignee,id,occ,rev,done});
const delegateMode=()=>formMode==='delegate'||formMode==='delegateEdit';
const readRule=()=>({time:$('#ruleTime').value,weekday:$('#ruleWeek').value,monthDay:$('#ruleMonth').value});
function refreshRule(){
 const repeat=$('#repeat').value, moving=formMode==='move', repeating=!moving&&repeat!=='none';
 $('#dueField').hidden=repeating;$('#due').disabled=repeating;$('#due').required=moving||delegateMode();
 $('#ruleFields').hidden=!repeating;$('#ruleTime').disabled=!repeating;$('#ruleTime').required=repeating;
 $('#ruleWeekField').hidden=!repeating||repeat!=='weekly';$('#ruleWeek').disabled=$('#ruleWeekField').hidden;$('#ruleWeek').required=!$('#ruleWeek').disabled;
 $('#ruleMonthField').hidden=!repeating||repeat!=='monthly';$('#ruleMonth').disabled=$('#ruleMonthField').hidden;$('#ruleMonth').required=!$('#ruleMonth').disabled;
 $('#clear').hidden=moving||repeating||delegateMode();
 if(repeating){
  let due=null;
  try{
   const rule=readRule(), original=ruleFor(editing);
   const same=editing?.repeat===repeat&&rule.time===original?.time&&(repeat!=='weekly'||String(original.weekday)===rule.weekday)&&(repeat!=='monthly'||String(original.monthDay)===rule.monthDay);
   if(same)due=editing.due;
   else if(rule.time&&(repeat!=='weekly'||rule.weekday!=='')&&(repeat!=='monthly'||rule.monthDay!==''))
    due=scheduledDue(repeat,{time:rule.time,weekday:Number(rule.weekday),monthDay:Number(rule.monthDay)},state.now);
  }catch{}
  const format=due?new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Moscow',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(due):null;
  $('#ruleHint').textContent=format?'Ближайший срок: '+format+(repeat==='monthly'?' · если такого числа нет, в последний день месяца.':''):'Ближайшую дату «Олег» рассчитает сам.';
 }
}
for(const id of ['#ruleTime','#ruleWeek','#ruleMonth'])$(id).onchange=refreshRule;
$('#repeat').onchange=()=>{
 if(!$('#ruleTime').value&&$('#due').value)$('#ruleTime').value=$('#due').value.slice(11);
 refreshRule();
};
function openForm(d=null,c=null,mode='task',draft=null){
 if(loading||editor.open)return;
 editing=d;formMode=mode;draftId=draft;
 nonce=globalThis.crypto?.randomUUID?.()??'demo-'+Date.now()+'-'+Math.random().toString(32).slice(2);
 const moving=mode==='move', assigning=mode==='delegate', delegateEdit=mode==='delegateEdit';
 $('#delegatePerson').hidden=!assigning;$('#delegateRecipient').disabled=!assigning;$('#delegateRecipient').required=assigning;
 $('#editingDelegate').hidden=!delegateEdit;$('#editingDelegate').textContent=delegateEdit?'Исполнитель: '+d.name:'';
 for(const el of form.querySelectorAll('[data-full-field]'))el.hidden=moving;
 form.querySelector('#category').closest('.cols').hidden=moving||delegateMode();
 $('#category').disabled=$('#priority').disabled=moving||delegateMode();
 $('#moveTaskName').hidden=!moving;$('#moveTaskName').textContent=moving?d.title:'';
 $('#due').required=moving||delegateMode();
 if(moving)$('#due').min=local(state.now+60000);
 else $('#due').removeAttribute('min');
 $('#save').textContent=moving?'Перенести':mode==='draft'?'Сохранить задачу':'Сохранить';
 $('#error').textContent='';$('#editorTitle').textContent=moving?'Перенести дедлайн':mode==='draft'?'Исправить черновик':assigning?'Новая просьба':delegateEdit?'Изменить просьбу':d?'Изменить задачу':'Новая задача';
 $('#title').value=d?.title??'';$('#category').value=d?.category??c??group??'personal';
 $('#priority').value=d?.priority??'green';$('#due').value=d?.due?local(d.due):'';$('#repeat').value=d?.repeat??'none';
 const rule=ruleFor(d);
 $('#ruleTime').value=rule?.time??(d?.due?local(d.due).slice(11):'');
 $('#ruleWeek').value=rule?.weekday!=null?String(rule.weekday):'';
 $('#ruleMonth').value=rule?.monthDay!=null?String(rule.monthDay):'';
 refreshRule();editor.showModal();
 if(moving)$('#due').focus();
}
form.onsubmit=async e=>{
 e.preventDefault();if(loading)return;loading=true;$('#save').disabled=true;$('#error').textContent='';
 try{
  const task={title:$('#title').value,category:$('#category').value,priority:$('#priority').value,repeat:$('#repeat').value,due:$('#due').value};
  if(formMode!=='move'&&task.repeat!=='none'){task.rule=readRule();delete task.due;}
  if(formMode==='delegateEdit'){
   await call({action:'delegateEdit',...delegateRef(editing),task});
   editor.close();void refreshDelegation();notice('Просьба изменена.');
   return;
  }
  if(formMode==='delegate'){
   const r=await call({action:'delegateCreate',assignee:Number($('#delegateRecipient').value),nonce,task});
   editor.close();void refreshDelegation();notice(r.notified?'Просьба отправлена. Telegram принял уведомление.':'Просьба сохранена. Доставка уведомления не подтверждена.');
   return;
  }
  if(formMode!=='move')taskFields(task,state.categories??cats,state.now,formMode==='task'?editing:null);
  const action=formMode==='move'?'reschedule':formMode==='draft'?'saveDraft':editing?'edit':'create';
  state=await call({action,id:draftId??editing?.id,occ:editing?.occ,rev:editing?.rev,nonce,task,due:task.due});editor.close();render();
  if(action==='saveDraft'||action==='reschedule')notice(action==='saveDraft'?'Задача сохранена.':'Срок перенесён.');
 }catch(e){$('#error').textContent=e.message;}finally{loading=false;$('#save').disabled=false;}
};
$('.close').onclick=()=>{if(!loading)editor.close();};
editor.addEventListener('cancel',e=>{if(loading)e.preventDefault();});
$('#clear').onclick=()=>{$('#due').value='';$('#repeat').value='none';refreshRule();};
$('#add').onclick=()=>{
 if(active==='delegation'){
  if(!state.canDelegate||!delegation?.people?.length)return;
  $('#delegateRecipient').replaceChildren();options('#delegateRecipient',Object.fromEntries(delegation.people.map(p=>[p.id,p.name])));
  return openForm(null,'personal','delegate');
 }
 openForm(null,active==='categories'?group:null);
};
for(const b of document.querySelectorAll('#nav button'))b.onclick=()=>{
 const next=b.dataset.view;if(next==='delegation'&&!state.canDelegate&&!state.groupMember)return;
 active=next;
 if(next==='delegation'&&state.canDelegate)void refreshDelegation();else render();
};
function renderDelegation(){
 if(!state.canDelegate){
  const mine=(state.items??[]).filter(t=>t.delegated===true);
  const activeItems=sortCategory(mine.filter(t=>!t.done)), completed=mine.filter(t=>t.done).sort((a,b)=>b.completed-a.completed);
  list(null,activeItems,'Открытых просьб пока нет.');
  if(completed.length)list('Выполнено',completed,'');
  return;
 }
 if(delegation?.error){root.append(mk('p','error',delegation.error),btn('Повторить',refreshDelegation,'minor'));return;}
 if(!delegation){root.append(mk('p','empty','Загружаю просьбы…'));return;}
 if(!delegation.people.length){root.append(mk('p','empty','Подключённые исполнители пока не настроены.'));return;}
 if(!delegation.items.length){root.append(mk('p','empty','Просьб пока нет. Нажмите «Новая просьба», чтобы отправить первую.'));return;}
 const rows=[...delegation.items].sort((a,b)=>Number(a.done)-Number(b.done)||a.due-b.due);
 for(const item of rows){
  const row=mk('div','row delegated-card'), body=mk('div','task');
  const late=item.due<=state.now&&!item.done||(item.done&&item.completed>item.due);
  body.append(mk('strong',null,item.title),mk('div','meta',item.name+' · '+local(item.due).replace('T',' · ')+' · '+(item.done?(late?'Выполнено с просрочкой':'Выполнено'):late?'Просрочка':'Открыто')));
  const actions=mk('div','delegate-actions');
  if(!item.done){
   const edit=btn('Изменить',()=>openForm(item,null,'delegateEdit'),'minor');
   edit.setAttribute('aria-label','Изменить просьбу: '+item.title);
   actions.append(edit);
  }
  const del=btn('Удалить',()=>askDelete(item,true),'minor');
  del.setAttribute('aria-label','Удалить просьбу: '+item.title);
  actions.append(del);row.append(body,actions);root.append(row);
 }
}
async function refreshDelegation(){
 if(!state.canDelegate||active!=='delegation')return;
 const request=++delegationRequest;
 delegation=null;render();
 try{
  const {people,items}=await call({action:'delegateList'});
  if(request===delegationRequest)delegation={people,items:items.filter(item=>!item.done)};
 }catch(e){if(request===delegationRequest)delegation={error:e.message};}
 if(request===delegationRequest&&active==='delegation')render();
}
const settings=$('#settingsDialog'), tour=$('#tourDialog'), catForm=$('#categoryForm');
let catEdit=null, step=0, tourReplay=false;
function editCategory(id=null){
 catEdit=id;
 $('#categoryName').value=id?(state.categories??cats)[id]:'';
 $('#settingsError').textContent='';
 catForm.hidden=false;$('#newCategory').hidden=true;$('#categoryName').focus();
}
function resetCategory(){catForm.hidden=true;$('#newCategory').hidden=false;catEdit=null;}
function renderSettings(){
 $('#theme').value=state.theme??'neutral';
 $('#categorySettings').replaceChildren(...Object.entries(state.categories??cats).map(([id,name])=>{
  const r=mk('div','category-setting');const b=btn('Изменить',()=>editCategory(id),'minor');
  b.setAttribute('aria-label','Переименовать: '+name);
  r.append(mk('span',null,name),b);return r;
 }));
}
async function preference(input){
 if(loading)return false;
 loading=true;
 try{state=await call(input);render();renderSettings();return true;}
 catch(e){(tour.open?$('#tourError'):$('#settingsError')).textContent=e.message;return false;}
 finally{loading=false;}
}
$('#settings').onclick=()=>{if(loading)return;resetCategory();$('#settingsError').textContent='';renderSettings();settings.showModal();};
$('#settingsClose').onclick=()=>{if(!loading)settings.close();};
settings.addEventListener('cancel',e=>{if(loading)e.preventDefault();});
$('#newCategory').onclick=()=>editCategory();
$('#cancelCategory').onclick=resetCategory;
catForm.onsubmit=async e=>{e.preventDefault();$('#settingsError').textContent=$('#tourError').textContent='';if(await preference({action:'saveCategory',id:catEdit,name:$('#categoryName').value}))resetCategory();};
$('#theme').onchange=async e=>{
 const value=e.target.value;e.target.disabled=true;$('#settingsError').textContent='';
 try{if(!await preference({action:'setTheme',theme:value})) e.target.value=state.theme??'neutral';}
 finally{e.target.disabled=false;}
};
const slides=[
 {title:'Привет, я Олег',paragraphs:['Помогаю структурировать время: разбиваю дела по категориям и показываю, чем заняться сегодня.','О сроках напоминаю в Telegram.', 'Церемониться с вами не буду. К вашим задачам отношусь так, будто от них зависят наши жизни. Того же требую и от вас.', 'Выберите тему: «Светлая», «Тёмная» или «Аркада». Можно оставить светлую.']},
 {title:'Что в разделе «Ближайшие»',paragraphs:['Здесь задачи на сегодня, завтра и послезавтра. Нажмите на любую, чтобы изменить срок. Задачи без даты остаются в блоке «Назначить дедлайн».','В «Готово» хранятся все выполненные задачи. В «Просрочено» видны только открытые задачи, срок которых прошёл. В обоих разделах личные задачи можно удалить списком после подтверждения.']},
 {title:'Разложите дела по категориям',paragraphs:['Категории идут списком. Нажмите на строку, чтобы увидеть дела и сколько из них ещё открыто. Для начала подойдут «Личное», «Работа» и «Досуг».','Категорию можно добавить или переименовать прямо здесь. При переименовании её задачи останутся на месте.']},
 {title:'Как добавить и закрыть задачу',paragraphs:['Нажмите «Новая задача». Впишите дело, выберите категорию и важность, добавьте дедлайн, если он известен.','Можно написать задачу боту в личку: он покажет, что понял, а вы подтвердите. Когда закончите, нажмите «Выполнено» в приложении или в сообщении от бота.']},
 {title:'Цвета и просрочка',levels:[
  ['green','Простая','Простые, несрочные задачи, которые всё равно нужно сделать.'],
  ['yellow','Важная','Важные задачи, но запас времени ещё есть.'],
  ['red','Паническая','Очень важные задачи без запаса времени. Откладывать нельзя.'],
  ['late','Просрочка','Любая просроченная задача, независимо от цвета. Бот напоминает каждый час, кроме тихих часов, пока вы не отметите её выполненной.']
 ]}
];
const controls=$('#categoryControls');
let welcomePreview=false;
function tourSample(){
 if(![1,2,3,4].includes(step))return null;
 const box=mk('section','tour-sample');
 box.setAttribute('aria-label','Пример интерфейса');
 box.append(mk('p','kicker','КАК ЭТО ВЫГЛЯДИТ'));
 const detail=mk('div','tour-sample-detail');
 detail.setAttribute('aria-live','polite');
 const row=(title,status,text)=>{
  const el=mk('div','row'+(status==='late'?' openlate':''));
  const info=mk('div','task');
  const meta=mk('div','meta');
  if(status)meta.append(mk('span',status==='late'?'late':status==='done'?'done-tag':'prio '+status,status==='late'?'🚨 Просрочка':status==='done'?'Выполнено':levels[status]));
  if(text)meta.append(mk('span',null,text));
  info.append(mk('strong',null,title),meta);el.append(info);return el;
 };
 if(step===1||step===2){
  const nav=mk('nav','tour-tabs');
  nav.setAttribute('aria-label','Попробуйте переключить раздел');
  const views={
   today:['Ближайшие','Позвонить поставщику','green','Сегодня · 16:00'],
   categories:['Категории','Работа',null,'2 открытые задачи'],
   done:['Готово','Отправить макет','done','Закрыта вовремя'],
   late:['Просрочено','Обновить прайс','late','Срок прошёл']
  };
  const show=id=>{
   for(const node of nav.children)node.setAttribute('aria-pressed',String(node.dataset.sample===id));
   if(id==='categories'){
    const list=mk('div','cats'), sample=mk('div','tour-sample-detail');
    const examples=[
     ['Личное','Сверить список покупок','green'],
     ['Работа','Подготовить прайс','yellow'],
     ['Досуг','Выбрать фильм','green']
    ];
    const choose=index=>{
     Array.from(list.children).forEach((el,i)=>{el.setAttribute('aria-pressed',String(i===index));el.classList.toggle('selected',i===index);});
     sample.replaceChildren(row(examples[index][1],examples[index][2],'Пример открытой задачи'));
    };
    examples.forEach(([name],i)=>list.append(categoryRow(name,1,false,()=>choose(i))));
    detail.replaceChildren(list,sample);choose(0);return;
   }
   detail.replaceChildren(row(...views[id].slice(1)));
   if(id==='today')detail.append(row('Сверить список покупок','yellow','Завтра · 14:00'),mk('p','tour-note','Послезавтра · нет задач'),mk('p','tour-note','Назначить дедлайн · задачи без срока'));
  };
  for(const [id,[label]] of Object.entries(views)){
   const tab=btn(label,()=>show(id));tab.dataset.sample=id;nav.append(tab);
  }
  box.append(nav,detail);show(step===1?'today':'categories');
 }else if(step===3){
  const add=$('#add').cloneNode(true);
  add.removeAttribute('id');add.classList.add('tour-add');
  add.setAttribute('aria-label','Показать пример: Новая задача');
  add.setAttribute('aria-expanded','false');
  add.setAttribute('aria-controls','tourSampleDetails');detail.id='tourSampleDetails';
  const example=row('Сверить список покупок','green','Личное · 18:00');
  const finish=btn('✓',()=>{
   example.replaceWith(row('Сверить список покупок','done','Теперь в разделе «Готово»'));
   detail.lastElementChild.setAttribute('tabindex','-1');detail.lastElementChild.focus();
  },'check');
  finish.setAttribute('aria-label','Отметить учебную задачу выполненной');
  example.append(finish);
  detail.append(mk('p','tour-note','Новая задача → название, категория, важность и дедлайн'),example);
  detail.hidden=true;
  add.onclick=()=>{detail.hidden=!detail.hidden;add.setAttribute('aria-expanded',String(!detail.hidden));};
  box.append(add,detail,mk('p','tour-note','Попробуйте кнопку. Пример не сохранится в ваших задачах.'));
 }else{
  box.append(row('Сверить поставку','late','Срок прошёл'));
 }
 return box;
}
function renderTour(){
 const slide=slides[step];
 $('#tourStep').textContent='ЗНАКОМСТВО · '+(step+1)+' / '+slides.length;
 $('#tourTitle').textContent=slide.title;
 const body=$('#tourBody');
 const text=(slide.paragraphs??[]).map(x=>mk('p',null,x));
 const priorities=(slide.levels??[]).map(([type,name,desc])=>{
  const item=mk('section','tour-priority');
  item.append(mk('strong','prio '+type,name),mk('p',null,desc));return item;
 });
 const sample=tourSample();
 body.replaceChildren(...(sample?[sample]:[]),...text,...priorities);
 $('#welcomeTheme').hidden=step!==0;
 if(step===2){$('#tourCategories').append(controls);renderSettings();}
 else {$('#settingsCategories').append(controls);resetCategory();}
 document.documentElement.toggleAttribute('data-welcome',step===0&&!welcomePreview);
 $('#tourBack').hidden=step===0;
 $('#tourNext').textContent=step===slides.length-1?'Готово':'Дальше';
}
function openTour(replay=false){
 step=0;tourReplay=replay;welcomePreview=false;
 $('#tourTheme').value=state.theme??'neutral';
 $('#tourError').textContent='';renderTour();tour.showModal();
}
async function closeTour(){
 if(loading)return;
 if(tourReplay||await preference({action:'finishTutorial'}))tour.close();
}
tour.addEventListener('close',()=>{
 document.documentElement.removeAttribute('data-welcome');
 $('#settingsCategories').append(controls);resetCategory();renderSettings();
});
$('#tourTheme').onchange=async e=>{
 const el=e.currentTarget, value=el.value;
 el.disabled=true;$('#tourError').textContent='';
 try{if(await preference({action:'setTheme',theme:value})){
  welcomePreview=true;document.documentElement.removeAttribute('data-welcome');
 }else el.value=state.theme??'neutral';}
 finally{el.disabled=false;}
};
$('#tourSkip').onclick=closeTour;
function changeStep(next){step=next;tour.scrollTop=0;$('#tourError').textContent='';renderTour();$('#tourTitle').setAttribute('tabindex','-1');$('#tourTitle').focus();}
$('#tourBack').onclick=()=>{if(!loading&&step>0)changeStep(step-1);};
$('#tourNext').onclick=()=>{if(loading)return;if(step===slides.length-1)void closeTour();else changeStep(step+1);};
tour.addEventListener('cancel',e=>{e.preventDefault();void closeTour();});
$('#showTutorial').onclick=()=>{settings.close();openTour(true);};
let metrics=null, dismissedWeek=null, pendingNotice=false, showNotice=false;
const pulse=$('#pulseDialog');
function dismissed(week){
 try{return localStorage.getItem('oleg-pulse-dismissed')===week||dismissedWeek===week;}
 catch{return dismissedWeek===week;}
}
function showMetrics(){
 $('#metricsSettings').hidden=!metrics;
 $('#weeklyPulse').hidden=!metrics||metrics.answered||dismissed(metrics.week);

}
async function loadMetrics(){
 if(!state.groupMember||demo)return;
 try{metrics=await call({action:'metricsStatus'});showMetrics();showNotice=!metrics.noticeSeen;paintMetricsNotice();}catch{/* Task UI is independent. */}
}
function paintMetricsNotice(){
 if(!showNotice||tour.open)return;
 $('#metricsNotice').hidden=false;
 if(pendingNotice)return;
 pendingNotice=true;
 // Let the browser paint the disclosure before recording the first visit.
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  void call({action:'metricsNotice'}).catch(()=>{pendingNotice=false;});
 }));
}
tour.addEventListener('close',paintMetricsNotice);
$('#dismissMetricsNotice').onclick=()=>{
 showNotice=false;$('#metricsNotice').hidden=true;
};
$('#openWeeklyPulse').onclick=()=>{if(metrics&&!pulse.open){$('#pulseError').textContent='';pulse.showModal();}};
$('#dismissWeeklyPulse').onclick=()=>{
 if(!metrics)return;
 dismissedWeek=metrics.week;
 try{localStorage.setItem('oleg-pulse-dismissed',dismissedWeek);}catch{}
 showMetrics();
};
$('#pulseClose').onclick=()=>pulse.close();
$('#pulseForm').onsubmit=async e=>{
 e.preventDefault();const send=$('#pulseSend');
 if(send.disabled||!metrics)return;
 send.disabled=true;$('#pulseError').textContent='';
 try{
  await call({action:'metricsFeedback',rating:Number($('#pulseRating').value),topic:$('#pulseTopic').value});
  metrics.answered=true;showMetrics();pulse.close();
 }catch(e){$('#pulseError').textContent=e.message;}
 finally{send.disabled=false;}
};
function notice(text,kind='ok'){
 const el=$('#taskNotice');el.textContent=text;el.className='deep-notice '+kind;el.hidden=false;
}
async function openStartRoute(route){
 const moving=/^move_(\d{1,16})_(\d{1,16})$/.exec(route??'');
 const draft=/^draft_(\d{1,16})$/.exec(route??'');
 if(moving){
  notice('Быстрый перенос отключён. Чтобы изменить срок, откройте нужную задачу из списка.');
 }else if(draft){
  try{const r=await call({action:'getDraft',id:draft[1]});openForm(r.draft,null,'draft',draft[1]);}
  catch(e){notice(e.message,'error');}
 }
}
tg?.ready?.();tg?.expand?.();
$('#demo').hidden=!demo;
const startRoute=tg?.initDataUnsafe?.start_param??new URLSearchParams(location.search).get('startapp');
if(startRoute==='plan')active='categories';
$('#add').disabled=true;
try{state=await firstProfile;$('#add').disabled=$('#settings').disabled=false;render();if(/^(?:move|draft)_/.test(startRoute??''))await openStartRoute(startRoute);else if(!state.tutorialDone)openTour();if((state.canDelegate||state.groupMember)&&!demo){openOwnerSpaces(tg?.initData,state.canDelegate&&!startRoute&&state.tutorialDone?'choose':['calories','reading'].includes(startRoute)?startRoute:null,{isOwner:state.canDelegate,scope:state.readingScope});}void loadMetrics();}
catch(e){message(e.message,'error');for(const b of document.querySelectorAll('#nav button'))b.disabled=true;}
