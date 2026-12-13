export class ReaderProgressError extends Error{}
const reject=()=>{throw new ReaderProgressError('Не удалось сохранить позицию чтения.');};
const integer=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export function validateReaderProgress(input,now=Date.now()){
 if(input?.action!=='getReaderProgress'&&input?.action!=='setReaderProgress')reject();
 if(typeof input.id!=='string'||!/^[a-f0-9]{64}$/u.test(input.id))reject();
 const id=input.id;
 if(input.action==='getReaderProgress')return {id};
 const {chapter,anchor,ratio,at}=input.position??{};
 if(!integer(chapter,1499)||!integer(anchor,40000)||!integer(ratio,10000)||!Number.isSafeInteger(at)||at<1||at>now+5*60_000)reject();
 return {id,position:{chapter,anchor,ratio,at}};
}
export async function makeReaderProgress(storage,input){
 const key='epub:position:'+input.id;
 if(!input.position)return {position:await storage.get(key)??null};
 return storage.transaction(async txn=>{
  const prev=await txn.get(key);
  if(prev&&prev.at>=input.position.at)return {position:prev};
  if(!prev){
   const count=await txn.get('epub:progress-count')??0;
   if(count>=1600)reject();
   await txn.put('epub:progress-count',count+1);
  }
  await txn.put(key,input.position);
  return {position:input.position};
 });
}
