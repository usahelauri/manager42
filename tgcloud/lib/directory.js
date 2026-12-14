import {OWNER,delegates} from './config.js';
import {read,mutate} from './storage.js';
import {namedDelegates} from './delegates.js';
import {InputError} from './core.js';
import {accountList,activeAccounts,validGuest,guestLimit} from './access.js';

export async function delegationDirectory(){
 const state=await read(OWNER);
 const local=state.delegateNames??{};
 const names=new Map(delegates().map(p=>[p.id,p]));
 for(const id of accountList(state.invitedGuestIds).filter(id=>id!==OWNER)){
  if(typeof local[id]==='string')names.set(id,{id,name:local[id]});
 }
 return [...names.values()];
}
export async function storeDelegateNames(actor,text){
 if(actor!==OWNER)throw new InputError('Действие доступно только владельцу.');
 const raw=String(text).trim();
 if(raw.length>800)throw new InputError('Слишком длинный список.');
 const rows=raw.split(';').map(s=>s.trim());
 if(rows.length<1||rows.length>guestLimit)throw new InputError(`Укажите от 1 до ${guestLimit} участников.`);
 const entries=rows.map(s=>/^(\d{4,16})\s*=\s*([^=]{1,60})$/u.exec(s)).filter(Boolean);
 if(entries.length!==rows.length)throw new InputError('Формат: последние цифры ID, знак = и имя. Разделитель — точка с запятой.');
 const mapping=Object.fromEntries(entries.map(([,id,name])=>[id,name]));
 const matched=namedDelegates(await activeAccounts(),OWNER,JSON.stringify(mapping));
 if(matched.length!==rows.length)throw new InputError('Не все ID однозначно совпали с приглашёнными участниками. Имена не изменены.');
 await mutate(OWNER,d=>{d.delegateNames??={};for(const {id,name} of matched)d.delegateNames[id]=name;});
 return matched.map(p=>p.name);
}

export async function inviteDelegates(actor,text){
 if(actor!==OWNER||!OWNER)throw new InputError('Действие доступно только владельцу.');
 const raw=String(text).trim();
 if(raw.length>450)throw new InputError('Слишком длинный список.');
 const rows=raw.split(';').map(s=>s.trim());
 if(rows.length<1||rows.length>guestLimit)throw new InputError(`Укажите от 1 до ${guestLimit} участников.`);
 const entries=rows.map(s=>/^([1-9]\d{4,15})\s*=\s*([^=]{1,60})$/u.exec(s)).filter(Boolean)
  .map(([,id,name])=>[Number(id),name.trim()]);
 if(entries.length!==rows.length||entries.some(([id,name])=>!validGuest(id)||!name||/[\u0000-\u001f\u007f]/u.test(name))||
 new Set(entries.map(([id])=>id)).size!==entries.length)throw new InputError('Нужны разные полные Telegram ID и имена. Никого не добавил.');
 await mutate(OWNER,d=>{
  const all=new Set(accountList(d.invitedGuestIds).filter(id=>id!==OWNER));
  for(const [id] of entries)all.add(id);
  if(all.size>guestLimit)throw new InputError('В списке исполнителей уже нет мест. Никого не добавил.');
  d.invitedGuestIds=[...new Set([...(d.invitedGuestIds??[]),...entries.map(([id])=>id)])];
  d.delegateNames??={};for(const [id,name] of entries)d.delegateNames[id]=name;
 });
 return entries.map(([,name])=>name);
}
