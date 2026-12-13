import test from 'node:test';
import assert from 'node:assert/strict';
import {createStickerService,stickers} from '../cloudflare/sticker-pack.mjs';
import {reminderSticker} from '../tgcloud/lib/sticker-choices.js';

test('there are ten reaction stickers, installed once for the signed-in owner',async()=>{
 const arrays=Object.entries(stickers);
 const seen=[];let pack=null;
 const api={
  async getStickerSet(){if(!pack)throw Object.assign(Error(),{error_code:400});return pack;},
  async createNewStickerSet(data){
   const spec=JSON.parse(data.get('stickers'));
   assert.equal(spec.length,10);
   assert.equal(data.get('user_id'),'101');
   for(const [i,[key,{emoji,label}]] of arrays.entries()){
    assert.equal(data.get(key).type,'image/webp');
    assert.deepEqual(spec[i],{sticker:'attach://'+key,format:'static',emoji_list:[emoji],keywords:[label]});
   }
   pack={name:data.get('name').toLowerCase(),stickers:arrays.map(([key,{emoji}])=>({file_id:'file-'+key,emoji}))};
   seen.push('install');
  },
  async sendSticker(input){seen.push(input);}
 };
 const svc=createStickerService({api,readAsset:async()=>new Blob(['fake image'],{type:'image/webp'}),owner:101,botName:'TestBot'});
 assert.equal(await svc.reply({user:101,messageId:8,key:'done'}),false);
 await assert.rejects(svc.install(102),/owner/);
 const [first,second]=await Promise.all([svc.install(101),svc.install(101)]);
 assert.equal(first,second);
 assert.equal(first,'https://t.me/addstickers/miniOleg_by_TestBot');
 assert.equal(seen.length,1);
 assert.equal(await svc.reply({user:202,messageId:8,key:'angry'}),true);
 assert.deepEqual(seen[1],{chat_id:202,sticker:'file-angry',disable_notification:true,reply_parameters:{message_id:8}});
 assert.equal(await svc.reply({user:202,messageId:0,key:'angry'}),false);
});

test('reminder stickers follow timing without repeating through every overdue hour',()=>{
 assert.equal(reminderSticker({lead:1440}),'check');
 assert.equal(reminderSticker({lead:15}),'urgent');
 assert.equal(reminderSticker({late:true,lateHour:0}),'overdue');
 assert.equal(reminderSticker({late:true,lateHour:1}),'angry');
 assert.equal(reminderSticker({late:true,lateHour:2}),null);
});

test('inline face sits outside guillemets, without changing user text and falls back on a definite rejection',async()=>{
 const {decoratePhrase,makePhraseSender}=await import('../cloudflare/phrase-emoji.mjs');
 const original='<b>НАПОМИНАНИЕ</b>\n\n<i>🤨 «Проверь свой срок &lt;3»</i>';
 const full=decoratePhrase(original,'strict','1234');
 assert.equal(full,'<b>НАПОМИНАНИЕ</b>\n\n<i><tg-emoji emoji-id="1234">🤨</tg-emoji> «Проверь свой срок &lt;3»</i>');
 assert.equal(decoratePhrase(original,'strict','"><script>'),original);
 const calls=[];
 const api={async sendMessage(payload){calls.push(payload.text);if(payload.text===full)throw Object.assign(Error(),{error_code:400});return {message_id:4};}};
 const send=makePhraseSender({api,files:async()=>({strict:'1234'})});
 await send({text:original},'strict');
 await send({text:original},'strict');
 assert.deepEqual(calls,[full,original,original]);
 const ambiguous=makePhraseSender({api:{async sendMessage(){throw Error('Network failed');}},files:async()=>({strict:'1234'})});
 await assert.rejects(ambiguous({text:original},'strict'),/Network failed/);
});
