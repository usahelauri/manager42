import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
register('./mock-loader.mjs',import.meta.url);
const {sent,edited,reset}=await import('./mock-sdk.mjs');
const {default:message}=await import('../tgcloud/handlers/message.js');
const {default:callback}=await import('../tgcloud/handlers/callback_query.js');
const {default:app}=await import('../tgcloud/endpoints/tasks.js');
const {default:tick}=await import('../tgcloud/tasks/tick.js');
const {parseLocal}=await import('../tgcloud/lib/core.js');
const {bold,italic,reminderText}=await import('../tgcloud/lib/messages.js');
const owner=314159, ctx={initData:{user:{id:owner}}}, chat={id:owner,type:'private'};
const click=(data)=>callback({id:'cb',from:{id:owner},message:{chat,message_id:7},data});
test('bot drafts require confirmation, repeat callback does not duplicate, app edits and completes, nonowner denied',async()=>{
 reset();
 await message({chat,from:{id:owner},message_id:7,text:'Маркетные, важно, обновить прайс'});
 assert.equal((await app({action:'list'},ctx)).items.length,0);
 assert.match(sent[0].text,/Важная/);
 await click('confirm:7');await click('confirm:7');
 let d=await app({action:'list'},ctx);
 assert.equal(d.items.length,1);
 let item=d.items[0];
 d=await app({action:'edit',id:item.id,occ:item.occ,rev:item.rev,task:{title:item.title,category:'market',priority:'red',repeat:'none',due:'2026-12-10T12:00'}},ctx);
 assert.equal(d.items[0].priority,'red');
 await click('done:'+d.items[0].id+':'+item.occ); // stale button
 assert.equal((await app({action:'list'},ctx)).items[0].done,false);
 await click('done:'+d.items[0].id+':'+d.items[0].occ);
 assert.equal((await app({action:'list'},ctx)).items[0].done,true);
 await assert.rejects(app({action:'list'},{initData:{user:{id:1}}}),/Доступ/);
});
test('scheduler sends morning once, suppresses night alerts, weekly occurrence and evening button work',async()=>{
 reset();const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T12:00');
  let d=await app({action:'create',nonce:'example-request-01',task:{title:'Контрольный дедлайн',category:'shots',priority:'red',repeat:'weekly',due:'2026-12-09T01:15'}},ctx);
  const t=d.items[0];
  Date.now=()=>parseLocal('2026-12-09T01:15');await tick({});assert.equal(sent.length,0);
  Date.now=()=>parseLocal('2026-12-09T09:00');await tick({daily:'morning'});await tick({});
  assert.equal(sent.length,1);assert.match(sent[0].text,/Просрочено/);assert.match(sent[0].text,/На сегодня/);
  Date.now=()=>parseLocal('2026-12-09T09:15');await tick({});await tick({});
  assert.equal(sent.length,2);assert.match(sent[1].text,/ПРОСРОЧКА/);
  await click('done:'+t.id+':'+t.occ);
  Date.now=()=>parseLocal('2026-12-09T10:15');await tick({});
  assert.equal(sent.length,2);
  assert.equal((await app({action:'list'},ctx)).items[0].due,parseLocal('2026-12-16T01:15'));
  Date.now=()=>parseLocal('2026-12-09T21:30');await tick({daily:'evening'});await tick({});
  assert.equal(sent.length,3);assert.equal(sent[2].reply_markup.inline_keyboard[0][0].url,'https://t.me/fake_secretary_bot/tasks?startapp=plan');
 }finally{Date.now=old;}
});
test('late completions from app and bot are retained, recurring snapshots are isolated, only completed tasks can be removed',async()=>{
 reset();
 const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T12:00');
  const create=(nonce,title,category,due,repeat='none')=>app({action:'create',nonce,task:{title,category,priority:'green',repeat,due}},ctx);
  const a=(await create('archive-test-01','Подготовить бар','shots','2026-12-08T14:00','weekly')).items[0];
  const b=(await create('archive-test-02','Подготовить макет','design','2026-12-08T14:00')).items[1];
  Date.now=()=>parseLocal('2026-12-08T15:00');
  await click('done:'+a.id+':'+a.occ);
  await click('done:'+a.id+':'+a.occ); // stale Telegram button must not produce another snapshot
  let d=await app({action:'done',id:b.id,occ:b.occ},ctx);
  const archived=d.items.filter(x=>x.done);
  assert.deepEqual(archived.map(t=>t.category).sort(),['design','shots']);
  assert.ok(archived.every(t=>t.completed>t.due));
  assert.equal(d.items.find(t=>t.id===a.id).due,parseLocal('2026-12-15T14:00'));
  await assert.rejects(app({action:'deleteCompleted',id:a.id},ctx),/только завершённую/);
  await assert.rejects(app({action:'deleteCompleted',id:b.id},{initData:{user:{id:99}}}),/Доступ/);
  Date.now=()=>parseLocal('2027-04-20T14:00');
  await message({chat,from:{id:owner},message_id:112,text:'Проверить план'});
  await click('confirm:112');
  d=await app({action:'list'},ctx);
  assert.equal(d.items.filter(t=>t.done).length,2); // no 90-day expiration
  d=await app({action:'deleteCompleted',id:archived.find(t=>t.category==='shots').id},ctx);
  assert.equal(d.items.filter(t=>t.done).length,1);
  assert.ok(d.items.some(t=>t.id===a.id&&!t.done));
 }finally{Date.now=old;}
});
test('private scheduled reminders escalate by priority and rotate after the deadline',async()=>{
 reset();
 const {reminderLine,reminderVoiceCount}=await import('../tgcloud/lib/reminder-voice.js');
 const old=Date.now;
 const priorities=['green','yellow','red'];
 const leadValues=[10080,4320,2880,1440,360,60,15];
 const lines=new Set();
 for(const priority of priorities)for(let id=1;id<=100;id++){
  const t={priority,id:String(id),occ:1};
  const normal=leadValues.map(lead=>reminderLine(t,{lead}));
  const overdue=Array.from({length:14},(_,lateHour)=>reminderLine(t,{late:true,lateHour}));
  assert.equal(new Set(normal).size,7);
  assert.equal(new Set(overdue).size,14);
  [...normal,...overdue].forEach(x=>lines.add(x));
 }
 assert.equal(reminderVoiceCount,50);
 assert.equal(lines.size,50);
 for(const line of lines)assert.doesNotMatch(line,/формул|пит.лейн|финиш|последний круг|красный флаг|на орбиту/iu);
 for(const line of lines)assert.doesNotMatch(line,/бля[дт]|хуй|ху[еяё]в|пизд|[её]бан|за[её]б|про[её]б|долбо[её]б|мудак|гандон|засранец|раздолбай/iu);
 assert.ok([...lines].some(l=>l.startsWith('Ты обещал себе закончить к этому сроку.')));
 try{
  Date.now=()=>parseLocal('2026-12-01T10:00');
  const due=parseLocal('2026-12-09T17:00');
  for(const [i,priority] of priorities.entries())await app({action:'create',nonce:'tone-request-'+String(i),task:{title:'Тест тона '+priority,category:'personal',priority,repeat:'none',due:'2026-12-09T17:00'}},ctx);
  const items=(await app({action:'list'},ctx)).items;
  const firstLine=m=>m.text.split('\n')[0];
  for(const lead of [10080,1440,360,60,15]){
   const before=sent.length;
   Date.now=()=>due-lead*60000;
   await tick({});
   const out=sent.slice(before);
   assert.equal(out.length,3);
   for(const t of items){
    const m=out.find(m=>m.text.includes(bold(t.title.toUpperCase())));
    const markers={10080:'📅 Осталась неделя',1440:'📅 Остался 1 день',360:'⏳ Осталось 6 часов',60:'⏰ Остался 1 час',15:'⏱ Осталось 15 минут'};
    assert.equal(firstLine(m),bold('НАПОМИНАНИЕ · '+markers[lead]));
    assert.equal(m.text.split('\n').at(-1),italic((t.priority==='green'?'🙂':'🤨')+' «'+reminderLine(t,{lead})+'»'));
    assert.match(m.text,/\n\n<b>[^\n]*<\/b>\n\n<i>Категория: /u);
    assert.ok(m.text.includes({green:'🟢',yellow:'🟡',red:'🔴'}[t.priority]+' Важность: '));
    assert.equal(m.parse_mode,'HTML');
    assert.equal(m.reply_markup.inline_keyboard[0][0].callback_data,'done:'+t.id+':1');
    assert.equal(m.chat_id,owner);
    assert.equal(m.reply_markup.inline_keyboard.at(-1)[0].text,'Открыть задачи');
   }
  }
  Date.now=()=>due;
  await tick({});
  const prior=new Map(items.map(t=>[t.id,sent.slice(-3).find(m=>m.text.includes(bold(t.title.toUpperCase()))).text.split('\n').at(-1)]));
  await click('done:'+items[0].id+':1');
  Date.now=()=>due+3600000;
  let before=sent.length;
  await tick({});
  assert.equal(sent.length,before);
  Date.now=()=>due+24*3600000;
  await tick({});
  assert.equal(sent.length-before,2);
  assert.ok(sent.slice(before).every(m=>!m.text.includes(bold(items[0].title.toUpperCase()))));
  for(const t of items.slice(1)){
   const m=sent.slice(before).find(m=>m.text.includes(bold(t.title.toUpperCase())));
   assert.match(m.text,/ПРОСРОЧКА/);
   assert.equal(firstLine(m),bold('НАПОМИНАНИЕ · 🚨 ПРОСРОЧКА'));
   assert.notEqual(m.text.split('\n').at(-1),prior.get(t.id));
  }
 }finally{Date.now=old;}
});
test('allowlisted accounts do not share tasks, drafts, categories, theme, onboarding, notifications or archives',async()=>{
 reset();
 const guest=271828, guestCtx={initData:{user:{id:guest}}}, guestChat={id:guest,type:'private'};
 const other={initData:{user:{id:99}}};
 const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T12:00');
  const due='2026-12-08T12:15';
  const create=(c,nonce,title,category)=>app({action:'create',nonce,task:{title,category,priority:'green',repeat:'none',due}},c);
  let profile=await create(ctx,'private-oleg-1','Личное владельца','personal');
  const ownerId=profile.items[0].id;
  const firstGuest=await app({action:'list'},guestCtx);
  assert.deepEqual(Object.values(firstGuest.categories),['Личное','Работа','Досуг']);
  assert.equal(firstGuest.items.length,0);assert.equal(firstGuest.theme,'neutral');
  await assert.rejects(app({action:'list'},other),/Доступ/);
  await assert.rejects(app({action:'done',id:ownerId,occ:1,owner},guestCtx),/не актуальна/);
  profile=await app({action:'saveCategory',name:'Проекты'},guestCtx);
  const cat=Object.keys(profile.categories).find(k=>profile.categories[k]==='Проекты');
  assert.match(cat,/^custom-/u);
  await create(guestCtx,'private-guest-1','Личное гостя',cat);
  await app({action:'saveCategory',id:cat,name:'Мои проекты'},guestCtx);
  await app({action:'setTheme',theme:'dark'},guestCtx);
  await app({action:'finishTutorial'},guestCtx);
  await message({chat:guestChat,from:{id:guest},message_id:7,text:'Мои проекты, проверить заявку'});
  assert.match(sent.at(-1).text,/Категория: Мои проекты/);
  await click('confirm:7'); // owner's click cannot confirm guest draft with the same Telegram message id
  await callback({id:'cb2',from:{id:guest},message:{chat:guestChat,message_id:7},data:'confirm:7'});
  const g=await app({action:'list'},guestCtx), o=await app({action:'list'},ctx);
  assert.deepEqual(g.items.map(t=>[t.title,t.category]),[['Личное гостя',cat],['проверить заявку',cat]]);
  assert.equal(g.categories[cat],'Мои проекты');assert.equal(g.theme,'dark');assert.equal(g.tutorialDone,true);
  assert.deepEqual(o.items.map(t=>t.title),['Личное владельца']);
  assert.equal(o.categories[cat],undefined);assert.equal(o.theme,'neutral');assert.equal(o.tutorialDone,false);
  await tick({});
  const alerts=sent.filter(m=>m.text.includes('НАПОМИНАНИЕ ·'));
  assert.equal(alerts.length,2);
  assert.match(alerts.find(m=>m.chat_id===owner).text,/ЛИЧНОЕ ВЛАДЕЛЬЦА/);
  assert.match(alerts.find(m=>m.chat_id===guest).text,/ЛИЧНОЕ ГОСТЯ/);
  await app({action:'done',id:g.items[0].id,occ:g.items[0].occ},guestCtx);
  assert.equal((await app({action:'list'},ctx)).items[0].done,false);
 }finally{Date.now=old;}
});

