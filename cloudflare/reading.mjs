export class ReadingError extends Error{}
const bad=text=>{throw new ReadingError(text);};
const empty=()=>({books:[],seq:0});
const reading=state=>state.readingList??empty();
const maxBooks=1000,maxBatch=100,maxTitle=180;
function keyOf(title){return title.toLocaleLowerCase('ru-RU').replaceAll('ё','е');}
function inputTitles(input){
 if(typeof input.text!=='string'||input.text.length>30000)bad('Вставьте список книг, по одному названию на строку.');
 const titles=input.text.normalize('NFC').split(/\r?\n/u)
  .map(line=>line.trim().replace(/^(?:[•*–—-]\s+|\d{1,3}[.)]\s+)/u,'').replace(/\s+/gu,' ').trim()).filter(Boolean);
 if(!titles.length||titles.length>maxBatch)bad('Добавляйте от 1 до '+maxBatch+' названий за раз.');
 if(titles.some(title=>title.length>maxTitle||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title)||!/[\p{L}\p{N}]/u.test(title)))
  bad('Проверьте названия: до '+maxTitle+' символов на книгу.');
 return titles;
}
const snapshot=state=>({books:reading(state).books.map(({id,title,read})=>({id,title,read}))});
export function makeReading({owner,read,mutate}){
 return async function endpoint(actor,input){
  if(!owner||actor!==owner)bad('Раздел доступен только владельцу.');
  if(input?.action==='list')return snapshot(await read(owner));
  if(input?.action==='import'){
   const titles=inputTitles(input);
   return mutate(owner,state=>{
    const library=state.readingList??=empty();
    const seen=new Set(library.books.map(book=>keyOf(book.title)));
    const newTitles=titles.filter(title=>{const key=keyOf(title);if(seen.has(key))return false;seen.add(key);return true;});
    if(library.books.length+newTitles.length>maxBooks)bad('В списке может быть не больше '+maxBooks+' книг.');
    for(const title of newTitles)library.books.push({id:String(++library.seq),title,read:false});
    return {...snapshot(state),added:newTitles.length,duplicates:titles.length-newTitles.length};
   });
  }
  if(input?.action==='setRead'){
   if(typeof input.id!=='string'||!/^[1-9]\d{0,8}$/u.test(input.id)||typeof input.read!=='boolean')bad('Не удалось изменить отметку. Обновите список.');
   return mutate(owner,state=>{
    const book=reading(state).books.find(b=>b.id===input.id);
    if(!book)bad('Книга не найдена.');
    book.read=input.read;
    return snapshot(state);
   });
  }
  bad('Неизвестное действие.');
 };
}
