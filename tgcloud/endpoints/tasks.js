import { EndpointError, api } from 'sdk';
import { hasAccess } from '../lib/access.js';
import { OWNER } from '../lib/config.js';
import { delegationDirectory } from '../lib/directory.js';
import { read, mutate } from '../lib/storage.js';
import { InputError, taskFields, newTask, finishTask, removeCompleted, removeTaskBatch, updateTask, pendingDraft, profileState, changePreference, userCategories } from '../lib/core.js';

import { appButton, bold, kb, when } from '../lib/messages.js';

export default async function(input,ctx){
 const user=ctx?.initData?.user?.id;
 if(!(await hasAccess(user)))throw new EndpointError('Доступ по приглашению.');
 return tasksForVerifiedAccount(input,user);
}
export async function tasksForVerifiedAccount(input,user){
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.action!=='string')throw new EndpointError('Не удалось прочитать действие. Откройте приложение заново.');
 const now=Date.now(), legacy=user===OWNER;
 if(input?.action==='list'){
  return {...profileState(await read(user),now,legacy),canDelegate:legacy};
 }
 try{
  if(['delegateList','delegateCreate','delegateEdit','delegateDelete'].includes(input.action)){
   if(!legacy)throw new InputError('Действие доступно только владельцу.');
   const people=await delegationDirectory();
   if(input.action==='delegateList'){
    const items=(await Promise.all(people.map(async ({id,name})=>(await read(id)).items
     .filter(t=>t.delegated===true&&!t.done).map(({id:taskId,title,due,done,repeat,rule,occ,rev,completed,lastMissedDue})=>({id:taskId,assignee:id,title,due,done,repeat,rule,occ,rev,completed,lastMissedDue,name}))))).flat();
    return {people,items};
   }
   const person=people.find(p=>p.id===input.assignee);
   if(!person)throw new InputError('Выберите подключённого исполнителя.');
   if(input.action!=='delegateCreate'){
    return await mutate(person.id,d=>{
     const idx=d.items.findIndex(t=>t.delegated===true&&t.id===input.id);
     const item=d.items[idx];
     if(!item||item.occ!==input.occ||item.rev!==input.rev||item.done!==input.done)
      throw new InputError('Просьба изменилась. Обновите список и откройте её заново.');
     if(item.done)throw new InputError('Просьба уже выполнена.');
     if(input.action==='delegateDelete'){
      d.items.splice(idx,1);
      return {deleted:true};
     }
     const f=taskFields({...input.task,category:item.category,priority:item.priority},userCategories(d,false),now,item);
     if(!f.due||(f.due!==item.due&&f.due<=now))throw new InputError('Укажите будущий срок или расписание.');
     updateTask(item,f,now);
     return {saved:true};
    });
   }
   const nonce=typeof input.nonce==='string'?input.nonce:'';
   if(!/^[a-zA-Z0-9-]{12,64}$/.test(nonce))throw new InputError('Повторите сохранение.');
   const f=taskFields({...input.task,category:'personal',priority:'green'},userCategories(null,false),now);
   if(!f.due||f.due<=now)throw new InputError('Укажите будущий срок или расписание.');
   const result=await mutate(person.id,d=>{
    const existing=d.items.find(t=>t.delegated&&t.delegateNonce===nonce);
    if(existing)return {created:false,canNotify:d.enabled};
    if(d.items.filter(t=>!t.done).length>=250)throw new InputError('У исполнителя слишком много открытых задач.');
    d.items.push({...newTask(f,String(++d.seq),now),delegated:true,delegateNonce:nonce});
    return {created:true,canNotify:d.enabled};
   });
   let notified=false;
   if(result.created&&result.canNotify){
    const button=appButton();
    try{await api.sendMessage({chat_id:person.id,parse_mode:'HTML',text:bold('Михаил составил вам просьбу')+'\n\n'+bold(f.title)+'\nСрок: '+when(f.due),...(button?{reply_markup:kb([button])}:{})});notified=true;}
    catch(e){console.error('Delegation notification failed',e?.error_code??'transport');}
   }
   return {saved:true,notified,duplicate:!result.created};
  }
  if(input.action==='getDraft'){
   const draft=pendingDraft(await read(user),input.id,now);
   if(!draft)throw new InputError('Этот черновик уже закрыт. Отправьте задачу заново.');
   return {draft:draft.f};
  }
  return await mutate(user,d=>{
  if(changePreference(d,input,legacy))return {...profileState(d,now,legacy),canDelegate:legacy};
  const id=typeof input.id==='string'?input.id:null;
  const item=d.items.find(t=>t.id===id);
  if(item?.delegated&&['edit','reschedule','deleteCompleted'].includes(input.action))throw new InputError('Срок просьбы задаёт владелец.');
  const f=['create','edit','saveDraft'].includes(input?.action)?taskFields(input.task,userCategories(d,legacy),now,input.action==='edit'?item:null):null;
  if(input.action==='saveDraft'){
   const draft=pendingDraft(d,id,now);
   if(!draft){
    if(/^\d{1,16}$/.test(id??'')&&d.drafts[id]?.status==='saved'&&d.drafts[id]?.viaEdit===true)return {...profileState(d,now,legacy),canDelegate:legacy};
    throw new InputError('Этот черновик уже закрыт. Отправьте задачу заново.');
   }
   if(d.items.filter(t=>!t.done).length>=250)throw new InputError('Сначала завершите часть открытых задач.');
   draft.status='saved';draft.viaEdit=true;
   d.items.push(newTask(f,String(++d.seq),now));
  } else if(input.action==='create'){
   const nonce=typeof input.nonce==='string'?input.nonce:'';
   if(!/^[a-zA-Z0-9-]{12,64}$/.test(nonce))throw new InputError('Повторите сохранение.');
   if(!d.items.some(t=>t.nonce===nonce)){
    if(d.items.filter(t=>!t.done).length>=250)throw new InputError('Сначала завершите часть открытых задач.');
    d.items.push({...newTask(f,String(++d.seq),now),nonce});
   }
  } else if(input.action==='edit'){
    if(!item||item.done||item.occ!==input.occ||item.rev!==input.rev)throw new InputError('Задача изменилась. Откройте её заново.');
    updateTask(item,f,now);
  } else if(input.action==='reschedule'){
   throw new InputError('Откройте задачу и измените срок в карточке.');
  } else if(input.action==='done'){
   if(!finishTask(d.items,id,input.occ,now))throw new InputError('Эта отметка уже не актуальна.');
  } else if(input.action==='deleteTaskBatch'){
   removeTaskBatch(d.items,input.section,input.refs,now);
  } else if(input.action==='deleteCompleted'){
   if(!removeCompleted(d.items,id))throw new InputError('Можно удалить только завершённую задачу.');
  } else throw new InputError('Неизвестное действие.');
  d.enabled=true;
  return {...profileState(d,now,legacy),canDelegate:legacy};
 });}catch(e){if(e instanceof InputError)throw new EndpointError(e.message);throw e;}
}