test('morning digest includes active drafts without deadlines, omitting completed ones',async()=>{
 reset();
 const {digest}=await import('../tgcloud/lib/messages.js');
 const orig=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-09T09:00');
  const create=(nonce,title)=>app({action:'create',nonce,task:{title,category:'personal',priority:'green',repeat:'none',due:''}},ctx);
  await create('pending-no-due-1','Назначить встречу');
  const profile=await create('done-no-due-01','Закрыто без срока');
  await app({action:'done',id:profile.items[1].id,occ:profile.items[1].occ},ctx);
  await tick({daily:'morning'});
  assert.match(sent[0].text,/<b>Назначить дедлайн · 1<\/b>\n\n<i>• Назначить встречу<\/i>/);
  assert.doesNotMatch(sent[0].text,/Закрыто без срока/);
  assert.doesNotMatch(digest({items:[]},Date.now()),/Назначить дедлайн/);
 }finally{Date.now=orig;}
});

test('Telegram rejects incomplete and invalid capture, formats a genuine draft, and saves only once',async()=>{
 reset();
 const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T12:00');
  const msg=(message_id,text)=>message({chat,from:{id:owner},message_id,text});
  await msg(20,'/start');
  assert.match(sent.at(-1).text,/<b>Привет/);assert.match(sent.at(-1).text,/Церемониться с вами не буду/);
  const errors=[
   ['',/что нужно сделать/],
   ['Личное, завтра 12:00',/что нужно сделать/],
   ['Позвонить 31.02.2027 в 12:00',/Такой даты нет/],
   ['Позвонить завтра в 24:80',/Проверьте время/],
   ['Позвонить в 13:15',/нужен день/],
   ['Помыть посуду каждый день',/Для повтора укажите время/],
   ['Позвонить завтра через 30 минут',/один срок/]
  ];
  for(const [i,[text,error]] of errors.entries()){
   await msg(21+i,text);assert.match(sent.at(-1).text,error);
   assert.deepEqual(sent.at(-1).reply_markup.inline_keyboard.flat().map(b=>b.text),['Открыть задачи']);
   await click('confirm:'+(21+i));
  }
  assert.deepEqual((await app({action:'list'},ctx)).items,[]);
  await msg(40,'Личное, сравнить A < B & C > D завтра в 15:30');
  assert.equal(sent.at(-1).parse_mode,'HTML');
  assert.match(sent.at(-1).text,/<b>Проверьте перед сохранением.<\/b>\n\n\n<i>Задача: .*A &lt; B &amp; C &gt; D\nКатегория/);
  await click('confirm:40');await click('confirm:40');
  assert.equal((await app({action:'list'},ctx)).items.length,1);
 }finally{Date.now=old;}
});
test('form validates dates and enum values; stale edits do not overwrite and repeated save does not duplicate',async()=>{
 reset();
 const task={title:'Проверить поставку',category:'market',priority:'green',repeat:'none',due:'2026-12-09T15:00'};
 const send=(data,nonce='valid-task-nonce')=>app({action:'create',nonce,task:{...task,...data}},ctx);
 await assert.rejects(app(null,ctx),/прочитать действие/);
 await assert.rejects(send({due:'2026-02-31T12:00'}),/дату и время/);
 await assert.rejects(send({due:0}),/дату и время/);
 await assert.rejects(send({title:'???'}),/Введите задачу/);
 await assert.rejects(send({category:'missing'}),/категорию/);
 await assert.rejects(send({due:null,repeat:'daily'}),/Для повтора/);
 await assert.rejects(send({},['valid-task-nonce']),/Повторите сохранение/);
 const first=(await send({})).items[0];
 assert.equal((await send({})).items.length,1);
 await app({action:'edit',id:first.id,rev:first.rev,occ:first.occ,task:{...task,title:'Уточнить поставку'}},ctx);
 await assert.rejects(app({action:'edit',id:first.id,rev:first.rev,occ:first.occ,task},ctx),/Задача изменилась/);
 assert.equal((await app({action:'list'},ctx)).items[0].title,'Уточнить поставку');
});
test('maximum morning report stays within Telegram text limit',async()=>{
 const {digest}=await import('../tgcloud/lib/messages.js');
 const now=parseLocal('2026-12-08T08:00'), due=parseLocal('2026-12-08T10:00'), late=parseLocal('2026-12-07T10:00');
 const data={items:Array.from({length:250},(_,i)=>({title:'&'.repeat(98),due:i%3===0?due:i%3===1?late:null,created:now,done:false}))};
 const raw=digest(data,now).replace(/<\/?[bi]>/gu,'').replace(/&amp;/gu,'&');
 assert.ok(raw.length<4096);
});

