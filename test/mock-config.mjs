export const OWNER=314159;
export function appLink(plan=false){return 'https://t.me/fake_secretary_bot/tasks'+(plan===true?'?startapp=plan':typeof plan==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(plan)?'?startapp='+plan:'');}

export const accounts=()=>[OWNER,271828];
export const delegates=()=>[{id:271828,name:'Тестовый исполнитель'}];
export const allowed=id=>accounts().includes(id);
