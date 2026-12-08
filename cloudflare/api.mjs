import {env} from 'cloudflare:workers';
export class EndpointError extends Error{}
const methods=new Set(['sendMessage','answerCallbackQuery','editMessageReplyMarkup']);
async function telegram(method,input){
 if(!methods.has(method))throw new Error('Unsupported request.');
 const token=env.OLEG_BOT_TOKEN;
 if(typeof token!=='string'||!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token))throw new Error('Bot not configured.');
 let res;
 try{
  res=await fetch('https://api.telegram.org/bot'+token+'/'+method,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input),
  });
 }catch{throw new Error('Telegram transport error.');}
 const body=await res.json();
 if(!res.ok||!body.ok)throw Object.assign(new Error('Telegram API error.'),{error_code:body.error_code,parameters:body.parameters});
 return body.result;
}
export const api=Object.fromEntries([...methods].map(m=>[m,input=>telegram(m,input)]));
export async function setAvatar(){
 const token=env.OLEG_BOT_TOKEN;
 if(typeof token!=='string'||!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(token))throw new Error('Bot not configured.');
 const target='https://api.telegram.org/bot'+token+'/';
 const me=await (await fetch(target+'getMe')).json();
 if(!me.ok||me.result?.username!=='OlegPitlaneTasksBot')throw new Error('Wrong bot.');
 const img=await env.ASSETS.fetch(new Request('https://assets.invalid/assets/oleg-profile.jpg'));
 if(!img.ok||!img.headers.get('Content-Type')?.startsWith('image/jpeg'))throw new Error('Missing profile image.');
 const data=new FormData();
 data.set('photo',JSON.stringify({type:'static',photo:'attach://portrait'}));
 data.set('portrait',await img.blob(),'oleg.jpg');
 const res=await fetch(target+'setMyProfilePhoto',{method:'POST',body:data});
 const body=await res.json();
 if(!res.ok||body.result!==true)throw new Error('Profile photo update failed.');
}
api.setAvatar=setAvatar;