test('Telegram always offers the app and preserves the confirmation buttons only while needed',async()=>{
 reset();
 const msg=(message_id,text)=>message({chat,from:{id:owner},message_id,text});
 const buttons=r=>r.reply_markup.inline_keyboard.flat().map(b=>b.text);
 await msg(65,'/help');assert.deepEqual(buttons(sent.at(-1)),['Открыть задачи']);
 await msg(66,undefined);assert.deepEqual(buttons(sent.at(-1)),['Открыть задачи']);
 await msg(67,'Личное, разобрать почту');
 assert.deepEqual(buttons(sent.at(-1)),['Подтвердить','Исправить черновик','Отправить заново','Открыть задачи']);
 await click('confirm:67');
 assert.deepEqual(buttons(sent.at(-1)),['Открыть задачи']);
 assert.deepEqual(buttons(edited.at(-1)),['Открыть задачи']);
});
test('both reported deadlines become identical voice or text drafts without auto-saving',async()=>{
 reset();const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T22:59');
  const prefix='Столярные задачи сделать анализ конкурентов по ценам ';
  const spoken=prefix+'до понедельника 21.00.';
  await message({chat,from:{id:owner},message_id:503,text:spoken},{transcript:spoken});
  await message({chat,from:{id:owner},message_id:504,text:prefix+'до 14 декабря 21.00'});
  assert.equal(sent.length,2);
  assert.match(sent[0].text,/Расшифровка:.*понедельника 21.00/);
  for(const reply of sent){
   assert.match(reply.text,/Задача: сделать анализ конкурентов по ценам\nКатегория: Столярные задачи/);
   assert.match(reply.text,/Срок: 14\.12\.2026 в 21:00/);
   assert.equal(reply.reply_markup.inline_keyboard[0][0].text,'Подтвердить');
  }
  assert.equal((await app({action:'list'},ctx)).items.length,0);
 }finally{Date.now=old;}
});
test('reminders have no quick reschedule, old buttons cannot move tasks, ordinary editing keeps missed history',async()=>{
 reset();const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T10:00');
  const task={title:'Сверить заявки',category:'personal',priority:'green',repeat:'none',due:'2026-12-08T15:00'};
  const d=await app({action:'create',nonce:'resched-overdue-001',task},ctx);
  const t=d.items[0];
  Date.now=()=>parseLocal('2026-12-08T15:00');await tick({});
  assert.equal(sent.length,1);
  assert.deepEqual(sent[0].reply_markup.inline_keyboard.map(row=>row.map(button=>button.text)),[['✓ Выполнено'],['Открыть задачи']]);
  await click('move:'+t.id+':'+t.occ);
  assert.equal((await app({action:'list'},ctx)).items[0].due,t.due);
  assert.deepEqual(edited.at(-1).reply_markup.inline_keyboard.map(row=>row.map(button=>button.text)),[['✓ Выполнено'],['Открыть задачи']]);
  const ids={id:t.id,occ:t.occ,rev:t.rev};
  await assert.rejects(app({action:'reschedule',...ids,due:'2026-12-09T15:00'},ctx),/измените срок в карточке/);
  const changed=await app({action:'edit',...ids,task:{...task,due:'2026-12-09T15:00'}},ctx);
  const shifted=changed.items[0];assert.equal(shifted.due,parseLocal('2026-12-09T15:00'));assert.equal(shifted.lastMissedDue,t.due);
  await assert.rejects(app({action:'edit',...ids,task},ctx),/изменилась/);
  Date.now=()=>parseLocal('2026-12-09T14:00');await tick({});
  assert.match(sent.at(-1).text,/Предыдущий срок сорван/);
 }finally{Date.now=old;}
});
test('draft edit deep link is private, prefilled and saves the corrected task exactly once',async()=>{
 reset();const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T10:00');
  await message({chat,from:{id:owner},message_id:53,text:'Разработка завтра в 13:00'});
  assert.equal(sent[0].reply_markup.inline_keyboard[1][0].url,'https://t.me/fake_secretary_bot/tasks?startapp=draft_53');
  const id='53', other={initData:{user:{id:271828}}};
  assert.equal((await app({action:'getDraft',id},ctx)).draft.title,'Разработка');
  assert.equal((await app({action:'list'},ctx)).items.length,0);
  await assert.rejects(app({action:'getDraft',id},other),/черновик уже закрыт/);
  const fixed={action:'saveDraft',id,task:{title:'Проверить новую поставку',category:'market',priority:'yellow',repeat:'none',due:'2026-12-09T16:00'}};
  await app(fixed,ctx);await app(fixed,ctx);await click('confirm:53');
  const saved=(await app({action:'list'},ctx)).items;
  assert.equal(saved.length,1);assert.equal(saved[0].title,'Проверить новую поставку');
  assert.equal(saved[0].due,parseLocal('2026-12-09T16:00'));assert.equal(saved[0].priority,'yellow');
  await assert.rejects(app({action:'getDraft',id},ctx),/черновик уже закрыт/);
 } finally {Date.now=old;}
});
test('weekly rule survives an edit; a retired announcement is not sent',async()=>{
 reset();const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-11T08:55');
  let d=await app({action:'create',nonce:'rule-without-date',task:{title:'Проверить склад',category:'personal',priority:'green',repeat:'weekly',rule:{time:'22:00',weekday:5}}},ctx);
  let t=d.items[0];assert.equal(t.due,parseLocal('2026-12-11T22:00'));
  Date.now=()=>parseLocal('2026-12-11T09:00');await tick({daily:'morning'});await tick({daily:'morning'});
  assert.equal(sent.length,1);assert.match(sent[0].text,/План на 11\.12/);assert.doesNotMatch(sent[0].text,/Что нового/);
  Date.now=()=>parseLocal('2026-12-11T21:00');await tick({daily:'evening'});
  assert.doesNotMatch(sent.at(-1).text,/Что нового/);
  d=await app({action:'edit',id:t.id,occ:t.occ,rev:t.rev,task:{title:'Проверить склад и лёд',category:'personal',priority:'green',repeat:'weekly',rule:{time:'22:00',weekday:5}}},ctx);
  t=d.items.find(x=>x.id===t.id);assert.equal(t.due,parseLocal('2026-12-11T22:00'));
  Date.now=()=>parseLocal('2026-12-11T21:58');
  d=await app({action:'done',id:t.id,occ:t.occ},ctx);
  assert.equal(d.items.find(x=>x.id===t.id).due,parseLocal('2026-12-18T22:00'));
 }finally{Date.now=old;}
});
test('delegation protects private tasks, supports recurring assignments, and reports late/completed once',async()=>{
 reset();
 const {namedDelegates}=await import('../tgcloud/lib/delegates.js');
 assert.deepEqual(namedDelegates([1,10028,30028,54321],1,'{"0028":"Неоднозначно","4321":"Имя","9999":"Не приглашён"}'),[{id:54321,name:'Имя'}]);
 const guest=271828, guestCtx={initData:{user:{id:guest}}}, old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-10T12:00');
  const personal={title:'Не показывать владельцу',category:'work',priority:'yellow',repeat:'none',due:'2026-12-10T19:00'};
  await app({action:'create',nonce:'personal-task-001',task:personal},guestCtx);
  const delegate={action:'delegateCreate',assignee:guest,nonce:'delegate-unique-001',task:{title:'Проверить поставку',repeat:'daily',rule:{time:'13:00'}}};
  assert.equal((await app({action:'list'},guestCtx)).canDelegate,false);
  await assert.rejects(app({action:'delegateList'},guestCtx),/только владельцу/);
  await assert.rejects(app(delegate,guestCtx),/только владельцу/);
  await assert.rejects(app({...delegate,assignee:999999},ctx),/подключённого исполнителя/);
  assert.equal((await app(delegate,ctx)).notified,true);
  assert.equal((await app(delegate,ctx)).duplicate,true);
  assert.equal(sent.filter(m=>m.chat_id===guest&&m.text.includes('Михаил составил вам просьбу')).length,1);
  const guestState=await app({action:'list'},guestCtx);
  const t=guestState.items.find(x=>x.delegated);
  assert.equal(guestState.items.filter(x=>x.delegated).length,1);
  assert.equal(t.due,parseLocal('2026-12-10T13:00'));
  const directory=await app({action:'delegateList'},ctx);
  assert.deepEqual(directory.items.map(row=>row.title),['Проверить поставку']);
  assert.equal(directory.items[0].name,'Тестовый исполнитель');
  assert.equal((await app({action:'list'},ctx)).items.length,0);
  await assert.rejects(app({action:'reschedule',id:t.id,occ:t.occ,rev:t.rev,due:'2026-12-10T18:00'},guestCtx),/владелец/);
  Date.now=()=>parseLocal('2026-12-10T13:01');
  await tick({});await tick({});
  assert.equal(sent.filter(m=>m.chat_id===owner&&m.text.includes('Просьба · Просрочка')).length,1);
  await app({action:'done',id:t.id,occ:t.occ},guestCtx);
  await tick({});await tick({});
  assert.equal(sent.filter(m=>m.chat_id===owner&&m.text.includes('Просьба выполнена')).length,1);
  assert.equal(sent.filter(m=>m.chat_id===owner&&m.text.includes('Просьба · Просрочка')).length,1);
  const after=await app({action:'list'},guestCtx);
  const ownerTasks=(await app({action:'delegateList'},ctx)).items;
  assert.deepEqual(ownerTasks.map(x=>[x.id,x.occ,x.done]),[[t.id,t.occ+1,false]]);
  assert.equal(after.items.find(x=>x.id===t.id).due,parseLocal('2026-12-11T13:00'));
  assert.equal(after.items.some(x=>x.delegated&&x.done),true);
 }finally{Date.now=old;}
});
test('only the three new themes are offered; retired preferences fall back without touching tasks',async()=>{
 reset();
 const {themes,profileState}=await import('../tgcloud/lib/core.js');
 assert.deepEqual(Object.values(themes),['Светлая','Тёмная','Аркада']);
 for(const theme of ['race','wall','mafia',null,'unknown'])assert.equal(profileState({items:[],theme},Date.now()).theme,'neutral');
 for(const theme of ['neutral','dark','arcade']) {
  await app({action:'setTheme',theme},ctx);
  assert.equal((await app({action:'list'},ctx)).theme,theme);
 }
 await assert.rejects(app({action:'setTheme',theme:'race'},ctx),/Неизвестная тема/);
});
test('private owner can name an invited delegate, guest and invalid suffix cannot change names',async()=>{
 reset();
 const {storeDelegateNames,delegationDirectory}=await import('../tgcloud/lib/directory.js');
 await assert.rejects(storeDelegateNames(271828,'1828=Не владелец'),/только владельцу/);
 await assert.rejects(storeDelegateNames(owner,'1828=Новое имя;0000=Не приглашён'),/имена не изменены/i);
 assert.equal((await delegationDirectory())[0].name,'Тестовый исполнитель');
 await message({chat,from:{id:owner},message_id:80,text:'/delegate_names 1828=Новое имя'});
 assert.match(sent.at(-1).text,/Исполнители сохранены: Новое имя/);
 assert.equal((await app({action:'delegateList'},ctx)).people[0].name,'Новое имя');
});
test('private owner adds two named invitees without sending messages to them; guests cannot invite',async()=>{
 reset();
 const {inviteDelegates}=await import('../tgcloud/lib/directory.js');
 const existing=271828, id1=700001, id2=700002;
 await assert.rejects(inviteDelegates(existing,'700001=А'),/только владельцу/);
 await assert.rejects(app({action:'list'},{initData:{user:{id:id1}}}),/Доступ/);
 await message({chat,from:{id:owner},message_id:92,text:'/delegate_invite 700001=Первый;700002=Второй'});
 assert.equal(sent.length,1);assert.equal(sent[0].chat_id,owner);assert.match(sent[0].text,/Доступ открыт: Первый, Второй/);
 const names=(await app({action:'delegateList'},ctx)).people.map(p=>p.name);
 assert.deepEqual(names,['Тестовый исполнитель','Первый','Второй']);
 for(const id of [id1,id2])assert.deepEqual((await app({action:'list'},{initData:{user:{id}}})).items,[]);
 const more=Array.from({length:7},(_,i)=>[700003+i,'Участник '+(i+3)]);
 await inviteDelegates(owner,more.map(([id,name])=>id+'='+name).join(';'));
 const ten=(await app({action:'delegateList'},ctx)).people;
 assert.equal(ten.length,10);
 assert.equal(ten[0].name,'Тестовый исполнитель');
 assert.equal(ten.at(-1).name,'Участник 9');
 assert.deepEqual((await app({action:'list'},{initData:{user:{id:700009}}})).items,[]);
 await assert.rejects(inviteDelegates(owner,'700010=Лишний'),/Никого не добавил/);
 await assert.rejects(app({action:'list'},{initData:{user:{id:700010}}}),/Доступ/);
 assert.deepEqual((await app({action:'delegateList'},ctx)).people,ten);
});
test('measurable category goals keep stable ownership, handle decrease and appear once in the 21:30 message',async()=>{
 reset();
 const {goalProgress}=await import('../tgcloud/lib/core.js');
 const guest=271828, guestCtx={initData:{user:{id:guest}}}, old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-09T20:00');
  for(const [id,title] of [[owner,'Тест задачи владельца'],[guest,'Тест задачи гостя']]){
   const c=id===owner?ctx:guestCtx;
   await app({action:'create',nonce:'enable-goal-case-'+id,task:{title,category:'personal',priority:'green',repeat:'none',due:''}},c);
  }
  const input={action:'saveGoal',category:'personal',version:null,title:'Сократить время <подачи>',unit:'мин',start:'25',current:'20,0',target:'15'};
  await assert.rejects(app({...input,category:'unknown'},ctx),/не найдена/);
  await assert.rejects(app({...input,current:''},ctx),/Укажите число/);
  await assert.rejects(app({...input,target:'25'},ctx),/должны отличаться/);
  await assert.rejects(app({...input,category:'constructor'},ctx),/не найдена/);
  let profile=await app(input,ctx);
  let goal=profile.goals.personal;
  assert.deepEqual(goalProgress(goal),{percent:50,reached:false});
  assert.equal(profile.items.length,1);
  assert.deepEqual((await app({action:'list'},guestCtx)).goals,{});
  profile=await app({action:'saveCategory',id:'personal',name:'Мои дела'},ctx);
  assert.equal(profile.goals.personal.version,goal.version);
  await app({...input,title:'Прочитать книги',unit:'шт.',start:'0',current:'3',target:'2'},guestCtx);
  assert.deepEqual(goalProgress((await app({action:'list'},guestCtx)).goals.personal),{percent:100,reached:true});
  await assert.rejects(app(input,ctx),/Цель уже изменилась/);
  Date.now=()=>parseLocal('2026-12-09T21:29');
  await tick({});assert.equal(sent.length,0);
  Date.now=()=>parseLocal('2026-12-09T21:30');
  await tick({});await tick({});
  assert.equal(sent.length,2);
  assert.match(sent.find(x=>x.chat_id===owner).text,/Мои дела.*Сократить время &lt;подачи&gt;/);
  assert.match(sent.find(x=>x.chat_id===owner).text,/Было 25 → сейчас 20 → цель 15 мин · 50%/);
  assert.doesNotMatch(sent.find(x=>x.chat_id===owner).text,/Прочитать книги/);
  assert.match(sent.find(x=>x.chat_id===guest).text,/Прочитать книги/);
  assert.doesNotMatch(sent.find(x=>x.chat_id===guest).text,/Сократить/);
  for(const msg of sent)assert.match(msg.reply_markup.inline_keyboard[0][0].url,/startapp=plan$/);
  profile=await app({...input,version:goal.version,current:'14'},ctx);
  goal=profile.goals.personal;
  assert.equal(goalProgress(goal).reached,true);
  await app({action:'deleteGoal',category:'personal',version:goal.version},ctx);
  assert.deepEqual((await app({action:'list'},ctx)).goals,{});
  assert.equal((await app({action:'list'},ctx)).items.length,1);
 }finally{Date.now=old;}
});

