import { db } from 'sdk';
import { and, eq } from 'sdk/db';
import { ownerState } from '../schema.js';
const fresh=()=>({enabled:false,items:[],drafts:{},delivered:{},seq:0});
export async function read(owner){
 const row=await db.select().from(ownerState).where(eq(ownerState.owner,owner)).get();
 return row?.data??fresh();
}
export async function mutate(owner,fn){
 for(let trial=0;trial<5;trial++){
  const row=await db.select().from(ownerState).where(eq(ownerState.owner,owner)).get();
  const data=row?.data??fresh();
  const out=fn(data);
  const updated=row
   ?await db.update(ownerState).set({version:row.version+1,data}).where(and(eq(ownerState.owner,owner),eq(ownerState.version,row.version))).returning()
   :await db.insert(ownerState).values({owner,version:1,data}).onConflictDoNothing().returning();
  if(updated.length)return out;
 }
 throw Error('Одновременное изменение. Повторите ещё раз.');
}
