import {OWNER,accounts as configuredAccounts,allowed as configuredAllowed} from './config.js';
import {read} from './storage.js';
import {guestLimit} from './guest-limit.js';
export {guestLimit};
export const validGuest=id=>Number.isSafeInteger(id)&&id>0&&id!==OWNER;
export function accountList(stored){
 const base=configuredAccounts();
 if(!OWNER)return [];
 const guests=new Set([...base.filter(validGuest),...(Array.isArray(stored)?stored.filter(validGuest):[])]);
 return [OWNER,...[...guests].slice(0,guestLimit)];
}
export async function activeAccounts(){
 if(!OWNER)return [];
 const d=await read(OWNER).catch(()=>null);
 return accountList(d?.invitedGuestIds);
}
export async function hasAccess(id){
 if(!Number.isSafeInteger(id)||id<=0||!OWNER)return false;
 return configuredAllowed(id)||(await activeAccounts()).includes(id);
}