test('reminders emphasize the title only, preserving metadata and escaping text',()=>{
 const t={title:'Купить ёлку <3 & гирлянду',category:'custom',priority:'yellow',repeat:'none',due:parseLocal('2026-12-11T18:00')};
 const msg=reminderText(t,{custom:'Дела & дом'},'Сверь <срок>',{lead:360});
 assert.equal(msg,bold('НАПОМИНАНИЕ · ⏳ Осталось 6 часов')+'\n\n<b>КУПИТЬ ЁЛКУ &lt;3 &amp; ГИРЛЯНДУ</b>\n\n<i>Категория: Дела &amp; дом\n🟡 Важность: Важная\n📅 Срок: 11.12.2026 в 18:00</i>\n\n'+italic('🤨 «Сверь <срок>»'));
 const delegated=reminderText({...t,delegated:true},{},'Срок вышел',{late:true});
 assert.match(delegated,/^<b>НАПОМИНАНИЕ · 🚨 ПРОСРОЧКА<\/b>/u);
 assert.match(delegated,/<i>Просьба\n📅 Срок:/u);
 assert.doesNotMatch(delegated,/Категория:|Важность:/);

});

test('morning news is once per account across calendar days, and expires',async()=>{
 reset();
 const {mutate,read}=await import('../tgcloud/lib/storage.js');
 const guest=271828, other=1234567, old=Date.now;
 try{
  await mutate(owner,d=>{d.enabled=true;d.invitedGuestIds=[guest,other];d.lastReleaseDigest='readable-reminders-v36';});
  const morning=async date=>{Date.now=()=>parseLocal(date+'T09:00');await Promise.all([tick({}),tick({})]);};
  await morning('2026-12-12');
  assert.equal(sent.length,1);
  assert.doesNotMatch(sent[0].text,/Что нового/);
  await morning('2026-12-13');
  await mutate(guest,d=>{d.enabled=true;});
  await morning('2026-12-14');
  await morning('2026-12-15');
  await mutate(other,d=>{d.enabled=true;});
  await morning('2026-12-16');
  await morning('2026-12-18');
  const news=sent.filter(m=>m.text.includes('Что нового'));
  const oldNews=news.filter(m=>m.text.includes('только один раз'));
  const readingNews=news.filter(m=>m.text.includes('открылась библиотека'));
  assert.deepEqual(oldNews.map(m=>m.chat_id).sort(),[owner,guest].sort());
  assert.deepEqual(readingNews.map(m=>m.chat_id).sort(),[owner,guest,other].sort());
  assert.equal(news.length,4);
  for(const item of news)assert.equal(Object.hasOwn(item,'announcements'),false);
  assert.equal(Object.keys((await read(owner)).morningNewsSent).length,3);
  const notesNews=news.filter(m=>m.text.includes('появились «Важные заметки»'));
  assert.deepEqual(notesNews.map(m=>m.chat_id).sort(),[owner,guest,other].sort());
  assert.equal(sent.filter(m=>m.chat_id===owner&&m.text.includes('План на')).length,6);
  assert.equal(sent.filter(m=>m.chat_id===other&&m.text.includes('План на')).length,2);
 }finally{Date.now=old;}
});
test('owner edits or deletes only delegated tasks, preserving assignment and stopping old reminders',async()=>{
 reset();
 const guest=271828, guestCtx={initData:{user:{id:guest}}}, old=Date.now;
 const ref=t=>({assignee:t.assignee,id:t.id,occ:t.occ,rev:t.rev,done:t.done});
 try{
  Date.now=()=>parseLocal('2026-12-13T12:00');
  const personal={title:'Приватная задача',category:'work',priority:'yellow',repeat:'none',due:'2026-12-13T16:00'};
  const personalState=await app({action:'create',nonce:'personal-task-002',task:personal},guestCtx);
  const own=personalState.items[0];
  const base={title:'Тест просьбы',repeat:'none',due:'2026-12-13T13:00'};
  await app({action:'delegateCreate',assignee:guest,nonce:'delegate-unique-002',task:base},ctx);
  const [original]=(await app({action:'delegateList'},ctx)).items;
  const edit={action:'delegateEdit',...ref(original),task:{...base,title:'Обновлённая просьба',repeat:'daily',rule:{time:'17:00'}}};
  await assert.rejects(app(edit,guestCtx),/только владельцу/);
  await assert.rejects(app({action:'delegateDelete',...ref(original)},guestCtx),/только владельцу/);
  await assert.rejects(app({...edit,id:own.id},ctx),/изменилась/);
  await assert.rejects(app({action:'delegateDelete',...ref(original),id:own.id},ctx),/изменилась/);
  await assert.rejects(app({...edit,task:{...base,due:'2026-12-13T11:00'}},ctx),/будущий срок/);
  await app(edit,ctx);
  const [changed]=(await app({action:'delegateList'},ctx)).items;
  const afterEdit=(await app({action:'list'},guestCtx)).items.find(t=>t.id===changed.id);
  assert.equal(afterEdit.title,'Обновлённая просьба');
  assert.equal(afterEdit.due,parseLocal('2026-12-13T17:00'));
  assert.equal(afterEdit.rule.time,'17:00');
  assert.equal(changed.assignee,guest);
  await assert.rejects(app({action:'delegateDelete',...ref(original)},ctx),/изменилась/);
  await assert.rejects(app({action:'done',id:original.id,occ:original.occ},guestCtx),/не актуальна/);
  Date.now=()=>parseLocal('2026-12-13T13:01');
  sent.length=0;await tick({});
  assert.equal(sent.some(m=>/Просьба/.test(m.text)),false);
  await app({action:'done',id:changed.id,occ:changed.occ},guestCtx);
  const current=(await app({action:'delegateList'},ctx)).items;
  assert.equal(current.length,1);
  const [recurring]=current;
  assert.equal(recurring.done,false);
  assert.equal(recurring.due,parseLocal('2026-12-14T17:00'));
  const completed=(await app({action:'list'},guestCtx)).items.find(t=>t.delegated&&t.done);
  const stale={...ref(completed),assignee:guest};
  await assert.rejects(app({...edit,...stale},ctx),/уже выполнена/);
  await assert.rejects(app({action:'delegateDelete',...stale},ctx),/уже выполнена/);
  await app({action:'delegateDelete',...ref(recurring)},ctx);
  assert.equal((await app({action:'delegateList'},ctx)).items.length,0);
  assert.deepEqual((await app({action:'list'},guestCtx)).items.map(t=>t.title),['Приватная задача','Обновлённая просьба']);
  await tick({});assert.equal(sent.filter(m=>m.chat_id===owner&&/Просьба выполнена/.test(m.text)).length,1);
  Date.now=()=>parseLocal('2026-12-14T17:01');sent.length=0;await tick({});
  assert.equal(sent.some(m=>/Просьба/.test(m.text)),false);
 }finally{Date.now=old;}
});
test('scheduled Telegram sends respect midnight and the next daily occurrence',async()=>{
 reset();
 const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-12T12:05');
  let state=await app({action:'create',nonce:'daily-same-day-test',task:{title:'Сверить список',category:'market',priority:'red',repeat:'daily',due:'2026-12-13T21:00'}},ctx);
  const t=state.items.find(i=>i.title==='Сверить список');
  Date.now=()=>parseLocal('2026-12-12T21:00');await tick({});assert.equal(sent.length,0);
  Date.now=()=>parseLocal('2026-12-13T15:00');await tick({});assert.equal(sent.length,1);assert.match(sent[0].text,/СВЕРИТЬ СПИСОК/);
  Date.now=()=>parseLocal('2026-12-13T20:45');await tick({});assert.equal(sent.length,2);
  await click('done:'+t.id+':'+t.occ);
  Date.now=()=>parseLocal('2026-12-13T21:00');await tick({});assert.equal(sent.length,2);
  Date.now=()=>parseLocal('2026-12-14T20:45');await tick({});assert.equal(sent.length,3);
 }finally{Date.now=old;}
});

