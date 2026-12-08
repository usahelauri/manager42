export const OWNER=314159;
export function appLink(plan=false){return 'https://t.me/fake_secretary_bot/tasks'+(plan?'?startapp=plan':'');}

export const accounts=()=>[OWNER,271828];
export const allowed=id=>accounts().includes(id);
