import { cats, levels, repeats, local, isLate, today, ruleFor, weekdayNames } from './core.js';
import { appLink } from './config.js';
export const kb=(...rows)=>({inline_keyboard:rows});
export const appButton=(plan=false)=>{
 const link=appLink(plan);
 return link?{text:'Открыть задачи',url:link}:null;
};
// Keep the app within one tap, including after a task button is used.
export function appKeyboard(markup,plan=false){
 const rows=markup?.inline_keyboard??[];
 const button=appButton(plan);
 if(!button||rows.some(row=>row.some(cell=>cell.url===button.url)))return markup;
 return kb(...rows,[button]);
}
const simple=(t)=>t.replace(/\s+/gu,' ').trim();
const short=(s,n)=>s.length>n?Array.from(s.slice(0,n)).filter(c=>!/^[\uD800-\uDFFF]$/u.test(c)).join('')+'…':s;
const html=s=>String(s??'').replace(/[<>&]/gu,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'})[c]);
export const bold=s=>'<b>'+html(s)+'</b>';
export const italic=s=>'<i>'+html(s)+'</i>';
export const greetingTone='Церемониться с вами не буду. К вашим задачам отношусь так, будто от них зависят наши жизни. Того же требую и от вас.';
export const when=(n)=>{if(!n)return 'Назначить дедлайн';const [d,t]=local(n).split('T');return d.split('-').reverse().join('.')+' в '+t;};
const taskDetails=(f,categories=cats)=>{
 if(f.delegated)return 'Срок: '+when(f.due);
 const rule=ruleFor(f);
 const cadence=rule?[repeats[f.repeat],f.repeat==='weekly'?weekdayNames[rule.weekday]:f.repeat==='monthly'?rule.monthDay+'-е число':null,'до '+rule.time].filter(Boolean).join(' · '):null;
 return ['Категория: '+(categories[f.category]??'Личное'),'Важность: '+levels[f.priority],(rule?'Ближайший срок: ':'Срок: ')+when(f.due),...(cadence?['Повтор: '+cadence]:[])].join('\n');
};
export const taskText=(f,categories)=> (f.delegated?'Просьба: ':'Задача: ')+f.title+'\n'+taskDetails(f,categories);
const priorityEmoji={green:'🟢',yellow:'🟡',red:'🔴'};
const reminderTiming={
 10080:'📅 Осталась неделя',4320:'📅 Осталось 3 дня',2880:'📅 Осталось 2 дня',
 1440:'📅 Остался 1 день',360:'⏳ Осталось 6 часов',60:'⏰ Остался 1 час',15:'⏱ Осталось 15 минут'
};
export const phraseFaces=Object.freeze({
 friendly:{emoji:'🙂',label:'Олег доволен'},strict:{emoji:'🤨',label:'Олег серьёзен'},angry:{emoji:'😠',label:'Олег злится'}
});
export const phraseMood=(f,ev)=>ev.late?'angry':f.priority==='green'?'friendly':'strict';
export const reminderText=(f,categories,voice,ev)=>{
 const timing=ev.late?'🚨 ПРОСРОЧКА':reminderTiming[ev.lead]??('📅 За '+ev.label);
 const details=taskDetails(f,categories).split('\n').map(line=>{
  if(line.startsWith('Важность:')&&priorityEmoji[f.priority])return priorityEmoji[f.priority]+' '+line;
  if(/^(?:Ближайший )?срок:/iu.test(line))return '📅 '+line;
  return line;
 });
 if(f.delegated)details.unshift('Просьба');
 return [bold('НАПОМИНАНИЕ · '+timing),bold(simple(f.title).toLocaleUpperCase('ru')),italic(details.join('\n')),italic(phraseFaces[phraseMood(f,ev)].emoji+' «'+voice+'»')].join('\n\n');
};
export const compose=(speech,details,after)=>[bold(speech),details&&italic(details),after&&bold(after)].filter(Boolean).join('\n\n\n');
export const doneKey=(item)=>({text:'✓ Выполнено',callback_data:'done:'+item.id+':'+item.occ});
export const actionLink=(text,route)=>{
 const url=appLink(route);
 return url?{text,url}:null;
};
export const reminderKeyboard=t=>appKeyboard(kb([doneKey(t)]));
export const missedMoveLine=t=>'Предыдущий срок сорван. Новый дедлайн: '+when(t.due)+'. Второй раз не тяните.';
export function digest(data,now,maxRows=12){
 const order=(x,y)=>x.due-y.due;
 const late=data.items.filter(t=>isLate(t,now)).sort(order);
 const current=data.items.filter(t=>today(t,now)).sort(order);
 const missing=data.items.filter(t=>!t.done&&!t.due).sort((a,b)=>a.created-b.created);
 const section=(title,rows,withTime)=>{
  const bullets=rows.slice(0,maxRows).map(t=>'• '+(withTime?local(t.due).slice(11)+' ':'')+(t.delegated?'Просьба: ':'')+short(simple(t.title),90));
  const tail=rows.length>maxRows?'Ещё '+(rows.length-maxRows)+' в мини-приложении.':null;
  return [bold(title+' · '+rows.length),bullets.length?italic(bullets.join('\n')):bold('Нет задач.'),tail&&bold(tail)].filter(Boolean).join('\n\n');
 };
 return [bold('План на '+local(now).slice(0,10).split('-').reverse().join('.')),section('🚨 Просрочено',late,true),section('На сегодня',current,true),missing.length&&section('Назначить дедлайн',missing,false)].filter(Boolean).join('\n\n\n');
}
