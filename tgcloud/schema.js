import { table, integer, json } from 'sdk/db';
export const ownerState=table('owner_state',{
 owner:integer('owner').primaryKey(),
 version:integer('version').notNull(),
 data:json('data').notNull()
});
