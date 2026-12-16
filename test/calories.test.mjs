import test from 'node:test';
import assert from 'node:assert/strict';
import {makeCalories,calorieClock} from '../cloudflare/calories.mjs';
function setup(){
 let record={}, clock=Date.parse('2026-12-09T15:00:00Z');
 const sent=[];
 const service=makeCalories({owner:101,read:async()=>structuredClone(record),mutate:async(_id,fn)=>{
  const copy=structuredClone(record),out=fn(copy);record=copy;return out;
 },send:async m=>sent.push(m),canReceive:async p=>p===102,now:()=>clock});
 const list=()=>service.endpoint(101,{action:'list'});
 const write=async(input)=>{const {day,rev}=await list();return service.endpoint(101,{day,rev,...input});};
 return {service,write,list,sent,at:x=>{clock=Date.parse(x);}};
}
test('owner only, exactly matched recipient, no food forwarded before explicit send or 23:59',async()=>{
 const {service,list,write,sent}=setup();
 await assert.rejects(service.endpoint(102,{action:'list'}),/только владельцу/);
 await assert.rejects(service.endpoint(102,{action:'send'}),/только владельцу/);
 assert.throws(()=>service.setRecipient(102,103),/владельцу/);
 await assert.rejects(service.setRecipient(101,103),/не совпадает/);
 assert.equal((await list()).shared,false);
 await service.setRecipient(101,102);
 assert.equal((await list()).shared,true);
 await write({action:'saveMeal',title:'Гречка',grams:'125,5',kcal:'141,5'});
 await service.scheduled(Date.parse('2026-12-09T19:00:00Z'));
 await service.scheduled(Date.parse('2026-12-09T20:58:00Z'));
 assert.equal(sent.length,0);
 assert.equal((await list()).preview.includes('Гречка'),false);
});
test('editable grams and kcal are independent, zero activity valid, watch total avoids double counting',async()=>{
 const {write}=setup();
 let p=await write({action:'saveMeal',title:'Гречка',grams:'125,5',kcal:'141,5'});
 assert.equal(p.meals[0].grams,125.5);
 p=await write({action:'saveMeal',id:p.meals[0].id,title:'Курица',grams:200,kcal:300});
 assert.equal(p.intake,300);
 p=await write({action:'expense',mode:'active',kcal:0});
 assert.equal(p.expenditure,2000);
 assert.match(p.preview,/Базовый расход/);
 p=await write({action:'expense',mode:'total',kcal:2450});
 assert.equal(p.expenditure,2450);
 assert.equal(p.balance,-2150);
 assert.doesNotMatch(p.preview,/Базовый/);
 assert.equal(p.meals.length,1);
});
test('manual early send is private to the two recipients; unchanged daily summary is deduplicated',async()=>{
 const {service,write,sent}=setup();
 await service.setRecipient(101,102);
 await write({action:'saveMeal',title:'Салат',grams:100,kcal:300});
 await write({action:'expense',mode:'active',kcal:400});
 await write({action:'send'});
 assert.deepEqual(sent.map(x=>x.chat_id),[101,102]);
 assert.equal(sent[0].text,sent[1].text);
 assert.match(sent[0].text,/Салат · 100 г · 300 ккал/);
 assert.match(sent[0].text,/Дефицит:/);
 await write({action:'send'});
 await service.scheduled(Date.parse('2026-12-09T20:59:00Z'));
 assert.equal(sent.length,2);
});
test('23:59 skips earlier manual send even after edits; an incomplete unsent day gets notice only',async()=>{
 const {service,write,sent,at}=setup();
 await service.setRecipient(101,102);
 await write({action:'saveMeal',title:'Салат',grams:100,kcal:300});
 await assert.rejects(write({action:'send'}),/Заполните/);
 await write({action:'expense',mode:'active',kcal:400});
 await write({action:'send'});
 await write({action:'saveMeal',title:'Курица',grams:120,kcal:100});
 await service.scheduled(Date.parse('2026-12-09T20:59:00Z'));
 await service.scheduled(Date.parse('2026-12-09T20:59:30Z'));
 assert.equal(sent.length,2);
 at('2026-12-10T12:00:00Z');
 await write({action:'saveMeal',title:'Не раскрывать неполный отчёт',grams:120,kcal:100});
 await service.scheduled(Date.parse('2026-12-10T20:59:00Z'));
 assert.deepEqual(sent.slice(-2).map(m=>m.text),Array(2).fill('Отчёт Михаила · 10.12.2026\n\nОтчёт не заполнен.'));
});
test('rejects invalid numbers, stale changes and yesterday actions',async()=>{
 const {write,service,list,at}=setup();
 for(const input of [null,'','1e2',-1,10001,'0x12',Infinity])await assert.rejects(write({action:'saveMeal',title:'Еда',grams:input,kcal:100}),/вес/);
 const item=await write({action:'saveMeal',title:'Еда',grams:123,kcal:100});
 await assert.rejects(service.endpoint(101,{action:'expense',day:item.day,rev:item.rev-1,mode:'active',kcal:0}),/изменился/);
 at('2026-12-09T21:00:00Z');
 assert.equal(calorieClock(Date.parse('2026-12-09T21:00:00Z')).day,'2026-12-10');
 await assert.rejects(service.endpoint(101,{action:'send',day:item.day,rev:item.rev}),/новый день/);
 assert.equal((await list()).meals.length,0);
});

test('unsent completed report goes once at 23:59 Moscow, not at 22:00 or midnight',async()=>{
 const {service,write,sent}=setup();
 await service.setRecipient(101,102);
 await write({action:'saveMeal',title:'Салат',grams:100,kcal:300});
 await write({action:'expense',mode:'active',kcal:400});
 for(const at of ['19:00:00','20:58:59'])await service.scheduled(Date.parse('2026-12-09T'+at+'Z'));
 assert.equal(sent.length,0);
 for(const at of ['20:59:00','20:59:45','21:00:00'])await service.scheduled(Date.parse('2026-12-09T'+at+'Z'));
 assert.deepEqual(sent.map(x=>x.chat_id),[101,102]);
 assert.match(sent[1].text,/Салат/);
});
