// Set before deployment. Zero/empty values deliberately disable live access.
export const OWNER = 0;
export const BOT_USERNAME = '';
export const APP_NAME = 'tasks';
export function appLink(plan=false) {
  if (!/^[\w]+$/.test(BOT_USERNAME)) return null;
  return 'https://t.me/'+BOT_USERNAME+'/'+APP_NAME+(plan===true?'?startapp=plan':typeof plan==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(plan)?'?startapp='+plan:'');
}

export const accounts=()=>OWNER?[OWNER]:[];
export const delegates=()=>[];
export const allowed=id=>accounts().includes(id);
