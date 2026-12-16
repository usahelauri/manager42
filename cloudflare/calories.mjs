export class CaloriesError extends Error{}
const bad=text=>{throw new CaloriesError(text);};
const own=(o,k)=>Object.hasOwn(o,k);
export function calorieClock(now){
 const stamp=new Date(now+3*3600000).toISOString();
 return {day:stamp.slice(0,10),report:stamp.slice(11,16)==='23:59'};
}
const empty=()=>({meals:[],expense:null,rev:0,delivery:{},seq:0});
const base=2000;
function number(raw,min,max,message){
 if((typeof raw!=='number'&&typeof raw!=='string')||!/^\d{1,5}(?:[.,]\d{1,2})?$/.test(String(raw).trim()))bad(message);
 const v=Number(String(raw).trim().replace(',','.'));
 if(!Number.isFinite(v)||v<min||v>max)bad(message);
 return v;
}
function meal(input){
 const title=typeof input.title==='string'?input.title.trim().replace(/\s+/gu,' '):'';
 if(!title||title.length>90||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title))bad('Введите название блюда, до 90 символов.');
 return {title,grams:number(input.grams,0.01,10000,'Введите вес больше нуля, до 10 000 г.'),
  kcal:number(input.kcal,0,20000,'Введите калории за всю порцию, от 0 до 20 000 ккал.')};
}
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
export function calorieSummary(record){
 const intake=round(record.meals.reduce((sum,row)=>sum+row.kcal,0));
 const expense=record.expense;
 const expenditure=expense===null?null:expense.mode==='total'?expense.kcal:base+expense.kcal;
 return {intake,expenditure, balance:expenditure===null?null:round(intake-expenditure), complete:record.meals.length>0&&expense!==null};
}
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const n=x=>fmt.format(x);
export function reportText(day,record){
 const title='Отчёт Михаила · '+day.split('-').reverse().join('.');
 const s=calorieSummary(record);
 if(!s.complete)return title+'\n\nОтчёт не заполнен.';
 const rows=record.meals.map(m=>'• '+m.title+' · '+n(m.grams)+' г · '+n(m.kcal)+' ккал');
 const cost=record.expense.mode==='total'
  ?'Общий расход по устройству: '+n(s.expenditure)+' ккал'
  :'Активный расход: '+n(record.expense.kcal)+' ккал\nБазовый расход (оценка): '+n(base)+' ккал\nВсего потрачено: '+n(s.expenditure)+' ккал';
 const outcome=s.balance<0?'Дефицит: '+n(-s.balance)+' ккал':s.balance>0?'Профицит: '+n(s.balance)+' ккал':'Баланс: 0 ккал';
 return [title,rows.join('\n'),'Всего съедено: '+n(s.intake)+' ккал\n'+cost+'\n'+outcome].join('\n\n');
}
function diary(state){return state.calories??={days:{},recipient:null,started:null};}
function snapshot(d,day){
 const record=d.days[day]??empty();
 const {meals,expense,rev}=record;
 const delivery=Object.values(record.delivery).some(v=>v.key==='v'+rev&&v.status==='sent');
 return {day,meals:meals,expense,rev,shared:Boolean(d.recipient),sent:delivery,...calorieSummary(record),preview:reportText(day,record)};
}
function getDay(d,day){return d.days[day]??=empty();}
export function makeCalories({owner,read,mutate,send,canReceive,now=Date.now}){
 const ownerOnly=actor=>{if(!owner||actor!==owner)bad('Раздел доступен только владельцу.');};
 function setRecipient(actor,to){
  ownerOnly(actor);
  if(!Number.isSafeInteger(to)||to<=0||to===owner)bad('Нужен Telegram ID приглашённого участника.');
  return (async()=>{
   if(!await canReceive(to,true))bad('Этот ID не совпадает с Ромой в списке исполнителей.');
   await mutate(owner,state=>{const d=diary(state);d.recipient=to;d.started??=calorieClock(now()).day;});
  })();
 }
 async function deliver(day,force,expected){
  const before=diary(await read(owner));
  if(!force&&(!before.started||before.days[day]?.autoDone))return {sent:0,already:0,failed:0};
  const verified=before.recipient&&await canReceive(before.recipient,false);
  const reserved=await mutate(owner,state=>{
   const d=diary(state), record=getDay(d,day), s=calorieSummary(record);
   if(force&&(expected!==record.rev||!s.complete))bad('Заполните еду и расход или обновите итог перед отправкой.');
   if(!force&&record.autoDone)return null;
   const key=s.complete?'v'+record.rev:'incomplete';
   const targets=[owner,...(verified&&d.recipient===before.recipient?[d.recipient]:[])];
   const pending=targets.filter(id=>{
    if(!own(record.delivery,id))return true;
    const previous=record.delivery[id];
    // A prior send (even an older revision) is not repeated automatically.
    // Retry only confirmed rejections; pending/unknown may have reached Telegram.
    return previous.status==='rejected'||(force&&previous.key!==key);
   });
   if(!force)record.autoDone=true;
   for(const id of pending)record.delivery[id]={key,status:'pending'};
   return {pending,already:targets.length-pending.length,key,text:reportText(day,record),blocked:d.recipient&&targets.length===1?1:0};
  });
  if(!reserved)return {sent:0,already:0,failed:0};
  const {pending,already,key,text,blocked}=reserved;
  const result={sent:0,already,failed:blocked};
  await Promise.all(pending.map(async id=>{
   let status='sent';
   try{await send({chat_id:id,text});result.sent++;}
   catch(e){status=e?.error_code?'rejected':'unknown';result.failed++;}
   await mutate(owner,state=>{
    const row=diary(state).days[day]?.delivery[id];
    if(row?.key===key&&row.status==='pending'){row.status=status;}
   });
  }));
  return result;
 }
 async function endpoint(actor,input){
  ownerOnly(actor);
  const {day}=calorieClock(now());
  const action=input?.action;
  if(action==='list')return snapshot(diary(await read(owner)),day);
  if(input?.day!==day)bad('Начался новый день. Обновите отчёт.');
  if(action==='send'){
   const result=await deliver(day,true,input.rev);
   return {...snapshot(diary(await read(owner)),day),result};
  }
  if(!['saveMeal','deleteMeal','expense'].includes(action))bad('Неизвестное действие.');
  return mutate(owner,state=>{
   const d=diary(state), record=getDay(d,day);
   if(record.rev!==input.rev)bad('Отчёт изменился. Обновите страницу и повторите.');
   if(action==='saveMeal'){
    const v=meal(input);
    if(input.id!=null){
     const old=record.meals.find(x=>x.id===input.id);
     if(!old)bad('Блюдо не найдено.');
     Object.assign(old,v);
    }else{
     if(record.meals.length>=25)bad('В отчёте может быть не больше 25 позиций за день.');
     record.meals.push({...v,id:String(++record.seq)});
    }
   }else if(action==='deleteMeal'){
    const i=record.meals.findIndex(x=>x.id===input.id);
    if(i<0)bad('Блюдо не найдено.');record.meals.splice(i,1);
   }else{
    if(!['active','total'].includes(input.mode))bad('Выберите вид расхода.');
    record.expense={mode:input.mode,kcal:number(input.kcal,0,20000,'Введите расход от 0 до 20 000 ккал.')};
   }
   d.started??=day;
   for(const date of Object.keys(d.days))if(Date.parse(day)-Date.parse(date)>90*86400000)delete d.days[date];
   record.rev++;
   return snapshot(d,day);
  });
 }
 async function scheduled(at=now()){
  const {day,report}=calorieClock(at);
  if(owner&&report)await deliver(day,false);
 }
 return {endpoint,scheduled,setRecipient};
}
