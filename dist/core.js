export const cats={personal:'Личное',shots:'Шотские задачи',market:'Маркетные задачи',steel:'Столярные задачи',design:'Дизайн'};
export const simpleCats={personal:'Личное',work:'Работа',leisure:'Досуг'};
export const themes={neutral:'Нейтральная',race:'Скорость',wall:'Финансы',mafia:'Сицилия'};
export const userCategories=(d,legacy=true)=>({...legacy?cats:simpleCats,...d?.categories});
const normalized=x=>x.toLowerCase().replace(/ё/gu,'е');
export function setCategory(d,id,value,legacy=true){
 const name=typeof value==='string'?value.trim().replace(/\s+/gu,' '):'';
 if(!name||name.length>40||/[\u0000-\u001f\u007f]/u.test(name))throw Error('Введите название до 40 знаков.');
 const list=userCategories(d,legacy);
 if(Object.entries(list).some(([k,v])=>k!==id&&normalized(name)===normalized(v)))throw Error('Категория с таким названием уже есть.');
 if(id!=null&&!Object.hasOwn(list,id))throw Error('Категория не найдена.');
 if(id==null&&Object.keys(list).length>=30)throw Error('Можно создать не больше 30 категорий.');
 d.categories??={};
 d.categories[id??('custom-'+crypto.randomUUID())]=name;
}
export function profileState(d,now,legacy=true){
 return {items:d.items,now,categories:userCategories(d,legacy),theme:d.theme??'neutral',tutorialDone:d.tutorialVersion===2};
}
export function changePreference(d,input,legacy=true){
 if(input.action==='saveCategory')setCategory(d,input.id,input.name,legacy);
 else if(input.action==='setTheme'){
  if(!Object.hasOwn(themes,input.theme))throw Error('Неизвестная тема.');
  d.theme=input.theme;
 } else if(input.action==='finishTutorial')d.tutorialVersion=2;
 else return false;
 return true;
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
 if (!title||title.length>300) throw Error('Введите задачу (до 300 знаков).');
 if (!choice(categories,x.category)||!choice(levels,x.priority)||!choice(repeats,x.repeat)) throw Error('Проверьте категорию, важность и повтор.');
 const due=x.due?parseLocal(x.due):null;
 if (x.due&&!due) throw Error('Проверьте дату и время.');
 if(x.repeat!=='none'&&!due) throw Error('Для повтора укажите дату и время.');
 return {title,category:x.category,priority:x.priority,repeat:x.repeat,due};
}
export function infer(input,now=Date.now(),categories=cats) {
 let title=input.trim();const s=title.toLowerCase().replace(/ё/g,'е');
 const bins=[
 ['personal',/(?:^|\s)(?:личн|семь|мам|пап|друз)/iu],
 ['shots',/шотск|бар[- ]менедж|дегустац|настойк/iu],
 ['market',/маркетн|прайс|пюре|сироп|кордиал/iu],
 ['steel',/столярн|нержав|металлоконструк/iu],
 ['design',/дизайн|слайд|инфографик|логотип|макет/iu]];
 const parts=title.split(/[,;:]/u);
 const label=normalized(parts[0].trim()).replace(/^категория\s*[—-]?\s*/u,'');
 const named=Object.entries(categories).find(([,v])=>normalized(v)===label);
 if(named&&parts.length>1)title=parts.slice(1).join(',').trim()||title;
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
 const tim=s.match(/(?:^|\s|т)([01]?\d|2[0-3]):([0-5]\d)(?=\s|[,.;!?]|$)/u);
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
 const rel=s.match(/через\s+(\d{1,3})\s*(минут\S*|час\S*|дн\S*|день|сут\S*|недел\S*)/u);
 if (!date&&rel){let factor=/^мин/u.test(rel[2])?1:/^час/u.test(rel[2])?60:/^нед/u.test(rel[2])?10080:1440;due=Math.floor((now+(+rel[1])*factor*min)/min)*min;}
 let repeat=/кажд\S*\s+(?:день|ежеднев)|ежедневно/u.test(s)?'daily':/по будням/u.test(s)?'weekdays':/кажд\S*\s+месяц|ежемесячно/u.test(s)?'monthly':/кажд\S*\s+недел|еженедельно|кажд\S*\s+(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресень)/u.test(s)?'weekly':'none';
 if(!due&&tim&&(repeat==='daily'||repeat==='weekdays'||repeat==='weekly'||repeat==='monthly')){
   due=parseLocal(t.slice(0,10)+'T'+at);
   if(due<now)due+=day;
   if(repeat==='weekdays')while([0,6].includes(new Date(due+msk).getUTCDay()))due+=day;
 }
 if(!due) repeat='none';
 // Remove explicit comma-delimited metadata at the beginning, preserving the requested action.
 title=title.replace(/^(?:(?:категория\s*[:—-]?\s*)?(?:личное|шотские(?: задачи)?|маркетные(?: задачи)?|столярные(?: задачи)?|дизайн|марлины|паник[её]ры|стартроны|очень важно|срочно|важно)\s*[,;:]\s*)+/iu,'').trim()||title;
 return {title:title.slice(0,300),category,priority,repeat,due};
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
