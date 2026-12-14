import {env} from 'cloudflare:workers';
import {guestLimit} from '../bot/lib/guest-limit.js';
import {namedDelegates} from '../bot/lib/delegates.js';
export const OWNER=Number(env.OLEG_OWNER_ID)||0;
export const BOT_USERNAME='OlegPitlaneTasksBot';
export const APP_NAME='';
export function accounts(value=env.OLEG_GUEST_IDS){
 const guests=String(value??'').split(/[\s,]+/u).filter(s=>/^\d{1,16}$/u.test(s)).map(Number).filter(x=>Number.isSafeInteger(x)&&x>0&&x!==OWNER);
 return OWNER?[OWNER,...[...new Set(guests)].slice(0,guestLimit)]:[];
}
export const delegates=()=>namedDelegates(accounts(),OWNER,env.OLEG_DELEGATE_NAMES);
export const allowed=id=>Number.isSafeInteger(id)&&accounts().includes(id);
export function appLink(plan=false){
 return 'https://t.me/'+BOT_USERNAME+(plan===true?'?startapp=plan':typeof plan==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(plan)?'?startapp='+plan:'?startapp');
}
