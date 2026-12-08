import {env} from 'cloudflare:workers';
export const OWNER=Number(env.OLEG_OWNER_ID)||0;
export const BOT_USERNAME='OlegPitlaneTasksBot';
export const APP_NAME='tasks';
export function appLink(plan=false){
 return 'https://t.me/'+BOT_USERNAME+'/'+APP_NAME+(plan?'?startapp=plan':'');
}
