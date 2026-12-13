import test from 'node:test';
import assert from 'node:assert/strict';
import {validateReaderProgress as validate,makeReaderProgress as progress,ReaderProgressError} from '../cloudflare/reader-progress.mjs';
const id='a'.repeat(64),at=Date.now()-4000,position={chapter:1,anchor:4,ratio:940,at};
function fake(){
 const m=new Map(),api={async get(k){return m.get(k);},async put(k,v){m.set(k,v);},async transaction(fn){return fn(api);}};
 return {api,m};
}
test('reading progress stores chapter and section offset per unique EPUB; stale clients do not rewind it',async()=>{
 const {api,m}=fake();
 assert.deepEqual(await progress(api,validate({action:'getReaderProgress',id})),{position:null});
 assert.deepEqual(await progress(api,validate({action:'setReaderProgress',id,position})),{position});
 assert.deepEqual(await progress(api,validate({action:'setReaderProgress',id,position:{...position,chapter:0,at:at-1000}})),{position});
 assert.deepEqual(await progress(api,validate({action:'getReaderProgress',id})),{position});
 assert.deepEqual(await progress(api,validate({action:'getReaderProgress',id:'b'.repeat(64)})),{position:null});
 assert.equal(m.get('epub:progress-count'),1);
 assert.equal(m.has('snapshot'),false);
});
test('reading progress rejects wrong identifiers and unbounded coordinates',()=>{
 for(const bad of [{id:'../snapshot'},{id:1},{action:'delete'},{position:null},{position:{...position,chapter:1500}},
  {position:{...position,ratio:10001}},{position:{...position,anchor:'1'}},{position:{...position,at:at+86400000}}]){
  assert.throws(()=>validate({action:'setReaderProgress',id,position,...bad}),ReaderProgressError);
 }
});
