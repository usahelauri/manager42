const dayMs=86400000;
export const fields=['opens','creates','edits','done','bot','invalid','failed'];
export const topics=['easy','speed','reminders','navigation','other'];
function localDate(now){return new Date(now+3*3600000);}
export function period(now,offset=0){
 const d=localDate(now);
 const monday=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-((d.getUTCDay()+6)%7+offset*7)*dayMs;
 return new Date(monday).toISOString().slice(0,10);
}
export function reportTime(now){
 const d=localDate(now);return d.getUTCDay()===1&&d.getUTCHours()>=10&&d.getUTCHours()===10&&d.getUTCMinutes()<15;
}
export function actionMetric(action){return new Map([['list','opens'],['create','creates'],['saveDraft','creates'],['edit','edits'],['reschedule','edits'],['done','done']]).get(action)??null;}
export function empty(){return {noticeSeen:false,weeks:{}};}
export function apply(data,input,now){
 const week=period(now);
 if(input.type==='status')return {noticeSeen:!!data.noticeSeen,answered:!!data.weeks[week]?.feedback,week};
 if(input.type==='read')return data.weeks[input.week]??null;
 if(input.type==='notice'){
  if(!data.noticeSeen){
   data.noticeSeen=true;
   // The current open becomes countable only once the notice has been shown.
   apply(data,{type:'event',event:'opens'},now);
  }
  return apply(data,{type:'status'},now);
 }
 if(input.type==='event'&&(!data.noticeSeen||!fields.includes(input.event)))return null;
 if(input.type==='feedback'&&(!Number.isInteger(input.rating)||input.rating<1||input.rating>5||!topics.includes(input.topic)))return null;
 if(input.type!=='feedback'&&input.type!=='event')return null;
 for(const old of Object.keys(data.weeks))if(Date.parse(week)-Date.parse(old)>28*dayMs)delete data.weeks[old];
 const d=data.weeks[week]??={};
 if(input.type==='event'){
  const c=d.counts??={};c[input.event]=Math.min(5000,1+(c[input.event]??0));return true;
 }
 if(d.feedback)return {duplicate:true};
 d.feedback={rating:input.rating,topic:input.topic};return {saved:true};
}
export function summary(week,rows){
 const counts=Object.fromEntries(fields.map(k=>[k,rows.reduce((n,r)=>n+(r?.counts?.[k]??0),0)]));
 const active=rows.filter(r=>fields.slice(0,5).some(k=>r?.counts?.[k]>0)).length;
 const votes=rows.map(r=>r?.feedback).filter(Boolean);
 const labels={easy:'Всё устраивает',speed:'Скорость',reminders:'Напоминания',navigation:'Разделы и кнопки',other:'Другое'};
 const t=['📊 Олег · отчёт за неделю с '+week.split('-').reverse().join('.'),'',active?'Активных участников: '+active:'Нет активности от участников за этот период.',
  'Открытия мини-приложения: '+counts.opens+'. Действия в чате: '+counts.bot+'.',
  'Запросы из приложения: создать '+counts.creates+', изменить '+counts.edits+', завершить '+counts.done+'.',
  'Отклонено проверкой: '+counts.invalid+'. Сбои сервиса: '+counts.failed+'.',''];
 if(!votes.length)t.push('За неделю никто не оставил отзыв.');
 else{
  t.push('Отзывов: '+votes.length+'. Средняя оценка: '+(votes.reduce((v,r)=>v+r.rating,0)/votes.length).toFixed(1)+'/5.');
  for(const k of topics){const n=votes.filter(v=>v.topic===k).length;if(n)t.push(labels[k]+': '+n);}
 }
 return t.join('\n');
}
