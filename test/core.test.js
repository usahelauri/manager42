import test from 'node:test';
import assert from 'node:assert/strict';
import {cats,infer,local,parseLocal,taskFields,newTask,complete,nextDue,reminder,quiet,today,upcomingDays,sortCategory,changePreference,profileState,InputError} from '../tgcloud/lib/core.js';
const time=parseLocal;
const base={title:'Прайс',category:'market',priority:'red',repeat:'none',due:'2026-12-15T16:00'};
const make=(o={})=>newTask(taskFields({...base,...o}),'7',time('2026-12-07T10:00'));
test('Russian quick capture proposes category, level and Moscow deadline',()=>{
 const f=infer('Маркетные, очень важно, к пятнице обновить прайс',time('2026-12-08T15:00'));
 assert.deepEqual(f,{title:'обновить прайс',category:'market',priority:'red',repeat:'none',due:time('2026-12-11T23:59')});
 assert.equal(infer('дизайн, паникёры, макет завтра в 09:30',time('2026-12-08T15:00')).priority,'yellow');
 assert.equal(local(infer('дизайн, макет завтра в 09:30',time('2026-12-08T15:00')).due),'2026-12-09T09:30');
 assert.equal(infer('позвонить маме').due,null);
});
test('recurring text, date-only and relative times',()=>{
 const now=time('2026-12-08T15:00');
 assert.equal(infer('Шотские задачи, каждый понедельник в 10:00 проверить бар',now).repeat,'weekly');
 assert.equal(local(infer('каждый день в 10:00 сверить заявки',now).due),'2026-12-09T10:00');
 assert.equal(local(infer('поставить через 3 часа',now).due),'2026-12-08T18:00');
 assert.equal(time('2026-02-31T12:00'),null);
});
test('all seven alerts, no alerts after completion, stale buttons ignored',()=>{
 const t=make();
 const deltas=[10080,4320,2880,1440,360,60,15];
 for(const d of deltas)assert.equal(reminder(t,t.due-d*60000)?.id,'7:1:r:'+d);
 assert.equal(complete(t,2,t.due),false);
 assert.equal(complete(t,1,t.due),true);
 assert.equal(reminder(t,t.due+3600000),null);
});
test('one overdue slot per Moscow day without changing category or importance',()=>{
 const t=make({due:'2026-12-15T00:15'});
 assert.equal(quiet(time('2026-12-15T01:00')),true);
 assert.equal(quiet(time('2026-12-15T09:00')),false);
 assert.equal(reminder(t,time('2026-12-15T00:15'))?.id,'7:1:late-day:2026-12-15');
 assert.equal(reminder(t,time('2026-12-15T01:15')),null);
 assert.equal(reminder(t,time('2026-12-15T09:00')),null);
 assert.equal(reminder(t,time('2026-12-15T09:15')),null);
 assert.equal(reminder(t,time('2026-12-16T00:15'))?.id,'7:1:late-day:2026-12-16');
 const overnight=make({due:'2026-12-15T04:30'});
 assert.equal(reminder(overnight,time('2026-12-15T09:00')),null);
 assert.equal(reminder(overnight,time('2026-12-15T09:15'))?.id,'7:1:late-day:2026-12-15');
 assert.equal(t.category,'market');assert.equal(t.priority,'red');
});
test('recurrence rolls exactly one occurrence; monthly day remains anchored',()=>{
 const t=make({repeat:'weekly'});
 assert.equal(complete(t,1,time('2026-12-15T14:00')),true);
 assert.equal(local(t.due),'2026-12-22T16:00');
 assert.equal(complete(t,1,time('2026-12-15T14:00')),false);
 const a=nextDue(time('2027-01-31T14:00'),'monthly',31);
 assert.equal(local(a),'2027-02-28T14:00');
 assert.equal(local(nextDue(a,'monthly',31)),'2027-03-31T14:00');
});
test('today and no-date tasks respect Moscow midnight',()=>{
 const t=make({due:'2026-12-15T00:15'});
 assert.equal(today(t,time('2026-12-14T23:59')),false);
 assert.equal(today(t,time('2026-12-15T00:01')),true);
 const u=make({due:''});
 assert.equal(reminder(u,time('2026-12-16T00:01')),null);
 assert.throws(()=>taskFields({...base,repeat:'daily',due:''}),/время/);
});
test('category sorting defaults to nearest deadline and is a per-profile preference',()=>{
 const tasks=[{id:'later',priority:'red',due:50},{id:'soon',priority:'green',due:30},{id:'none',priority:'yellow',due:null},{id:'another',priority:'red',due:40}];
 assert.deepEqual(sortCategory(tasks).map(x=>x.id),['soon','another','later','none']);
 assert.deepEqual(sortCategory(tasks,'priority').map(x=>x.id),['another','later','none','soon']);
 assert.equal(tasks[0].id,'later');
 const a={items:[]},b={items:[]};assert.equal(profileState(a,0).categorySort,'deadline');
 assert.equal(changePreference(a,{action:'setCategorySort',sort:'priority'}),true);
 assert.equal(profileState(a,0).categorySort,'priority');assert.equal(profileState(b,0).categorySort,'deadline');
 assert.throws(()=>changePreference(a,{action:'setCategorySort',sort:'other'}),InputError);
});