test('a completed one-off assignment disappears only from the sending owner list',async()=>{
 reset();const old=Date.now, guest=271828, guestCtx={initData:{user:{id:guest}}};
 try{
  Date.now=()=>parseLocal('2026-12-13T12:00');
  await app({action:'delegateCreate',assignee:guest,nonce:'delegation-single-done',task:{title:'Разовая просьба',repeat:'none',due:'2026-12-13T14:00'}},ctx);
  const [t]=(await app({action:'delegateList'},ctx)).items;
  await app({action:'done',id:t.id,occ:t.occ},guestCtx);
  assert.deepEqual((await app({action:'delegateList'},ctx)).items,[]);
  const [finished]=(await app({action:'list'},guestCtx)).items;
  assert.equal(finished.done,true);
  await tick({});await tick({});
  assert.equal(sent.filter(m=>m.chat_id===owner&&/Просьба выполнена/.test(m.text)).length,1);
 }finally{Date.now=old;}
});

test('the owner can send exactly one marked test reminder without creating or changing tasks',async()=>{
 reset();
 const {mutate}=await import('../tgcloud/lib/storage.js');
 const guest=271828, guestChat={id:guest,type:'private'};
 await mutate(owner,d=>{d.invitedGuestIds=[guest];});
 await message({chat:guestChat,from:{id:guest},message_id:73,text:'/test_reminder'});
 assert.equal(sent.length,0);
 const command={chat,from:{id:owner},message_id:74,text:'/test_reminder'};
 await message(command);await message(command);
 assert.equal(sent.length,1);
 assert.equal(sent[0].chat_id,owner);
 assert.match(sent[0].text,/^<b>НАПОМИНАНИЕ · 📅 Остался 1 день<\/b>/u);
 assert.match(sent[0].text,/ТЕСТ: ПОДГОТОВИТЬ ЗАМЕТКИ К ВСТРЕЧЕ/u);
 assert.match(sent[0].text,/\n\n<i>🤨 «Важное тоже нужно ставить в расписание\.»<\/i>$/u);
 assert.equal(sent[0].reply_markup.inline_keyboard[0][0].callback_data,'test-reminder-done');
 await click('test-reminder-done');
 assert.equal((await app({action:'list'},ctx)).items.length,0);
});

