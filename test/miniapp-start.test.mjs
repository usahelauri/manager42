import test from 'node:test';
import assert from 'node:assert/strict';
import {primeMiniApp} from '../cloudflare/miniapp-start.mjs';

test('startup overlaps the signed first request with module load, serving it only once',async()=>{
 const raw='query_id=mock&user=%7B%22id%22%3A1%7D&hash=mock';
 const starts=[];
 let respond;
 const take=primeMiniApp({location:{hash:'#tgWebAppData='+encodeURIComponent(raw)}},auth=>{starts.push(auth);return new Promise(ok=>{respond=ok;});});
 assert.deepEqual(starts,[raw]);
 assert.equal(take('different-launch'),null);
 // A different launch discards the prepared response, even if it later arrives.
 assert.equal(take(raw),null);
 respond({items:[]});

 const right=primeMiniApp({location:{hash:'#tgWebAppData='+encodeURIComponent(raw)}},async()=>({items:[1]}));
 assert.deepEqual(await right(raw),{items:[1]});
 assert.equal(right(raw),null);
});
test('unsigned and oversized entries do not prefetch; a network failure allows the regular request',async()=>{
 const forbidden=()=>{throw Error('must not fetch');};
 assert.equal(primeMiniApp({location:{hash:'#demo=1'}},forbidden)(''),null);
 assert.equal(primeMiniApp({location:{hash:'#tgWebAppData='+('x'.repeat(8193))}},forbidden)('x'),null);
 const take=primeMiniApp({location:{hash:'#tgWebAppData=sample'}},async()=>{throw Error('offline');});
 assert.equal(await take('sample'),null);
});
