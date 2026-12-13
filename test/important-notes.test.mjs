import test from 'node:test';
import assert from 'node:assert/strict';
import {updateNotes,NotesError} from '../cloudflare/notes.mjs';
import {userCategories} from '../tgcloud/lib/core.js';
const fixture=()=>{
 let seq=0,now=0;
 const store=new Map();
 const categories={personal:'Личное',work:'Работа','custom-abc':'Шотский'};
 const action=(user,input,cats=categories)=>{
  const items=store.get(user)??[];
  const result=updateNotes(items,cats,input,{now:++now,newId:()=>('0'.repeat(8)+'-0000-4000-8000-'+String(++seq).padStart(12,'0'))});
  if(result.changed){if(result.notes.length)store.set(user,result.notes);else store.delete(user);}
  return result;
 };
 return {action,store,categories};
};
test('edit or move a private note, preserve custom categories, and delete without archive',()=>{
 const {action,store,categories}=fixture();
 const created=action(1,{action:'create',category:'custom-abc',title:'Напитки',body:'Строка 1\nСтрока 2'}).notes[0];
 assert.deepEqual(action(2,{action:'list'},userCategories({},false)).notes,[]);
 const renamed={...categories,'custom-abc':'Бар'};
 const list=action(1,{action:'list'},renamed);
 assert.equal(list.categories[created.category],'Бар');
 assert.equal(list.notes[0].body,'Строка 1\nСтрока 2');
 assert.throws(()=>action(2,{action:'delete',id:created.id,rev:created.rev}),{status:404});
 const edit=action(1,{action:'edit',id:created.id,rev:created.rev,category:'work',title:'',body:'Новая запись'}).notes[0];
 assert.equal(edit.id,created.id);
 assert.notEqual(edit.rev,created.rev);
 assert.equal(edit.category,'work');
 assert.throws(()=>action(1,{action:'delete',id:created.id,rev:created.rev}),{status:409});
 assert.deepEqual(action(1,{action:'delete',id:edit.id,rev:edit.rev}).notes,[]);
 assert.equal(store.has(1),false);
 assert.deepEqual(action(1,{action:'list'}).notes,[]);
});
test('invalid categories and blank or overlong note contents do not alter storage',()=>{
 const {action,store}=fixture();
 for(const input of [
  {category:'constructor',body:'Text',title:''},
  {category:'personal',body:'   ',title:''},
  {category:'personal',body:'т'.repeat(4001),title:''},
  {category:'personal',body:'текст',title:'a\nb'},
  {category:'personal',body:'\u0000текст',title:''}
 ])assert.throws(()=>action(1,{action:'create',...input}),NotesError);
 assert.equal(store.size,0);
});
