export const cats={personal:'Личное',shots:'Шотские задачи',market:'Маркетные задачи',steel:'Столярные задачи',design:'Дизайн'};
export const simpleCats={personal:'Личное',work:'Работа',leisure:'Досуг'};
export const themes={neutral:'Светлая',dark:'Тёмная',arcade:'Аркада'};
export const userCategories=(d,legacy=true)=>({...legacy?cats:simpleCats,...d?.categories});
export class InputError extends Error {}
const normalized=x=>x.toLowerCase().replace(/ё/gu,'е');
export function setCategory(d,id,value,legacy=true){
 const name=typeof value==='string'?value.trim().replace(/\s+/gu,' '):'';
 if(!name||name.length>40||/[\u0000-\u001f\u007f]/u.test(name))throw new InputError('Введите название до 40 знаков.');
 const list=userCategories(d,legacy);
 if(Object.entries(list).some(([k,v])=>k!==id&&normalized(name)===normalized(v)))throw new InputError('Категория с таким названием уже есть.');
 if(id!=null&&!choice(list,id))throw new InputError('Категория не найдена.');
 if(id==null&&Object.keys(list).length>=30)throw new InputError('Можно создать не больше 30 категорий.');
 d.categories??={};
 d.categories[id??('custom-'+crypto.randomUUID())]=name;
}
const goalNumber=(value,label)=>{
 const text=(typeof value==='number'||typeof value==='string')?String(value).trim():'';
 if(!/^-?\d{1,9}(?:[.,]\d{1,3})?$/u.test(text))throw new InputError('Укажите число в поле «'+label+'» (до трёх знаков после запятой).');
 const number=Number(text.replace(',','.'));
 return number===0?0:number;
};
const goalLabel=(value,max,label,required=true)=>{
 const text=typeof value==='string'?value.trim().replace(/\s+/gu,' '):'';
 if((required&&!/[\p{L}\p{N}]/u.test(text))||text.length>max||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text))
  throw new InputError('Проверьте поле «'+label+'» (до '+max+' знаков).');
 return text;
};
export function categoryGoals(d,legacy=true){
 return Object.fromEntries(Object.keys(userCategories(d,legacy)).filter(id=>Object.hasOwn(d?.goals??{},id)).map(id=>[id,d.goals[id]]));
}
export function goalProgress(g){
 const ratio=(g.current-g.start)/(g.target-g.start);
 return {percent:ratio>=1?100:Math.max(0,Math.floor(ratio*100+1e-8)),reached:ratio>=1};
}
export function goalValue(value,unit){
 const shown=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:3}).format(value);
 return shown+(unit==='%'?'%':unit?' '+unit:'');
}
function changeGoal(d,input,legacy){
 const id=input.category;
 if(!choice(userCategories(d,legacy),id))throw new InputError('Категория не найдена.');
 const goals=d.goals??={};
 const current=Object.hasOwn(goals,id)?goals[id]:null;
 if(input.version!==(current?.version??null))throw new InputError('Цель уже изменилась. Откройте её заново.');
 if(input.action==='deleteGoal'){if(current)delete goals[id];return;}
 const start=goalNumber(input.start,'Было'), target=goalNumber(input.target,'Цель'), result=goalNumber(input.current,'Сейчас');
 if(start===target)throw new InputError('Исходное значение и цель должны отличаться.');
 goals[id]={title:goalLabel(input.title,80,'Название'),unit:goalLabel(input.unit,16,'Единица',false),start,target,current:result,version:crypto.randomUUID()};
}
export function profileState(d,now,legacy=true){
 return {items:d.items,now,categories:userCategories(d,legacy),goals:categoryGoals(d,legacy),theme:Object.hasOwn(themes,d.theme)?d.theme:'neutral',categorySort:d.categorySort??'deadline',tutorialDone:d.tutorialVersion===2};
}
export function changePreference(d,input,legacy=true){
 if(input.action==='saveCategory')setCategory(d,input.id,input.name,legacy);
 else if(input.action==='saveGoal'||input.action==='deleteGoal')changeGoal(d,input,legacy);
 else if(input.action==='setTheme'){
  if(!choice(themes,input.theme))throw new InputError('Неизвестная тема.');
  d.theme=input.theme;
 } else if(input.action==='setCategorySort'){
  if(input.sort!=='deadline'&&input.sort!=='priority')throw new InputError('Неизвестная сортировка.');
  d.categorySort=input.sort;
 } else if(input.action==='finishTutorial')d.tutorialVersion=2;
 else return false;
 return true;
}
export function sortCategory(items,sort='deadline'){
 const ranks={red:0,yellow:1,green:2};
 const order=(a,b)=>a===b?0:a<b?-1:1;
 return [...items].sort((a,b)=>(sort==='priority'?order(ranks[a.priority],ranks[b.priority]):0)
  || order(a.due??Infinity,b.due??Infinity)||order(b.created??0,a.created??0));
}
export const levels={green:'Простая',yellow:'Важная',red:'Паническая'};
export const repeats={none:'Не повторять',daily:'Каждый день',weekdays:'По будням',weekly:'Каждую неделю',monthly:'Каждый месяц'};
const min=60000, day=1440*min, msk=180*min;
export const offsets=[[10080,'неделю'],[4320,'3 дня'],[2880,'2 дня'],[1440,'день'],[360,'6 часов'],[60,'час'],[15,'15 минут']];
export const local=(t)=>new Date(t+msk).toISOString().slice(0,16);
export const parseLocal=(s)=>{
  if(typeof s!=='string'||!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(s)) return null;
  const n=Date.parse(s+':00+03:00');
  return Number.isFinite(n)&&local(n)===s?n:null;
};
const choice=(obj,k)=>typeof k==='string'&&Object.hasOwn(obj,k);
export const weekdayNames=['Воскресенье','Понедельник','Вторник','Среда','Четверг','Пятница','Суббота'];
const clock=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(s);
function makeRule(repeat,input){
 const time=input?.time;
 if(!clock(time))throw new InputError('Укажите время выполнения для повтора.');
 const select=(value,start,end,msg)=>{
  if(value==null||value===''||!/^\d{1,2}$/u.test(String(value))||+value<start||+value>end)throw new InputError(msg);
  return +value;
 };
 if(repeat==='weekly')return {time,weekday:select(input.weekday,0,6,'Выберите день недели.')};
 if(repeat==='monthly')return {time,monthDay:select(input.monthDay,1,31,'Выберите число месяца.')};
 return {time};
}
export function ruleFor(t){
 if(t?.repeat==='none'||!t?.repeat)return null;
 if(t.rule)return t.rule;
 if(!Number.isFinite(t.due))return null;
 const stamp=local(t.due);
 return {time:stamp.slice(11),...(t.repeat==='weekly'?{weekday:new Date(t.due+msk).getUTCDay()}:t.repeat==='monthly'?{monthDay:t.anchorDay??+stamp.slice(8,10)}:{})};
}
export function scheduledDue(repeat,rule,after){
 if(!rule||!clock(rule.time))return null;
 if(repeat==='monthly'){
  const d=new Date(after+msk), y=d.getUTCFullYear(), m=d.getUTCMonth();
  for(let i=0;i<2;i++){
   const last=new Date(Date.UTC(y,m+i+1,0)).getUTCDate();
   const n=parseLocal(new Date(Date.UTC(y,m+i,Math.min(last,rule.monthDay))).toISOString().slice(0,10)+'T'+rule.time);
   if(n!=null&&n>after)return n;
  }
  return null;
 }
 for(let i=0;i<=7;i++){
  const t=after+i*day, w=new Date(t+msk).getUTCDay();
  if(repeat==='weekdays'&&(w===0||w===6)||repeat==='weekly'&&w!==rule.weekday)continue;
  const n=parseLocal(local(t).slice(0,10)+'T'+rule.time);
  if(n!=null&&n>after)return n;
 }
 return null;
}
export function taskFields(x,categories=cats,now=Date.now(),existing=null) {
 const title=typeof x?.title==='string'?x.title.trim():'';
 if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)||title.length>300||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(title)) throw new InputError('Введите задачу (до 300 знаков).');
 if (!choice(categories,x.category)||!choice(levels,x.priority)||!choice(repeats,x.repeat)) throw new InputError('Проверьте категорию, важность и повтор.');
 if(x.repeat!=='none'&&x.rule!=null){
  const rule=makeRule(x.repeat,x.rule), old=ruleFor(existing);
  const same=existing?.repeat===x.repeat&&old?.time===rule.time&&old?.weekday===rule.weekday&&old?.monthDay===rule.monthDay;
  const due=same?existing.due:scheduledDue(x.repeat,rule,now);
  if(!due)throw new InputError('Проверьте расписание повтора.');
  return {title,category:x.category,priority:x.priority,repeat:x.repeat,due,rule};
 }
 const missing=x.due==null||x.due==='';
 const due=missing?null:parseLocal(x.due);
 if (!missing&&!due) throw new InputError('Проверьте дату и время.');
 if(x.repeat!=='none'&&!due) throw new InputError('Для повтора укажите время выполнения.');
 return {title,category:x.category,priority:x.priority,repeat:x.repeat,due};
}
const months=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const ordinals=['первого','второго','третьего','четвертого','пятого','шестого','седьмого','восьмого','девятого','десятого','одиннадцатого','двенадцатого','тринадцатого','четырнадцатого','пятнадцатого','шестнадцатого','семнадцатого','восемнадцатого','девятнадцатого','двадцатого',...['первого','второго','третьего','четвертого','пятого','шестого','седьмого','восьмого','девятого'].map(x=>'двадцать '+x),'тридцатого','тридцать первого'];
const dateName=new RegExp('(?:^|[^\\p{L}\\d])('+[...ordinals].sort((a,b)=>b.length-a.length).join('|')+'|\\d{1,2})(?:-го)?\\s+('+months.join('|')+')(?:\\s+(20\\d{2})(?:\\s+года)?)?(?=$|[^\\p{L}\\d])','gu');
const weekForms=[
 /(?:^|[^\p{L}])воскресень(?:е|я|ю)(?=$|[^\p{L}])/u,/(?:^|[^\p{L}])понедельник(?:а|у)?(?=$|[^\p{L}])/u,
 /(?:^|[^\p{L}])вторник(?:а|у)?(?=$|[^\p{L}])/u,/(?:^|[^\p{L}])сред[ауые](?=$|[^\p{L}])/u,
 /(?:^|[^\p{L}])четверг(?:а|у)?(?=$|[^\p{L}])/u,/(?:^|[^\p{L}])пятниц[ауые](?=$|[^\p{L}])/u,
 /(?:^|[^\p{L}])суббот[ауые](?=$|[^\p{L}])/u
];
const relativeWords={один:1,одну:1,час:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10};
const span=(m)=>[m.index,m.index+m[0].length];
const stripSpans=(s,segs)=>{const a=s.split('');for(const [from,to] of segs)for(let i=from;i<to;i++)a[i]=' ';return a.join('');};
function mentionedDate(s,m){
 return /(?:^|[^\p{L}])(?:за|от|версия|номер|рождения|по\s+состоянию\s+на)\s*$/u.test(s.slice(0,m.index));
}
function scheduleParts(s,now){
 const monthMatches=[...s.matchAll(dateName)].filter(m=>!mentionedDate(s,m)), abs=[...s.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})(?=$|[^\d])/gu)].filter(m=>!mentionedDate(s,m));
 const days=[...s.matchAll(/(?:^|[^\p{L}])(послезавтра|завтра|сегодня)(?=$|[^\p{L}])/gu)];
 const wds=weekForms.map((p,i)=>[p.exec(s),i]).filter(([m])=>m&&!mentionedDate(s,m));
 const seenDates=[...monthMatches,...abs,...days,...wds.map(([m])=>m)];
 const paired=[...s.matchAll(/(?<![\p{L}\d.\/])(\d{1,3})([.\/])(\d{1,3})(?:([.\/])(20\d{2}|\d{2})(?!\d))?(?![\p{L}\d/]|\.\d)/gu)];
 const datePairs=[], dottedClocks=[];
 for(const m of paired){
  if(mentionedDate(s,m))continue;
  const [,a,sep,b,ySep]=m;
  const prefix=s.slice(Math.max(0,m.index-12),m.index);
  const timeLead=/(?:^|[^\p{L}])в\s*$/u.test(prefix);
  const dateBefore=[...seenDates,...datePairs].some(d=>d.index+d[0].length<=m.index);
  const hardDateBefore=[...monthMatches,...abs,...datePairs].some(d=>d.index+d[0].length<=m.index);
  const anchored=seenDates.length>0||datePairs.length>0;
  const resemblesClock=sep==='.'&&!ySep&&b.length===2&&(
   +b===0||(+b>12&&+b<=59&&+a<=23)||(hardDateBefore&&+a<=23)||
   (anchored&&timeLead)|| (dateBefore&&+a<=24&&+b>31)
  );
  (resemblesClock?dottedClocks:datePairs).push(m);
 }
 const rawTimes=[...s.matchAll(/(?<![\p{L}\d])(?:[тt](?=\d))?(\d{1,3}):(\d{1,3})(?![\d:])/giu)].map(m=>({m,h:m[1],min:m[2]}));
 // ISO 8601 stamps have the T adjacent to the date's last digit.
 for(const m of s.matchAll(/(?<=\d)[тt](\d{1,3}):(\d{1,3})(?![\d:])/giu))rawTimes.push({m,h:m[1],min:m[2]});
 for(const m of s.matchAll(/(?<![\p{L}\d])(\d{1,2})\s*ч(?:аса|асов|ас)?\s*(\d{2})(?:\s*минут\p{L}*)?(?![\p{L}\d])/gu))rawTimes.push({m,h:m[1],min:m[2]});
 const hours={час:1,часа:1,часу:1,...relativeWords,двух:2,двум:2,трех:3,трем:3,четырех:4,четырем:4,пяти:5,шести:6,семи:7,восьми:8,девяти:9,десяти:10,одиннадцать:11,одиннадцати:11,двенадцать:12,двенадцати:12};
 for(const m of s.matchAll(/(?<!\p{L})(?:в|до|к)\s+(\d{1,2}|час(?:а|у)?|один|два|две|двух|двум|три|трех|трем|четыре|четырех|четырем|пять|пяти|шесть|шести|семь|семи|восемь|восьми|девять|девяти|десять|десяти|одиннадцать|одиннадцати|двенадцать|двенадцати)(?:\s+час(?:а|ов)?)?\s+(утра|дня|вечера|ночи)(?!\p{L})/gu)){
  let h=hours[m[1]]??Number(m[1]);
  if(h<1||h>12)throw new InputError('Проверьте время и часть дня.');
  if(m[2]==='дня'||m[2]==='вечера')h=h%12+12;
  if(m[2]==='ночи'&&h===12)h=0;
  rawTimes.push({m,h:String(h),min:'00'});
 }
 for(const m of dottedClocks)rawTimes.push({m,h:m[1],min:m[3]});
 if(!rawTimes.length&&(seenDates.length||datePairs.length||/ежедневно|по будням|еженедельно|ежемесячно|кажд\p{L}*\s/u.test(s))){
  const m=/(?<!\p{L})(?:в|к|до)\s+(\d{1,3})(?:\s*ч(?:ас(?:а|ов)?)?)?(?=\s*(?:[,.!?;]|$))(?![\d./:])/u.exec(s);
  if(m)rawTimes.push({m,h:m[1],min:'00'});
 }
 if(rawTimes.some(({h,min})=>h.length>2||+h>23||min.length!==2||+min>59))
  throw new InputError('Проверьте время. Напишите, например, «завтра в 15:30».');
 const pad=v=>String(v).padStart(2,'0'), times=new Set(rawTimes.map(({h,min})=>pad(h)+':'+min));
 if(times.size>1)throw new InputError('Укажите одно время для дедлайна.');
 const at=times.values().next().value??'23:59', localNow=local(now);
 const makeDate=(y,m,d)=>{
  const year=y?(y.length===2?'20'+y:y):localNow.slice(0,4);
  const date=year+'-'+pad(m)+'-'+pad(d);
  if(!y&&date<localNow.slice(0,10))return String(+year+1)+date.slice(4);
  return date;
 };
 const candidates=[...abs.map(m=>m[0]),...monthMatches.map(m=>makeDate(m[3],months.indexOf(m[2])+1,(/^\d+$/u.test(m[1])?+m[1]:ordinals.indexOf(m[1])+1))),...datePairs.map(m=>makeDate(m[5],m[3],m[1])),...days.map(m=>local(now+({сегодня:0,завтра:1,послезавтра:2})[m[1]]*day).slice(0,10))];
 if(new Set(candidates).size>1)throw new InputError('Укажите одну дату для дедлайна.');
 let date=candidates[0]??null;
 const wd=wds[0]?.[1];
 if(!date&&wd!==undefined&&/(?:^|[^\p{L}])(?:к|в|во|до|на|кажд\p{L}*)\s/u.test(s)){
  if(wds.length>1)throw new InputError('Укажите один день недели для дедлайна.');
  const cur=new Date(now+msk).getUTCDay();
  let daysAway=(wd-cur+7)%7;
  if(!daysAway&&times.size&&at<localNow.slice(11))daysAway=7;
  date=local(now+daysAway*day).slice(0,10);
 }
 const r=/(?<!\p{L})через\s+(?:(\d+|один|одну|два|две|три|четыре|пять|шесть|семь|восемь|девять|десять)\s*)?(минут\p{L}*|час\p{L}*|дн\p{L}*|день|сут\p{L}*|недел\p{L}*)(?!\p{L})/u.exec(s);
 const rel=r?{amount:r[1]?(relativeWords[r[1]]??Number(r[1])):1,unit:r[2]}:null;
 if(rel&&(date||times.size))throw new InputError('Укажите один срок: дату и время или «через…».');
 const matched=[...abs,...monthMatches,...datePairs,...rawTimes.map(x=>x.m),...days,...wds.map(([m])=>m),...(r?[r]:[])];
 return {date,at,hasTime:times.size>0,rel,matched:matched.map(span)};
}
const boundaryPunct=/^[\s,;:.!?—–-]+/u;
function categoryMetadata(s,categories){
 const candidates=new Map(Object.entries(categories).map(([id,name])=>[normalized(name),id]));
 const aliases={
  personal:['личное','личные','личная','личные задачи','личную'],
  shots:['шотский','шотские','шотская','шотскую','шотских','шотские задачи','шотских задачах'],
  market:['маркетные','маркетная','маркетные задачи','маркетных задачах'],
  steel:['столярные','столярная','столярные задачи','столярных задачах']
 };
 for(const [id,names] of Object.entries(aliases))if(Object.hasOwn(categories,id))
  for(const name of names)if(!candidates.has(name))candidates.set(name,id);
 const entries=[...candidates].filter(([name])=>name).sort((a,b)=>b[0].length-a[0].length);
 const spans=[],ids=new Set();
 const read=(offset)=>entries.find(([name])=>s.startsWith(name,offset)&&
    !/^[\p{L}\p{N}]/u.test(s.slice(offset+name.length)));
 const explicit=/(?<![\p{L}\p{N}])(?:(?:в\s+)?(?:категори[яию]|раздел(?:е)?)\s*[:—–-]\s*|(?:в\s+)?(?:категори[яию]|раздел(?:е)?)\s+)[«"“„]?/gu;
 for(const marker of s.matchAll(explicit)){
  const hit=read(marker.index+marker[0].length);
  if(!hit)continue;
  const before=s.slice(0,marker.index);
  if(before.trim()&&!/[,;:.!?—–-]\s*$/u.test(before)&&
     !/[:—–-]/u.test(marker[0])&&!/^в\s+категори/u.test(marker[0]))continue;
  const [name,id]=hit;
  const end=marker.index+marker[0].length+name.length;
  ids.add(id);spans.push([marker.index,end+(/^[»"”]/u.test(s.slice(end))?1:0)]);
 }
 // A detached final “, в шотские задачи” is routing, not part of the task.
 const tail=/[,;]\s*в\s+[«"“„]?/gu;
 for(const marker of s.matchAll(tail)){
  const offset=marker.index+marker[0].length, hit=read(offset);
  if(!hit||!/^\s*[»"”]?[\s,.!?;]*$/u.test(s.slice(offset+hit[0].length)))continue;
  ids.add(hit[1]);spans.push([marker.index,s.length]);
 }
 const body=stripSpans(s,spans);
 const head=/^\s*(в\s+)?[«"“„]?/u.exec(body);
 const prefix=read(head[0].length);
 if(prefix&&!spans.some(([a])=>a<head[0].length)){
  const [name,id]=prefix;
  const end=head[0].length+name.length, rest=body.slice(end);
  const looksLikeTitle=!head[1]&&!/^\s*[,;:.!?—–»"”-]/u.test(rest)&&
    /^(?:дизайн|работа|досуг)$/u.test(name)&&rest&&
    !/^\s+(?:разработать|сделать|проверить|заказать|отправить|купить|подготовить|начать|закончить|обновить|позвонить|написать|надо|нужно)(?=$|[^\p{L}])/u.test(rest);
  if(!looksLikeTitle){
   ids.add(id);spans.push([0,end+(/^[»"”]/u.test(rest)?1:0)]);
  }
 }
 if(ids.size>1)throw new InputError('Укажите одну категорию для задачи.');
 return {id:ids.values().next().value,spans};
}
function scheduleTitleSpans(s,matches){
 const combined=[];
 for(const m of matches){
  const [a,b]=m;
  const gapBefore=/^\s+/u.exec(s.slice(a,b))?.[0].length??0;
  const start=a+gapBefore;
  if(start>=b)continue;
  const last=combined.at(-1), gap=last?s.slice(last[1],start):'';
  if(last&&(start<=last[1]||/^(?:[\s,;—–-]|(?:в|во|к|до)\s+)*$/u.test(gap)))last[1]=Math.max(last[1],b);
  else combined.push([start,b]);
 }
 return combined.flatMap(([a,b])=>{
  const left=s.slice(0,a), right=s.slice(b);
  // A date in the period or subject of the work is not disposable title text.
  if(/(?:^|[^\p{L}])(?:за|от|с|по|версия|номер|рождения)\s*$/u.test(left))return [];
  const lead=/(?:^|[^\p{L}])((?:дедлайн|срок)\s*[:—–-]?\s*(?:(?:до|к|в|на)\s+)?|(?:до|к|в|во|на|кажд\p{L}*)\s+)$/u.exec(left);
  const anchor=/^(?:сегодня|завтра|послезавтра|через\s)/u.test(s.slice(a,b));
  const trailing=/^[\s,;:.!?—–-]*$/u.test(right);
  const leading=/^[\s,;:.!?—–-]*$/u.test(left);
  if(!lead&&!anchor&&!trailing&&!leading)return [];
  return [[lead?a-lead[1].length:a,trailing?s.length:b]];
 });
}
function draftTitle(original,s,metadata,matched,hasSchedule){
 const removable=[...metadata.spans];
 // The ranges come from the normalized string. Case folds that expand Unicode are rare;
 // preserve the original text rather than cut the wrong characters.
 if(original.length!==s.length)return original.trim();
 if(hasSchedule)removable.push(...scheduleTitleSpans(stripSpans(s,metadata.spans),[...matched].sort((a,b)=>a[0]-b[0]||a[1]-b[1])));
 let result=stripSpans(original,removable).trim();
 if(removable.length)result=result.replace(boundaryPunct,'').replace(/[\s,;:—–-]+$/u,'');
 if(metadata.spans.some(([start])=>start>0))result=result.replace(/[\s.,;:—–-]+$/u,'');
 return result
  .replace(/^(?:(?:марлины|паник[её]ры|стартроны|простая(?: задача)?|важная(?: задача)?|паническая(?: задача)?|очень важно|срочно|важно)\s*[,;:.—–-]+\s*)+/iu,'')
  .replace(/([,;:.!?])(?:\s*[,;:.!?])+(?=\s|$)/gu,'$1').replace(/\s{2,}/gu,' ').replace(/\s+([,.;:!?])/gu,'$1').trim();
}
export function infer(input,now=Date.now(),categories=cats) {
 let title=typeof input==='string'?input.trim():'';
 if(!title)throw new InputError('Напишите, что нужно сделать.');
 if(title.length>1000)throw new InputError('Сообщение слишком длинное. Отправьте одну задачу до 1000 знаков.');
 const s=normalized(title);
 const bins=[
 ['personal',/(?:^|\s)(?:личн|семь|мам|пап|друз)/iu],
 ['shots',/шотск|бар[- ]менедж|дегустац|настойк/iu],
 ['market',/маркетн|прайс|пюре|сироп|кордиал/iu],
 ['steel',/столярн|нержав|металлоконструк/iu],
 ['design',/дизайн|слайд|инфографик|логотип|макет/iu]];
 const metadata=categoryMetadata(s,categories);
 const taskText=stripSpans(s,metadata.spans);
 const work=/(?:работ[аеуы]|офис|смен[ау]|проект|коллег)/iu.test(s);
 const leisure=/(?:досуг|кино|прогулк|отдых|сходить в парк)/iu.test(s);
 const inferred=bins.find(([,p])=>p.test(s))?.[0];
 const category=metadata?.id??(inferred&&Object.hasOwn(categories,inferred)?inferred:
  leisure&&Object.hasOwn(categories,'leisure')?'leisure':
  (inferred||work)&&Object.hasOwn(categories,'work')?'work':'personal');
 const priority=/стартрон|паническ|очень важ|срочн|катастроф|критич/iu.test(s)?'red':/паникер|важн|особого вниман/iu.test(s)?'yellow':'green';
 const {date,at,hasTime,rel,matched}=scheduleParts(taskText,now);
 const t=local(now);
 let due=date?parseLocal(date+'T'+at):null;
 if(date&&!due)throw new InputError('Такой даты нет. Проверьте день и месяц.');
 if(rel&&(!Number.isSafeInteger(rel.amount)||rel.amount<1||rel.amount>999))
  throw new InputError('Проверьте интервал после «через»: укажите число от 1 до 999.');
 if(rel){let factor=/^мин/u.test(rel.unit)?1:/^час/u.test(rel.unit)?60:/^нед/u.test(rel.unit)?10080:1440;due=Math.floor((now+rel.amount*factor*min)/min)*min;}
 const weekday=weekForms.findIndex(p=>p.test(s));
 const weekly=/кажд\S*\s+недел|еженедельно/u.test(s)||weekday>=0&&/кажд\p{L}*\s/u.test(s);
 const repeat=/кажд\S*\s+(?:день|ежеднев)|ежедневно/u.test(s)?'daily':/по будням/u.test(s)?'weekdays':/кажд\S*\s+месяц|ежемесячно/u.test(s)?'monthly':weekly?'weekly':'none';
 let rule=null;
 if(repeat!=='none'){
  if(!hasTime)throw new InputError('Для повтора укажите время. Например: «по будням до 22:00».');
  if(rel)throw new InputError('Для повтора укажите время суток, а не «через…».');
  const monthDate=/(?:^|\s)(\d{1,2})(?:-го|\s+числа)(?!\p{L}|\d)/u.exec(s);
  if(monthDate&&repeat==='monthly')matched.push(span(monthDate));
  rule=makeRule(repeat,{time:at,weekday:weekday>=0?weekday:date?new Date(parseLocal(date+'T12:00')+msk).getUTCDay():null,monthDay:monthDate?+monthDate[1]:date?+date.slice(8,10):null});
  due=scheduledDue(repeat,rule,now);
  if(!due)throw new InputError('Проверьте расписание повтора.');
  for(const ptn of [/по будням/gu,/ежедневно|еженедельно|ежемесячно/gu,/кажд\p{L}*\s+(?:день|неделю|месяц)/gu])
   for(const m of s.matchAll(ptn))matched.push(span(m));
 }
 if(!due&&hasTime)throw new InputError('К этому времени нужен день. Напишите, например, «сегодня в 15:30».');
 title=draftTitle(title,s,metadata,matched,Boolean(due));
 let content=stripSpans(taskText,matched)
  .replace(/^\s*(?:категория\s*[:—-]?\s*)?/u,'');
 const catName=normalized(categories[category]??'');
 if(catName&&content.startsWith(catName)&&!/^\p{L}/u.test(content.slice(catName.length)))content=content.slice(catName.length);
 content=content
  .split(/[^\p{L}\p{N}]+/u).filter(w=>w&&!/^(?:в|к|на|до|за|по|сегодня|завтра|послезавтра|личное|работа|досуг|марлины|паникеры|стартроны|важно|очень|срочно|дедлайн|кажд[а-я]*|ежедневно|будням|понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)$/iu.test(w)).join(' ');
 if(!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)||(!content&&!/\p{Extended_Pictographic}/u.test(title)))throw new InputError('Кроме срока и категории напишите, что нужно сделать.');
 if(title.length>300)throw new InputError('Сократите название задачи до 300 знаков.');
 return {title,category,priority,repeat,due,...(rule?{rule}:{})};
}
export function nextDue(t,repeat,anchorDay=null) {
 if(repeat==='daily')return t+day;
 if(repeat==='weekly')return t+7*day;
 if(repeat==='weekdays'){let n=t;do{n+=day;}while([0,6].includes(new Date(n+msk).getUTCDay()));return n;}
 if(repeat==='monthly'){
   const d=new Date(t+msk), n=anchorDay??d.getUTCDate();
   d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);
   const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
   d.setUTCDate(Math.min(n,last));return d.getTime()-msk;
 }
 return null;
}
export function updateTask(t,f,now){
 const moved=t.due!==f.due;
 const rule=ruleFor(t);
 const reset=moved||(Object.hasOwn(f,'repeat')&&t.repeat!==f.repeat);
 // A manual move affects this occurrence, not the underlying recurring schedule.
 if(!Object.hasOwn(f,'repeat')&&moved&&rule)t.rule=rule;
 if(f.repeat==='none')delete t.rule;
 if(moved&&Number.isFinite(t.due)&&t.due<=now){
  t.lastMissedDue=t.due;
 }
 Object.assign(t,f);
 t.rev++;
 if(reset){
  t.created=now;t.occ++;t.anchorDay=f.due?+local(f.due).slice(8,10):null;
 }
 return t;
}
export function quickMoveDue(t,now){
 if(!Number.isFinite(t.due))return null;
 const dayStart=(n)=>Math.floor((n+msk)/day)*day-msk;
 return Math.max(dayStart(now),dayStart(t.due))+day+(t.due-dayStart(t.due));
}
export function pendingDraft(d,id,now){
 if(typeof id!=='string'||!/^\d{1,16}$/u.test(id))return null;
 const draft=d.drafts?.[id];
 return draft?.status==='pending'&&now-draft.at<=86400000?draft:null;
}
export function complete(t, expected, now) {
 if(t.done||t.occ!==expected)return false;
 const n=t.due&&(t.rule?scheduledDue(t.repeat,t.rule,Math.max(t.due,now)):nextDue(t.due,t.repeat,t.anchorDay));
 if(n){t.due=n;t.rev++;t.occ++;t.created=now;delete t.lastMissedDue;}
 else{t.done=true;t.completed=now;}
 return true;
}
// Keep each completed recurrence as a snapshot; the active series keeps its original ID.
export function finishTask(items,id,occ,now) {
 const t=items.find(item=>item.id===id);
 if(!t||t.done||t.occ!==occ)return false;
 const snapshot={...t,id:t.id+':completed:'+t.occ,done:true,completed:now};
 delete snapshot.nonce;delete snapshot.delegateNonce;
 if(!complete(t,occ,now))return false;
 if(!t.done){delete t.delegateNotified;items.push(snapshot);}
 return true;
}
export function removeCompleted(items,id){
 const i=items.findIndex(t=>t.id===id&&t.done);
 if(i===-1)return false;
 items.splice(i,1);
 return true;
}
export const finishedLate=t=>t.done&&(Number.isFinite(t.lastMissedDue)||(t.due!=null&&t.completed>t.due));
export const isLate=(t,now)=>!t.done&&t.due!==null&&t.due<=now;
export const taskSections=(items,now)=>({
 done:items.filter(t=>t.done).sort((a,b)=>b.completed-a.completed),
 late:items.filter(t=>isLate(t,now)).sort((a,b)=>a.due-b.due),
});
export const canRemoveInSection=(t,section,now)=>!t.delegated&&(section==='done'?t.done===true:section==='late'&&isLate(t,now));
export function removeTaskBatch(items,section,refs,now){
 if(!['done','late'].includes(section)||!Array.isArray(refs)||!refs.length)throw new InputError('Выберите задачи для удаления.');
 const byId=new Map(items.map(t=>[t.id,t])), ids=new Set();
 for(const ref of refs){
  const t=byId.get(ref?.id);
  if(!t||ids.has(t.id)||!canRemoveInSection(t,section,now)||t.occ!==ref.occ||t.rev!==ref.rev)
   throw new InputError('Список изменился. Обновите его и подтвердите удаление заново.');
  ids.add(t.id);
 }
 for(let i=items.length-1;i>=0;i--)if(ids.has(items[i].id))items.splice(i,1);
 return ids.size;
}

export const quiet=(n)=>{const h=+local(n).slice(11,13);return h>=1&&h<9;};
export function upcomingDays(items,now){
 const days=Array.from({length:3},(_,i)=>({date:local(now+i*day).slice(0,10),items:[]}));
 const byDate=new Map(days.map(d=>[d.date,d.items]));
 for(const t of sortCategory(items)){
  if(t.done||!Number.isFinite(t.due))continue;
  const bucket=byDate.get(local(t.due).slice(0,10));
  if(bucket)bucket.push(t);
 }
 return days;
}
export const laterTasks=(items,now)=>sortCategory(items.filter(t=>!t.done&&Number.isFinite(t.due)&&local(t.due).slice(0,10)>local(now+2*day).slice(0,10)));
export const today=(t,now)=>!t.done&&t.due!==null&&local(t.due).slice(0,10)===local(now).slice(0,10);
export const newTask=(f,id,now)=>{
 const due=f.rule&&f.due<=now?scheduledDue(f.repeat,f.rule,now):f.due;
 return {...f,due,id,created:now,occ:1,rev:1,done:false,anchorDay:f.rule?.monthDay??(due?+local(due).slice(8,10):null)};
};
// Keep the deadline-time reminder; overnight deadlines start after the morning digest.
export function overdueSlot(t,now){
 const today=local(now).slice(0,10),due=local(t.due);
 const time=quiet(t.due)?'09:15':due.slice(11);
 return parseLocal(today+'T'+time);
}
export function reminder(t,now) {
 if(t.done||t.due===null||quiet(now))return null;
 const n=Math.floor(now/min);
 const d=Math.floor(t.due/min);
 const key=t.id+':'+t.occ+':';
 if(d<=n){
   const slot=overdueSlot(t,now);
   if(now<slot||now>=slot+60*min||slot<Math.floor(t.created/min)*min)return null;
   const day=local(now).slice(0,10),firstDay=local(t.due).slice(0,10);
   const lateHour=Math.floor((slot-d*min)/(60*min));
   return {id:key+'late-day:'+day,late:true,lateHour:day===firstDay?0:Math.max(1,lateHour),slot};
 }
 const dueDay=t.repeat==='daily'?local(t.due).slice(0,10):null;
 if(dueDay&&local(now).slice(0,10)!==dueDay)return null;
 for(const [lead,label] of offsets){
  const at=d-lead;
  if(n<at||n-at>2||at<Math.floor(t.created/min)||quiet(at*min))continue;
  // Do not catch up yesterday's reminder after midnight, either.
  if(dueDay&&local(at*min).slice(0,10)!==dueDay)continue;
  return {id:key+'r:'+lead,label,lead};
 }
 return null;
}
