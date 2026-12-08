import { cats, levels, repeats, local, isLate, today } from './core.js';
import { appLink } from './config.js';
export const kb=(...rows)=>({inline_keyboard:rows});
export const appButton=(plan=false)=>{
 const link=appLink(plan);
 return link?{text:'Открыть задачи',url:link}:null;
};
const simple=(t)=>t.replace(/\s+/gu,' ').trim();
const short=(s,n)=>s.length>n?s.slice(0,n-1)+'…':s;
export const when=(n)=>{if(!n)return 'Назначить дедлайн';const [d,t]=local(n).split('T');return d.split('-').reverse().join('.')+' в '+t;};
export const taskText=(f,categories=cats)=>['Задача: '+f.title,'Категория: '+categories[f.category],'Важность: '+levels[f.priority],'Срок: '+when(f.due),...(f.repeat==='none'?[]:['Повтор: '+repeats[f.repeat]])].join('\n');
export const doneKey=(item)=>({text:'✓ Выполнено',callback_data:'done:'+item.id+':'+item.occ});
export function digest(data,now){
 const order=(x,y)=>x.due-y.due;
 const late=data.items.filter(t=>isLate(t,now)).sort(order);
 const current=data.items.filter(t=>today(t,now)).sort(order);
 const missing=data.items.filter(t=>!t.done&&!t.due).sort((a,b)=>a.created-b.created);
 const noDue=missing.length?'\n\nНазначить дедлайн · '+missing.length+'\n'+missing.slice(0,12).map(t=>'• '+short(simple(t.title),104)).join('\n')+(missing.length>12?'\nЕщё '+(missing.length-12)+' в разделе «Сегодня».':''):'';
 const render=(arr,max)=>arr.length?arr.slice(0,max).map(t=>'• '+local(t.due).slice(11)+' '+short(simple(t.title),104)).join('\n')+(arr.length>max?'\nЕщё '+(arr.length-max)+' в мини-приложении.':''):'Нет задач.';
 return 'План на '+local(now).slice(0,10).split('-').reverse().join('.')+'\n\n🚨 Просрочено · '+late.length+'\n'+render(late,12)+'\n\nНа сегодня · '+current.length+'\n'+render(current,12)+noDue;
}
