// Set before deployment. Zero/empty values deliberately disable live access.
export const OWNER = 0;
export const BOT_USERNAME = '';
export const APP_NAME = 'tasks';
export function appLink(plan=false) {
  if (!/^[\w]+$/.test(BOT_USERNAME)) return null;
  return 'https://t.me/'+BOT_USERNAME+'/'+APP_NAME+(plan?'?startapp=plan':'');
}

export const accounts=()=>OWNER?[OWNER]:[];
export const allowed=id=>accounts().includes(id);
