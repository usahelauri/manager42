import {OWNER,BOT_USERNAME} from './config.mjs';
import {api} from './api.mjs';
import {makePhraseSender} from './phrase-emoji.mjs';
import {phraseFaces} from '../bot/lib/messages.js';
import {createStickerService} from './sticker-pack.mjs';
const stickerServices=new WeakMap();
export function stickerService(runtime){
 let service=stickerServices.get(runtime);
 if(!service){
  service=createStickerService({api,owner:OWNER,botName:BOT_USERNAME,async readAsset(key){
   const image=await runtime.ASSETS.fetch(new Request('https://assets.invalid/oleg-stickers/'+key+'.webp'));
   if(!image.ok)throw Error('Sticker asset unavailable');
   return image.blob();
  }});
  stickerServices.set(runtime,service);
 }
 return service;
}
const emojiServices=new WeakMap();
export function emojiService(runtime){
 let service=emojiServices.get(runtime);
 if(!service){
  const pack=createStickerService({api,owner:OWNER,botName:BOT_USERNAME,definitions:phraseFaces,kind:'custom_emoji',prefix:'miniOlegFaces',title:'Эмодзи Олега',async readAsset(key){
   const image=await runtime.ASSETS.fetch(new Request('https://assets.invalid/oleg-emoji/'+key+'.webp'));
   if(!image.ok)throw Error('Emoji asset unavailable');
   return image.blob();
  }});
  service={install:pack.install,send:makePhraseSender({api,files:pack.files})};
  emojiServices.set(runtime,service);
 }
 return service;
}
