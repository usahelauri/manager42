import test from 'node:test';
import assert from 'node:assert/strict';
import {makeReading} from '../cloudflare/reading.mjs';
function setup(){
 let stored={items:[{title:'Обычная задача'}],calories:{untouched:true}};
 const setupApi={owner:101,read:async id=>{assert.equal(id,101);return structuredClone(stored);},mutate:async(id,fn)=>{
  assert.equal(id,101);const d=structuredClone(stored),result=fn(d);stored=d;return result;
 }};
 return {create:()=>makeReading(setupApi),state:()=>structuredClone(stored)};
}
test('owner-only book list and imports persist; duplicate imports preserve read marks',async()=>{
 const {create,state}=setup();
 let api=create();
 const original=state();
 for(const actor of [undefined,102,'101'])for(const action of ['list','import','setRead'])
  await assert.rejects(api(actor,{action,text:'Книга',id:'1',read:true}),/только владельцу/);
 assert.deepEqual(state(),original);
 assert.deepEqual(await api(101,{action:'list'}),{books:[]});
 let result=await api(101,{action:'import',text:'• Первая книга\r\n\r\n2. Вторая книга\nПЕРВАЯ КНИГА'});
 assert.equal(result.added,2);assert.equal(result.duplicates,1);
 assert.deepEqual(result.books.map(x=>[x.title,x.read]),[['Первая книга',false],['Вторая книга',false]]);
 api=create();
 await api(101,{action:'setRead',id:result.books[0].id,read:true});
 result=await api(101,{action:'import',text:' первая   книга \nТретья книга'});
 assert.equal(result.added,1);
 assert.deepEqual(result.books.map(x=>x.read),[true,false,false]);
 api=create();
 assert.deepEqual((await api(101,{action:'list'})).books,result.books);
 await api(101,{action:'setRead',id:result.books[0].id,read:false});
 assert.deepEqual((await api(101,{action:'list'})).books.map(x=>x.read),[false,false,false]);
 assert.deepEqual(state().calories,original.calories);assert.deepEqual(state().items,original.items);
});
test('failed and duplicate imports are safe, not a way to rewrite a list',async()=>{
 const {create,state}=setup();
 const api=create();
 for(const text of [null,'','\n','т'.repeat(181),'\u202eпроверка','•',Array(101).fill('книга').join('\n')])
  await assert.rejects(api(101,{action:'import',text}));
 for(const read of [null,'false',1])await assert.rejects(api(101,{action:'setRead',id:'1',read}));
 await assert.rejects(api(101,{action:'setRead',id:'1',read:true}),/не найдена/);
 assert.equal(state().readingList,undefined);
 const result=await api(101,{action:'import',text:'Семён\nСемен'});
 assert.equal(result.duplicates,1);
});
test('a large personal catalogue can be imported in batches without resetting existing marks',async()=>{
 const {create}=setup();
 const api=create();
 let r=await api(101,{action:'import',text:'Исходная книга'});
 await api(101,{action:'setRead',id:r.books[0].id,read:true});
 for(let i=0;i<8;i++)r=await api(101,{action:'import',text:Array.from({length:100},(_,j)=>'Книга № '+(i*100+j)).join('\n')});
 assert.equal(r.books.length,801);
 assert.equal(r.books[0].read,true);
 await assert.rejects(api(101,{action:'import',text:'Новый том'+'а'.repeat(181)}));
 assert.equal((await api(101,{action:'list'})).books.length,801);
});
test('book shelves support classified imports and changing a topic without losing reading status',async()=>{
 const {topicFor}=await import('../dist/reading-topics.js');
 const api=setup().create();
 assert.equal(topicFor({title:'Богатый папа, бедный папа'}),'money');
 assert.equal(topicFor({title:'Атомные привычки'}),'habits');
 assert.equal(topicFor({title:'Пять языков любви для детей'}),'relationships');
 assert.equal(topicFor({title:'Без подсказки'}),'other');
 let data=await api(101,{action:'import',text:'Книга без темы\nЗдоровье'});
 const first=data.books[0].id;
 await api(101,{action:'setRead',id:first,read:true});
 data=await api(101,{action:'import',text:'mind | Книга без темы\nfamily | Книга без темы\nhealth | Здоровье'});
 assert.equal(data.categorized,2);
 assert.equal(data.added,0);
 assert.deepEqual(data.books[0],{id:first,title:'Книга без темы',read:true,topic:'mind'});
 await assert.rejects(api(102,{action:'setTopic',id:first,topic:'work'}),/только владельцу/);
 await assert.rejects(api(101,{action:'setTopic',id:first,topic:'constructor'}),/выберите тему/i);
 data=await api(101,{action:'setTopic',id:first,topic:'work'});
 assert.deepEqual(data.books[0],{id:first,title:'Книга без темы',read:true,topic:'work'});
});
test('invited readers cannot see or change another account’s reading list',async()=>{
 const state=new Map();
 const api=makeReading({owner:101,canAccess:async id=>[101,102,103].includes(id),read:async id=>state.get(id)??{},mutate:async(id,fn)=>{
  const data=structuredClone(state.get(id)??{});const out=fn(data);state.set(id,data);return out;
 }});
 await api(101,{action:'import',text:'Личная книга владельца'});
 assert.deepEqual(await api(102,{action:'list'}),{books:[]});
 await api(102,{action:'import',text:'Книга приглашённого'});
 await api(102,{action:'setRead',id:'1',read:true});
 assert.deepEqual((await api(101,{action:'list'})).books.map(b=>[b.title,b.read]),[['Личная книга владельца',false]]);
 assert.deepEqual((await api(102,{action:'list'})).books.map(b=>[b.title,b.read]),[['Книга приглашённого',true]]);
 assert.deepEqual(await api(103,{action:'list'}),{books:[]});
 await assert.rejects(api(104,{action:'list'}),/приглашённым/);
});
test('opened catalogue books link from the signed account queue without duplicate entries or resetting read marks',async()=>{
 const state=new Map();
 const api=makeReading({owner:101,canAccess:async id=>[101,102].includes(id),read:async id=>state.get(id)??{},mutate:async(id,fn)=>{
  const data=structuredClone(state.get(id)??{});const out=fn(data);state.set(id,data);return out;
 }});
 const book={id:'a'.repeat(64),title:'#Книга о работе',format:'epub',size:1024};
 const pdf={id:'b'.repeat(64),title:'Ещё одна книга',format:'pdf',size:2048};
 await api(102,{action:'import',text:'Книга о работе'});
 const result=await api(102,{action:'recordOpened',book});
 assert.deepEqual(result.books,[{id:'1',title:'Книга о работе',read:false,libraryBook:book}]);
 await api(102,{action:'setRead',id:'1',read:true});
 const again=await api(102,{action:'recordOpened',book});
 assert.equal(again.books.length,1);
 assert.equal(again.books[0].read,true);
 await api(102,{action:'recordOpened',book:pdf});
 assert.deepEqual((await api(102,{action:'list'})).books[1],{id:'2',title:pdf.title,read:false,libraryBook:pdf});
 assert.deepEqual(await api(101,{action:'list'}),{books:[]});
 await assert.rejects(api(103,{action:'recordOpened',book}),/доступен/);
 await assert.rejects(api(102,{action:'recordOpened',book:{...book,id:'not-a-book'}}),/не найдена/);
});
