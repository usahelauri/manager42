import { EndpointError } from 'sdk';
import { OWNER, allowed } from '../lib/config.js';
import { read, mutate } from '../lib/storage.js';
import { InputError, taskFields, newTask, finishTask, removeCompleted, updateTask, parseLocal, pendingDraft, profileState, changePreference, userCategories } from '../lib/core.js';

export default async function(input,ctx){
 const user=ctx?.initData?.user?.id;
 if(!allowed(user))throw new EndpointError('Доступ по приглашению.');
 if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.action!=='string')throw new EndpointError('Не удалось прочитать действие. Откройте приложение заново.');
 const now=Date.now(), legacy=user===OWNER;
 if(input?.action==='list'){
  return profileState(await read(user),now,legacy);
 }
 try{
  if(input.action==='getDraft'){
   const draft=pendingDraft(await read(user),input.id,now);
   if(!draft)throw new InputError('Этот черновик уже закрыт. Отправьте задачу заново.');
   return {draft:draft.f};
  }
  return await mutate(user,d=>{
  if(changePreference(d,input,legacy))return profileState(d,now,legacy);
  const id=typeof input.id==='string'?input.id:null;
  const item=d.items.find(t=>t.id===id);
  const f=['create','edit','saveDraft'].includes(input?.action)?taskFields(input.task,userCategories(d,legacy),now,input.action==='edit'?item:null):null;
  if(input.action==='saveDraft'){
   const draft=pendingDraft(d,id,now);
   if(!draft){
    if(/^\d{1,16}$/.test(id??'')&&d.drafts[id]?.status==='saved'&&d.drafts[id]?.viaEdit===true)return profileState(d,now,legacy);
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
   if(!item||item.done||item.occ!==input.occ||item.rev!==input.rev)throw new InputError('Задача изменилась. Откройте её заново.');
   const due=parseLocal(input.due);
   if(!due||due<=now)throw new InputError('Выберите будущие дату и время.');
   updateTask(item,{due},now);
  } else if(input.action==='done'){
   if(!finishTask(d.items,id,input.occ,now))throw new InputError('Эта отметка уже не актуальна.');
  } else if(input.action==='deleteCompleted'){
   if(!removeCompleted(d.items,id))throw new InputError('Можно удалить только завершённую задачу.');
  } else throw new InputError('Неизвестное действие.');
  d.enabled=true;
  return profileState(d,now,legacy);
 });}catch(e){if(e instanceof InputError)throw new EndpointError(e.message);throw e;}
}
