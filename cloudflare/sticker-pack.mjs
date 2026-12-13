export const stickers=Object.freeze({
 recorded:{emoji:'📝',label:'Записал'},done:{emoji:'✅',label:'Готово'},urgent:{emoji:'🔥',label:'Срок горит'},
 angry:{emoji:'😠',label:'Я же напоминал!'},control:{emoji:'👀',label:'На контроле'},working:{emoji:'🛠',label:'В работе'},
 waiting:{emoji:'⌛',label:'Жду'},check:{emoji:'📅',label:'Проверь срок'},overdue:{emoji:'🚨',label:'Просрочено'},
 praise:{emoji:'👍',label:'Хорошая работа'}
});
export function createStickerService({api,readAsset,owner,botName,now=Date.now,definitions=stickers,kind='regular',prefix='miniOleg',title='Олег мини-ассистент'}){
 const name=prefix+'_by_'+botName;
 const url='https://t.me/'+(kind==='custom_emoji'?'addemoji':'addstickers')+'/'+name;
 let memo,expires=0,installing;
 const emojiKey=s=>String(s??'').replace(/\ufe0f/gu,'');
 const lookup=async()=>{
  const result=await api.getStickerSet({name});
  const found={};
  if(result.name?.toLowerCase()!==name.toLowerCase()||result.stickers?.length!==Object.keys(definitions).length)throw Error('Incorrect sticker pack');
  for(const [key,value] of Object.entries(definitions)){
   const match=result.stickers.find(x=>emojiKey(x.emoji)===emojiKey(value.emoji));
   const id=kind==='custom_emoji'?match?.custom_emoji_id:match?.file_id;
   if(typeof id!=='string'||!id)throw Error('Sticker not found');
   found[key]=id;
  }
  return found;
 };
 async function files(){
  if(!memo||now()>=expires){
   expires=now()+300000;
   memo=lookup().catch(()=>null);
  }
  return memo;
 }
 async function install(actor){
  if(!Number.isSafeInteger(actor)||actor!==owner)throw Error('Only the owner can publish this pack');
  if(installing)return installing;
  installing=(async()=>{
   let existing;
   try{existing=await lookup();}catch(e){if(e?.error_code!==400)throw e;}
   if(!existing){
    const data=new FormData(),spec=[];
    for(const [key,value] of Object.entries(definitions)){
     const image=await readAsset(key);
     if(!(image instanceof Blob)||image.type!=='image/webp'||image.size<1||image.size>512000)throw Error('Invalid sticker asset');
     data.set(key,image,key+'.webp');
     spec.push({sticker:'attach://'+key,format:'static',emoji_list:[value.emoji],keywords:[value.label]});
    }
    data.set('user_id',String(owner));data.set('name',name);data.set('title',title);
    data.set('sticker_type',kind);data.set('stickers',JSON.stringify(spec));
    await api.createNewStickerSet(data);
    existing=await lookup();
   }
   memo=Promise.resolve(existing);expires=now()+300000;
   return url;
  })();
  try{return await installing;}finally{installing=null;}
 }
 async function reply({user,key,messageId}){
  // A sticker is ancillary: it never changes the fate of the prior text message.
  if(!Number.isSafeInteger(user)||user<=0||!Number.isSafeInteger(messageId)||messageId<=0||kind!=='regular'||!Object.hasOwn(definitions,key))return false;
  try{
   const set=await files();
   if(!set?.[key])return false;
   await api.sendSticker({chat_id:user,sticker:set[key],disable_notification:true,reply_parameters:{message_id:messageId}});
   return true;
  }catch{return false;}
 }
 return {install,reply,files};
}