test('bulk deletion removes confirmed personal items only, retains recurring future and stops overdue reminders',async()=>{
 reset();
 const old=Date.now;
 try{
  Date.now=()=>parseLocal('2026-12-08T12:00');
  const create=(nonce,title,due,repeat='none')=>app({action:'create',nonce,task:{title,category:'personal',priority:'green',repeat,due}},ctx);
  const a=(await create('batch-repeat-01','Повтор','2026-12-08T14:00','weekly')).items[0];
  const b=(await create('batch-overdue-02','Просрочка','2026-12-08T14:00')).items[1];
  const c=(await create('batch-future-03','Будущая','2026-12-10T14:00')).items[2];
  Date.now=()=>parseLocal('2026-12-08T15:00');
  let d=await app({action:'done',id:a.id,occ:a.occ},ctx);
  const archived=d.items.find(t=>t.done);
  const ref=({id,occ,rev})=>({id,occ,rev});
  await assert.rejects(app({action:'deleteTaskBatch',section:'done',refs:[ref(archived),ref(b)]},ctx),/изменился/);
  await assert.rejects(app({action:'deleteTaskBatch',section:'late',refs:[ref(b)]},{initData:{user:{id:99}}}),/Доступ/);
  d=await app({action:'deleteTaskBatch',section:'done',refs:[ref(archived)]},ctx);
  assert.equal(d.items.some(t=>t.done),false);
  assert.ok(d.items.some(t=>t.id===a.id&&!t.done));
  await assert.rejects(app({action:'deleteTaskBatch',section:'late',refs:[ref(b),ref(c)]},ctx),/изменился/);
  d=await app({action:'deleteTaskBatch',section:'late',refs:[ref(b)]},ctx);
  assert.deepEqual(d.items.map(t=>t.id).sort(),[a.id,c.id].sort());
  Date.now=()=>parseLocal('2026-12-09T14:00');
  await tick({});
  assert.ok(!sent.some(m=>m.text.includes('ПРОСРОЧКА')&&m.text.includes('ПРОСРОЧКА'.toUpperCase())&&m.reply_markup?.inline_keyboard?.flat().some(but=>but.callback_data==='done:'+b.id+':'+b.occ)));
 }finally{Date.now=old;}
});