test('upcoming buckets use three Moscow calendar days and re-bucket a moved deadline',()=>{
 const now=time('2026-12-08T23:58');
 const task=(id,date,done=false)=>({id,due:date?time(date):null,done,priority:'green'});
 const moved=task('tomorrow','2026-12-09T10:00');
 const tasks=[task('soon','2026-12-08T23:59'),moved,task('later','2026-12-10T11:00'),task('absent',null),task('old','2026-12-07T11:00'),task('far','2026-12-11T11:00'),task('done','2026-12-09T20:00',true)];
 const get=at=>upcomingDays(tasks,at).map(d=>[d.date,d.items.map(t=>t.id)]);
 assert.deepEqual(get(now),[['2026-12-08',['soon']],['2026-12-09',['tomorrow']],['2026-12-10',['later']]]);
 moved.due=time('2026-12-08T23:50');
 assert.deepEqual(get(now),[['2026-12-08',['tomorrow','soon']],['2026-12-09',[]],['2026-12-10',['later']]]);
 assert.deepEqual(get(time('2026-12-09T00:01')), [['2026-12-09',[]],['2026-12-10',['later']],['2026-12-11',['far']]]);
});
test('Russian deadlines separate dotted clock times from dates, including both real voice drafts',()=>{
 const now=time('2026-12-08T22:59');
 const base='Столярные задачи сделать анализ конкурентов по ценам ';
 for(const suffix of ['до понедельника 21.00','до 14 декабря 21.00','до четырнадцатого декабря в девять вечера','до 14/12/2026 21.00','14.12.2026 в 21','2026-12-14T21:00','до 14 декабря 21ч00']){
  const f=infer(base+suffix,now);
  assert.equal(local(f.due),'2026-12-14T21:00',suffix);
  assert.equal(f.category,'steel');
 }
 assert.equal(local(infer('Проверить цены до 14 декабря в 09.05',now).due),'2026-12-14T09:05');
 assert.equal(local(infer('Проверить цены до 14.12',now).due),'2026-12-14T23:59');
 assert.equal(local(infer('Проверить цены через два дня',now).due),'2026-12-10T22:59');
 assert.equal(local(infer('Проверить цены в среду 21.30',now).due),'2026-12-09T21:30');
 assert.equal(local(infer('Проверить цены до 3 января',now).due),'2027-01-03T23:59');
 assert.throws(()=>infer('Сдать отчет 31 февраля 21.00',now),/Такой даты нет/);
 assert.throws(()=>infer('Сдать отчет до понедельника 25.00',now),/Проверьте время/);
 assert.throws(()=>infer('Сдать отчет 14 декабря в 21:00 или 22:30',now),/одно время/);
 assert.throws(()=>infer('Столярные задачи до 14 декабря 21.00',now),/напишите, что нужно сделать/);
});
test('draft titles remove detached category and due fields without removing meaningful dates',()=>{
 const now=time('2026-12-08T23:13');
 for(const suffix of ['до 14 декабря 21.00','до понедельника 21.00.']){
  const item=infer('Столярные задачи сделать анализ конкурентов по ценам '+suffix,now);
  assert.equal(item.title,'сделать анализ конкурентов по ценам');
  assert.equal(item.category,'steel');
  assert.equal(local(item.due),'2026-12-14T21:00');
 }
 assert.equal(infer('К пятнице обновить прайс',now).title,'обновить прайс');
 assert.equal(infer('Позвонить завтра в 15:00 Маше',now).title,'Позвонить Маше');
 const meaningful=infer('Сверить отчёт за 14 декабря до 15 декабря в 09:30',now);
 assert.equal(meaningful.title,'Сверить отчёт за 14 декабря');assert.equal(local(meaningful.due),'2026-12-15T09:30');
 assert.equal(infer('Сверить отчёт за 14 декабря',now).due,null);
 assert.equal(infer('Сверить отчёт за 14 декабря',now).title,'Сверить отчёт за 14 декабря');
 const custom=infer('Категория Поставщики: позвонить Мише через час',now,{...cats,extra:'Поставщики'});
 assert.equal(custom.category,'extra');assert.equal(custom.title,'позвонить Мише');
 assert.equal(infer('Дизайн нового меню',now).title,'Дизайн нового меню');
 assert.equal(infer('Распечатать макет',now).title,'Распечатать макет');
});
test('recurring forms and spoken tasks calculate daily, weekdays, weekly and monthly deadlines from the rule',()=>{
 const now=time('2026-12-11T22:01');
 const field=(repeat,rule)=>taskFields({...base,due:undefined,repeat,rule},cats,now);
 assert.equal(local(field('daily',{time:'22:00'}).due),'2026-12-12T22:00');
 assert.equal(local(field('weekdays',{time:'22:00'}).due),'2026-12-14T22:00');
 assert.equal(local(field('weekly',{time:'22:00',weekday:'2'}).due),'2026-12-15T22:00');
 assert.equal(local(field('weekly',{time:'22:00',weekday:'0'}).due),'2026-12-13T22:00');
 assert.equal(local(taskFields({...base,repeat:'monthly',rule:{time:'16:00',monthDay:'31'}},cats,time('2027-02-01T10:00')).due),'2027-02-28T16:00');
 assert.throws(()=>field('weekly',{time:'22:00',weekday:''}),/день недели/);
 assert.throws(()=>field('monthly',{time:'22:00',monthDay:''}),/число месяца/);
 const daily=infer('Каждый день пройти 1200 шагов до десяти вечера',now);
 assert.equal(daily.title,'пройти 1200 шагов');assert.equal(local(daily.due),'2026-12-12T22:00');
 assert.equal(local(infer('По будням проверить остатки до 22',now).due),'2026-12-14T22:00');
 assert.equal(local(infer('Каждый месяц 15-го отправить отчёт до 22:00',now).due),'2026-12-15T22:00');
});
test('spoken category aliases and detached labels are routed without leaking into task titles',()=>{
 const now=time('2026-12-10T20:00');
 for(const [input,title] of [
  ['Прийти на стажировку. Категория: Шотский. Срок: 11 декабря 2026 в 18:00','Прийти на стажировку'],
  ['Прийти на стажировку завтра в 18:00, категория Шотский','Прийти на стажировку'],
  ['Шотский, завтра в 18:00 прийти на стажировку','прийти на стажировку'],
  ['В категории «Шотские задачи» завтра в 18:00 прийти на стажировку','прийти на стажировку'],
  ['Прийти на стажировку завтра в 18:00, в шотские задачи','Прийти на стажировку'],
 ]){
  const task=infer(input,now);assert.equal(task.title,title);assert.equal(task.category,'shots');
  assert.equal(local(task.due),'2026-12-11T18:00');
 }
 const personal=infer('Обновить прайс, категория Личные',now);
 assert.equal(personal.title,'Обновить прайс');assert.equal(personal.category,'personal');
 const custom=infer('Заказать лёд, категория «Закупка»',now,{...cats,custom:'Закупка'});
 assert.equal(custom.title,'Заказать лёд');assert.equal(custom.category,'custom');
 assert.equal(infer('Переписать раздел Дизайн нового меню',now).title,'Переписать раздел Дизайн нового меню');
 assert.throws(()=>infer('Категория Шотский, завтра в 18:00',now),/что нужно сделать/);
 assert.throws(()=>infer('Личные, обновить прайс, категория Шотский',now),/одну категорию/);
});
test('daily tasks retain their before-deadline behavior on the Moscow day and use daily overdue slots',()=>{
 const t=make({repeat:'daily'});
 for(const days of [7,3,2,1])assert.equal(reminder(t,t.due-days*24*60*60000),null);
 for(const lead of [360,60,15])assert.equal(reminder(t,t.due-lead*60000)?.lead,lead);
 assert.equal(reminder(t,t.due+60000)?.late,true);
 assert.equal(reminder(make({repeat:'weekly'}),t.due-24*60*60000)?.lead,1440);
 assert.equal(reminder(make({repeat:'weekdays'}),t.due-24*60*60000)?.lead,1440);
 const overnight=make({repeat:'daily',due:'2026-12-15T00:14'});
 assert.equal(reminder(overnight,time('2026-12-14T23:59')),null);
 assert.equal(reminder(overnight,time('2026-12-15T00:00')),null);
 assert.equal(reminder(make({repeat:'daily',due:'2026-12-15T00:16'}),time('2026-12-15T00:01'))?.lead,15);
});

