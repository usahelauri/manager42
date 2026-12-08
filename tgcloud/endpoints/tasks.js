import { EndpointError } from 'sdk';
import { OWNER, allowed } from '../lib/config.js';
import { read, mutate } from '../lib/storage.js';
import { taskFields, newTask, finishTask, removeCompleted, local, profileState, changePreference, userCategories } from '../lib/core.js';

export default async function(input,ctx){
 const user=ctx.initData?.user?.id;
 if(!allowed(user))throw new EndpointError('Доступ по приглашению.');
 const now=Date.now(), legacy=user===OWNER;
 if(input?.action==='list'){
  return profileState(await read(user),now,legacy);
 }
 try{return await mutate(user,d=>{
  if(changePreference(d,input,legacy))return profileState(d,now,legacy);
  const f=['create','edit'].includes(input?.action)?taskFields(input.task,userCategories(d,legacy)):null;
  const id=typeof input.id==='string'?input.id:null;
  const item=d.items.find(t=>t.id===id);
  if(input.action==='create'){
   const nonce=String(input.nonce??'');
   if(!/^[a-zA-Z0-9-]{12,64}$/.test(nonce))throw Error('Повторите сохранение.');
   if(!d.items.some(t=>t.nonce===nonce)){
    if(d.items.filter(t=>!t.done).length>=250)throw Error('Сначала завершите часть открытых задач.');
    d.items.push({...newTask(f,String(++d.seq),now),nonce});
   }
  } else if(input.action==='edit'){
    if(!item||item.done||item.occ!==input.occ||item.rev!==input.rev)throw Error('Задача изменилась. Откройте её заново.');
    const reset=item.due!==f.due||item.repeat!==f.repeat;
    Object.assign(item,f);
    item.rev++;
    if(reset){item.anchorDay=f.due?+local(f.due).slice(8,10):null;item.created=now;item.occ++;}
  } else if(input.action==='done'){
   if(!finishTask(d.items,id,input.occ,now))throw Error('Эта отметка уже не актуальна.');
  } else if(input.action==='deleteCompleted'){
   if(!removeCompleted(d.items,id))throw Error('Можно удалить только завершённую задачу.');
  } else throw Error('Неизвестное действие.');
  d.enabled=true;
  return profileState(d,now,legacy);
 });}catch(e){throw new EndpointError(e.message);}
}
