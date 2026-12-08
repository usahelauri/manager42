import test from 'node:test';
import assert from 'node:assert/strict';
import {infer,local,parseLocal,taskFields,newTask,complete,nextDue,reminder,quiet,today,upcomingDays,sortCategory,changePreference,profileState,InputError} from '../tgcloud/lib/core.js';
const time=parseLocal;
const base={title:'Прайс',category:'market',priority:'red',repeat:'none',due:'2026-12-15T16:00'};
const make=(o={})=>newTask(taskFields({...base,...o}),'7',time('2026-12-07T10:00'));
test('Russian quick capture proposes category, level and Moscow deadline',()=>{
 const f=infer('Маркетные, очень важно, к пятнице обновить прайс',time('2026-12-08T15:00'));
 assert.deepEqual(f,{title:'к пятнице обновить прайс',category:'market',priority:'red',repeat:'none',due:time('2026-12-11T23:59')});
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
test('quiet hours and overdue hourly without changing category or importance',()=>{
 const t=make({due:'2026-12-15T00:15'});
 assert.equal(quiet(time('2026-12-15T01:00')),true);
 assert.equal(quiet(time('2026-12-15T09:00')),false);
 assert.equal(reminder(t,time('2026-12-15T00:15'))?.id,'7:1:late:0');
 assert.equal(reminder(t,time('2026-12-15T01:15')),null);
 assert.equal(reminder(t,time('2026-12-15T09:00')),null);
 assert.equal(reminder(t,time('2026-12-15T09:15'))?.id,'7:1:late:9');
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
 assert.throws(()=>taskFields({...base,repeat:'daily',due:''}),/дату/);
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
