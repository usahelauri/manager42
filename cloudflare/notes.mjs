export class NotesError extends Error{
 constructor(text,status=400){super(text);this.status=status;}
}
const invalid=(text,status)=>{throw new NotesError(text,status);};
const idOk=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const controls=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
export function updateNotes(items,categories,input,{now=Date.now(),newId=()=>crypto.randomUUID()}={}){
 if(!input||typeof input!=='object'||Array.isArray(input))invalid('Неверный запрос.');
 const snapshot=(notes,changed=false)=>({notes:[...notes].sort((a,b)=>b.updated-a.updated||a.id.localeCompare(b.id)),categories,changed});
 if(input.action==='list')return snapshot(items);
 if(!['create','edit','delete'].includes(input.action))invalid('Неизвестное действие.');
 const existing=input.action!=='create';
 let index=-1;
 if(existing){
  if(!idOk(input.id)||!idOk(input.rev))invalid('Обновите список заметок.');
  index=items.findIndex(n=>n.id===input.id);
  if(index===-1)invalid('Заметка не найдена.',404);
  if(items[index].rev!==input.rev)invalid('Заметка уже изменилась. Откройте её заново.',409);
 }
 if(input.action==='delete')return snapshot(items.filter((_,i)=>i!==index),true);
 const category=input.category;
 const title=typeof input.title==='string'?input.title.trim().normalize('NFC'):'';
 const body=typeof input.body==='string'?input.body.trim().normalize('NFC'):'';
 if(typeof category!=='string'||!Object.hasOwn(categories,category))invalid('Выберите категорию.');
 if(title.length>100||/[\r\n]/u.test(title)||controls.test(title))invalid('Заголовок: до 100 символов одной строкой.');
 if(!body||body.length>4000||controls.test(body))invalid('Введите текст заметки: от 1 до 4000 символов.');
 if(!existing&&items.length>=100)invalid('В списке может быть до 100 заметок.');
 const rev=newId(),id=existing?items[index].id:newId();
 const next={id,rev,category,title,body,updated:now};
 return snapshot(existing?items.map((n,i)=>i===index?next:n):[...items,next],true);
}