test('completed-late tasks are exclusively archived; bulk delete validates exact personal records',async()=>{
 const {taskSections,removeTaskBatch}=await import('../tgcloud/lib/core.js');
 const now=time('2026-12-15T17:00');
 const late={...make(),id:'late'}, done={...make(),id:'done'}, future={...make({due:'2026-12-16T18:00'}),id:'future'}, noDate={...make({due:''}),id:'none'}, delegated={...make(),id:'delegate',delegated:true};
 assert.equal(complete(done,1,now),true);
 const items=[late,done,future,noDate,delegated];
 const ref=({id,occ,rev})=>({id,occ,rev});
 assert.deepEqual(taskSections(items,now).done.map(t=>t.id),['done']);
 assert.deepEqual(taskSections(items,now).late.map(t=>t.id),['late','delegate']);
 assert.throws(()=>removeTaskBatch(items,'late',[ref(late),ref(delegated)],now),InputError);
 assert.throws(()=>removeTaskBatch(items,'done',[ref(late)],now),InputError);
 assert.throws(()=>removeTaskBatch(items,'late',[{...ref(late),rev:9}],now),InputError);
 assert.throws(()=>removeTaskBatch(items,'late',[ref(late),ref(late)],now),InputError);
 assert.equal(items.length,5);
 assert.equal(removeTaskBatch(items,'done',[ref(done)],now),1);
 assert.equal(removeTaskBatch(items,'late',[ref(late)],now),1);
 assert.deepEqual(items.map(t=>t.id),['future','none','delegate']);
});
