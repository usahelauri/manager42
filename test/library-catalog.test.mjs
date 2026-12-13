import test from 'node:test';
import assert from 'node:assert/strict';
import {createPrivateLibrary,catalogBookTitle} from '../dist/private-epub-library.js';

class Element {
 constructor(tag){this.tag=tag;this.children=[];this.label='';this.value='';this.open=false;this.attrs={};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 set textContent(s){this.label=s??'';this.children=[];}
 get textContent(){return this.label+this.children.map(n=>n.textContent).join('');}
 setAttribute(k,v){this.attrs[k]=v;}
 showModal(){this.open=true;}
 focus(){}
}
function find(el,predicate){
 if(predicate(el))return el;
 for(const child of el.children){const match=find(child,predicate);if(match)return match;}
}

test('catalogue shows categories first, then filtered books, preserving original file names',async t=>{
 const body=new Element('body'), calls=[];
 t.mock.method(globalThis,'fetch',async (_,options)=>{
  const {input}=JSON.parse(options.body);calls.push(input);
  if(input.action==='list')return Response.json({books:[
   {title:'#Родители. Практические советы для семьи',id:'a',size:243},
   {title:'Лидерство и команда',id:'b',size:51_000_000}
  ]});
  return new Response('book bytes');
 });
 globalThis.document={body,createElement:tag=>new Element(tag)};
 try{
  let opened;
  await createPrivateLibrary('local fixture',async (b,name)=>{opened=[await b.text(),name];})();
  const button=s=>find(body,e=>e.tag==='button'&&e.textContent.startsWith(s));
  assert.match(body.textContent,/Выберите категорию/);
  assert.doesNotMatch(body.textContent,/Лидерство и команда|Практические советы|Отправить/);
  button('Работа и лидерство').onclick();
  assert.ok(button('Лидерство и команда'));
  assert.equal(button('Больше 50 МБ').disabled,true);
  button('‹ Категории').onclick();
  button('Семья и дети').onclick();
  const book=button('Родители');
  assert.equal(book.textContent,'Родители');
  assert.equal(book.title,'#Родители. Практические советы для семьи');
  assert.equal(button('Лидерство и команда'),undefined);
  await book.onclick();
  assert.deepEqual(opened,['book bytes','#Родители. Практические советы для семьи.epub']);
  assert.equal(calls.some(c=>c.action==='sendFile'),false);
  await button('Отправить').onclick();
  assert.deepEqual(calls.at(-1),{action:'sendFile',id:'a',format:'epub'});
  assert.equal(catalogBookTitle('Длинное название без подзаголовка'),'Длинное название без подзаголовка');
 }finally{delete globalThis.document;}
});
