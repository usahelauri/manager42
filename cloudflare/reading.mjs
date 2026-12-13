import {bookTopics,bookKey} from '../dist/reading-topics.js';
export class ReadingError extends Error{}
const bad=text=>{throw new ReadingError(text);};
const empty=()=>({books:[],seq:0});
const reading=state=>state.readingList??empty();
const maxBooks=1000,maxBatch=100,maxTitle=180;
const keyOf=bookKey;
function inputTitles(input){
 if(typeof input.text!=='string'||input.text.length>30000)bad('Вставьте список книг, по одному названию на строку.');
 const titles=input.text.normalize('NFC').split(/\r?\n/u)
  .map(line=>line.trim().replace(/^(?:[•*–—-]\s+|\d{1,3}[.)]\s+)/u,'').replace(/\s+/gu,' ').trim()).filter(Boolean).map(line=>{
   const m=/^([a-z]+) \| (.+)$/u.exec(line);
   return m&&Object.hasOwn(bookTopics,m[1])?{topic:m[1],title:m[2]}:{title:line};
  });
 if(!titles.length||titles.length>maxBatch)bad('Добавляйте от 1 до '+maxBatch+' названий за раз.');
 if(titles.some(({title})=>title.length>maxTitle||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title)||!/[\p{L}\p{N}]/u.test(title)))
  bad('Проверьте названия: до '+maxTitle+' символов на книгу.');
 return titles;
}
const snapshot=state=>({books:reading(state).books.map(({id,title,read,topic,libraryBook})=>({id,title,read,...(topic?{topic}:{}),...(libraryBook?{libraryBook}:{})}))});
const matchTitle=value=>keyOf(value).trim().replace(/^#+\s*/u,'').replace(/\s+/gu,' ');
export function makeReading({owner,read,mutate,canAccess=async actor=>actor===owner}){
 return async function endpoint(actor,input){
  if(!owner||!Number.isSafeInteger(actor)||!await canAccess(actor))bad('Раздел доступен только владельцу или приглашённым участникам.');
  if(input?.action==='list')return snapshot(await read(actor));
  if(input?.action==='recordOpened'){
   const book=input.book;
   if(!book||typeof book.id!=='string'||!/^[a-f0-9]{64}$/u.test(book.id)||!['epub','pdf'].includes(book.format)||
     typeof book.title!=='string'||!/[\p{L}\p{N}]/u.test(book.title)||book.title.length>500||
     !Number.isSafeInteger(book.size)||book.size<1)bad('Книга не найдена в библиотеке.');
   return mutate(actor,state=>{
    const list=state.readingList??=empty();
    const libraryBook={id:book.id,format:book.format,title:book.title,size:book.size};
    let entry=list.books.find(b=>b.libraryBook?.id===book.id&&b.libraryBook?.format===book.format);
    entry??=list.books.find(b=>matchTitle(b.title)===matchTitle(book.title)&&!b.libraryBook);
    if(entry){entry.libraryBook=libraryBook;return snapshot(state);}
    if(list.books.length>=maxBooks)bad('В списке может быть не больше '+maxBooks+' книг.');
    list.books.push({id:String(++list.seq),title:book.title,read:false,libraryBook});
    return snapshot(state);
   });
  }
  if(input?.action==='import'){
   const titles=inputTitles(input);
   return mutate(actor,state=>{
    const library=state.readingList??=empty();
    const seen=new Map(library.books.map(book=>[keyOf(book.title),book]));
    let added=0,categorized=0;
    for(const entry of titles){
     const key=keyOf(entry.title),existing=seen.get(key);
     if(existing){
      if(entry.topic&&!existing.topic){existing.topic=entry.topic;categorized++;}
      continue;
     }
     if(library.books.length>=maxBooks)bad('В списке может быть не больше '+maxBooks+' книг.');
     const book={id:String(++library.seq),...entry,read:false};
     library.books.push(book);seen.set(key,book);added++;
    }
    return {...snapshot(state),added,duplicates:titles.length-added,categorized};
   });
  }
  if(input?.action==='setTopic'){
   if(typeof input.id!=='string'||!/^[1-9]\d{0,8}$/u.test(input.id)||!Object.hasOwn(bookTopics,input.topic))
    bad('Выберите тему из списка.');
   return mutate(actor,state=>{
    const book=reading(state).books.find(b=>b.id===input.id);
    if(!book)bad('Книга не найдена.');
    book.topic=input.topic;
    return snapshot(state);
   });
  }
  if(input?.action==='setRead'){
   if(typeof input.id!=='string'||!/^[1-9]\d{0,8}$/u.test(input.id)||typeof input.read!=='boolean')bad('Не удалось изменить отметку. Обновите список.');
   return mutate(actor,state=>{
    const book=reading(state).books.find(b=>b.id===input.id);
    if(!book)bad('Книга не найдена.');
    book.read=input.read;
    return snapshot(state);
   });
  }
  bad('Неизвестное действие.');
 };
}
