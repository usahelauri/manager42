export const cats={personal:'Личное',shots:'Шотские задачи',market:'Маркетные задачи',steel:'Столярные задачи',design:'Дизайн'};
export const simpleCats={personal:'Личное',work:'Работа',leisure:'Досуг'};
export const themes={neutral:'Нейтральная',race:'Скорость',wall:'Финансы',mafia:'Сицилия'};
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
export function profileState(d,now,legacy=true){
 return {items:d.items,now,categories:userCategories(d,legacy),theme:d.theme??'neutral',categorySort:d.categorySort??'deadline',tutorialDone:d.tutorialVersion===2};
}
export function changePreference(d,input,legacy=true){
 if(input.action==='saveCategory')setCategory(d,input.id,input.name,legacy);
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
export const levels={green:'Марлины',yellow:'Паникёры',red:'Стартроны'};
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
export function taskFields(x,categories=cats) {
 const title=typeof x?.title==='string'?x.title.trim():'';
 if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)||title.length>300||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(title)) throw new InputError('Введите задачу (до 300 знаков).');
 if (!choice(categories,x.category)||!choice(levels,x.priority)||!choice(repeats,x.repeat)) throw new InputError('Проверьте категорию, важность и повтор.');
 const missing=x.due==null||x.due==='';
 const due=missing?null:parseLocal(x.due);
 if (!missing&&!due) throw new InputError('Проверьте дату и время.');
 if(x.repeat!=='none'&&!due) throw new InputError('Для повтора укажите дату и время.');
 return {title,category:x.category,priority:x.priority,repeat:x.repeat,due};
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
 const first=/^([^,;:]+)[,;:]\s*/u.exec(title);
 const label=normalized((first?.[1]??title).trim()).replace(/^категория\s*[—-]?\s*/u,'');
 const named=Object.entries(categories).find(([,v])=>normalized(v)===label);
 if(named)title=first?title.slice(first[0].length).trim():'';
 const work=/(?:работ[аеуы]|офис|смен[ау]|проект|коллег)/iu.test(s);
 const leisure=/(?:досуг|кино|прогулк|отдых|сходить в парк)/iu.test(s);
 const inferred=bins.find(([,p])=>p.test(s))?.[0];
 const category=named?.[0]??(inferred&&Object.hasOwn(categories,inferred)?inferred:
  leisure&&Object.hasOwn(categories,'leisure')?'leisure':
  (inferred||work)&&Object.hasOwn(categories,'work')?'work':'personal');
 const priority=/стартрон|очень важ|срочн|катастроф|критич/iu.test(s)?'red':/паникер|важн|особого вниман/iu.test(s)?'yellow':'green';
 let date=null;
 const t=local(now);
 const absolute=s.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/u);
 const short=s.match(/(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.(20\d{2}|\d{2}))?(?=\s|[,.;!?]|$)/u);
 const rawTime=s.match(/(?:^|[\s,;тt])([0-9]{1,3}):([0-9]{1,3})(?=[\s,.;!?]|$)/iu);
 if(rawTime&&(rawTime[1].length>2||Number(rawTime[1])>23||rawTime[2].length!==2||Number(rawTime[2])>59))
  throw new InputError('Проверьте время. Напишите, например, «завтра в 15:30».');
 const tim=rawTime;
 const pad=(v)=>String(v).padStart(2,'0');
 if(absolute) date=absolute[0];
 else if(short){
   let year=short[3]?+(short[3].length===2?'20'+short[3]:short[3]):+t.slice(0,4);
   date=year+'-'+pad(short[2])+'-'+pad(short[1]);
   if(!short[3]&&date<t.slice(0,10))date=(year+1)+date.slice(4);
 }
 else if(/послезавтра/u.test(s))date=local(now+2*day).slice(0,10);
 else if(/завтра/u.test(s))date=local(now+day).slice(0,10);
 else if(/сегодня/u.test(s))date=t.slice(0,10);
 else {
   const wd=[/воскресень/u,/понедельник/u,/вторник/u,/сред[ау]/u,/четверг/u,/пятниц/u,/суббот/u].findIndex(x=>x.test(s));
   if(wd>=0&&/(?:^|\s)(?:к|в|до|кажд\S*)\s/u.test(s)){
     const cur=new Date(now+msk).getUTCDay();let d=(wd-cur+7)%7;
     if(!d&&tim&&pad(tim[1])+':'+tim[2]<t.slice(11)) d=7;
     date=local(now+d*day).slice(0,10);
   }
 }
 const at=tim?pad(tim[1])+':'+tim[2]:'23:59';
 let due=date?parseLocal(date+'T'+at):null;
 if(date&&!due)throw new InputError('Такой даты нет. Проверьте день и месяц.');
 const rel=s.match(/через\s+(\d+)\s*(минут\S*|час\S*|дн\S*|день|сут\S*|недел\S*)/u);
 if(date&&rel)throw new InputError('Укажите один срок: дату или «через…».');
 if(rel&&(!Number.isSafeInteger(+rel[1])||+rel[1]<1||+rel[1]>999))
  throw new InputError('Проверьте интервал после «через»: укажите число от 1 до 999.');
 if (!date&&rel){let factor=/^мин/u.test(rel[2])?1:/^час/u.test(rel[2])?60:/^нед/u.test(rel[2])?10080:1440;due=Math.floor((now+(+rel[1])*factor*min)/min)*min;}
 let repeat=/кажд\S*\s+(?:день|ежеднев)|ежедневно/u.test(s)?'daily':/по будням/u.test(s)?'weekdays':/кажд\S*\s+месяц|ежемесячно/u.test(s)?'monthly':/кажд\S*\s+недел|еженедельно|кажд\S*\s+(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресень)/u.test(s)?'weekly':'none';
 if(!due&&tim&&(repeat==='daily'||repeat==='weekdays'||repeat==='weekly'||repeat==='monthly')){
   due=parseLocal(t.slice(0,10)+'T'+at);
   if(due<now)due+=day;
   if(repeat==='weekdays')while([0,6].includes(new Date(due+msk).getUTCDay()))due+=day;
 }
 if(!due&&repeat!=='none')throw new InputError('Для повторяющейся задачи укажите время или дату первого срока.');
 if(!due&&tim)throw new InputError('К этому времени нужен день. Напишите, например, «сегодня в 15:30».');
 // Remove explicit comma-delimited metadata at the beginning, preserving the requested action.
 title=title.replace(/^(?:(?:категория\s*[:—-]?\s*)?(?:личное|шотские(?: задачи)?|маркетные(?: задачи)?|столярные(?: задачи)?|дизайн|марлины|паник[её]ры|стартроны|очень важно|срочно|важно)\s*[,;:]\s*)+/iu,'').trim();
 const content=normalized(title)
  .replace(/\b20\d{2}-\d{2}-\d{2}(?:t\d{1,2}:\d{2})?/giu,' ')
  .replace(/\d{1,2}\.\d{1,2}(?:\.\d{2,4})?/gu,' ')
  .replace(/\d{1,2}:\d{2}/gu,' ')
  .replace(/через\s+\d+\s*(?:минут|час|дн|день|сут|недел)[\p{L}]*/gu,' ')
  .split(/[^\p{L}\p{N}]+/u).filter(w=>w&&!/^(?:в|к|на|до|за|по|сегодня|завтра|послезавтра|личное|работа|досуг|марлины|паникеры|стартроны|важно|очень|срочно|дедлайн|кажд[а-я]*|ежедневно|будням|понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)$/iu.test(w)).join(' ');
 if(!content&&!/\p{Extended_Pictographic}/u.test(title))throw new InputError('Кроме срока и категории напишите, что нужно сделать.');
 if(title.length>300)throw new InputError('Сократите название задачи до 300 знаков.');
 return {title,category,priority,repeat,due};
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
export function complete(t, expected, now) {
 if(t.done||t.occ!==expected)return false;
 const n=t.due&&nextDue(t.due,t.repeat,t.anchorDay);
 if(n){t.due=n;t.rev++;t.occ++;t.created=now;}
 else{t.done=true;t.completed=now;}
 return true;
}
// Keep each completed recurrence as a snapshot; the active series keeps its original ID.
export function finishTask(items,id,occ,now) {
 const t=items.find(item=>item.id===id);
 if(!t||t.done||t.occ!==occ)return false;
 const snapshot={...t,id:t.id+':completed:'+t.occ,done:true,completed:now};
 delete snapshot.nonce;
 if(!complete(t,occ,now))return false;
 if(!t.done)items.push(snapshot);
 return true;
}
export function removeCompleted(items,id){
 const i=items.findIndex(t=>t.id===id&&t.done);
 if(i===-1)return false;
 items.splice(i,1);
 return true;
}
export const finishedLate=t=>t.done&&t.due!=null&&t.completed>t.due;
export const isLate=(t,now)=>!t.done&&t.due!==null&&t.due<=now;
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
export const today=(t,now)=>!t.done&&t.due!==null&&local(t.due).slice(0,10)===local(now).slice(0,10);
export const newTask=(f,id,now)=>({...f,id,created:now,occ:1,rev:1,done:false,anchorDay:f.due?+local(f.due).slice(8,10):null});
export function reminder(t,now) {
 if(t.done||t.due===null||quiet(now))return null;
 const n=Math.floor(now/min);
 const d=Math.floor(t.due/min);
 const key=t.id+':'+t.occ+':';
 if(d<=n){
   const hour=Math.floor((n-d)/60);
   if(d<Math.floor(t.created/min)&&hour===0)return null;
   // During quiet hours no events are sent; at 09:00 the digest already reports them.
   if(local(now).slice(11)==='09:00'&&local(t.due).slice(11)!=='09:00') return null;
   if(local((d+hour*60)*min).slice(11)==='09:00'&&hour>0)return null;
   return quiet((d+hour*60)*min)?null:{id:key+'late:'+hour,late:true,lateHour:hour};
 }
 for(const [lead,label] of offsets)if(n>=d-lead&&n-(d-lead)<=2&&d-lead>=Math.floor(t.created/min)&&!quiet((d-lead)*min))return{id:key+'r:'+lead,label,lead};
 return null;
}
