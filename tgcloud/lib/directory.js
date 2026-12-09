import {OWNER,accounts,delegates} from './config.js';
import {read,mutate} from './storage.js';
import {namedDelegates} from './delegates.js';
import {InputError} from './core.js';

export async function delegationDirectory(){
 const local=(await read(OWNER)).delegateNames??{};
 const names=new Map(delegates().map(p=>[p.id,p]));
 for(const id of accounts().filter(id=>id!==OWNER)){
  if(typeof local[id]==='string')names.set(id,{id,name:local[id]});
 }
 return [...names.values()];
}
export async function storeDelegateNames(actor,text){
 if(actor!==OWNER)throw new InputError('Действие доступно только владельцу.');
 const raw=String(text).trim();
 if(raw.length>800)throw new InputError('Слишком длинный список.');
 const rows=raw.split(';').map(s=>s.trim());
 if(rows.length<1||rows.length>6)throw new InputError('Укажите от одного до шести участников.');
 const entries=rows.map(s=>/^(\d{4,16})\s*=\s*([^=]{1,60})$/u.exec(s)).filter(Boolean);
 if(entries.length!==rows.length)throw new InputError('Формат: последние цифры ID, знак = и имя. Разделитель — точка с запятой.');
 const mapping=Object.fromEntries(entries.map(([,id,name])=>[id,name]));
 const matched=namedDelegates(accounts(),OWNER,JSON.stringify(mapping));
 if(matched.length!==rows.length)throw new InputError('Не все ID однозначно совпали с приглашёнными участниками. Имена не изменены.');
 await mutate(OWNER,d=>{d.delegateNames??={};for(const {id,name} of matched)d.delegateNames[id]=name;});
 return matched.map(p=>p.name);
}
