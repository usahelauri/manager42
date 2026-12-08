import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {verifiedUser,secureEqual} from '../cloudflare/auth.mjs';
const token='123456:example-test-token-synthetic';
const now=Date.parse('2026-12-08T15:00:00Z');
function signed(at=now){
 const p=new URLSearchParams({user:JSON.stringify({id:42,first_name:'Тест'}),auth_date:String(at/1000),query_id:'test-query'});
 p.sort();
 const sk=createHmac('sha256','WebAppData').update(token).digest();
 const hash=createHmac('sha256',sk).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex');
 p.set('hash',hash);
 return p.toString();
}
test('Cloudflare auth verifies Telegram HMAC, rejects tampering, repeats and expired sessions',async()=>{
 const raw=signed();
 assert.deepEqual(await verifiedUser(raw,token,now),{id:42,first_name:'Тест'});
 for(const payload of [raw.replace('42','43'),raw+'&auth_date='+now,signed(now-25*3600000),signed(now+60000),'initData=fake']){
   assert.equal(await verifiedUser(payload,token,now),null);
 }
 assert.equal(await verifiedUser(raw,'wrong',now),null);
 assert.equal(secureEqual('hook-pass','hook-pass'),true);
 assert.equal(secureEqual('hook-pass','hook-fail'),false);
});
