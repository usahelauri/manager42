const enc=new TextEncoder();
const bytes=x=>typeof x==='string'?enc.encode(x):x;
async function hmac(key,body){
 const k=await crypto.subtle.importKey('raw',bytes(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return new Uint8Array(await crypto.subtle.sign('HMAC',k,bytes(body)));
}
export function secureEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let diff=0;
 for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
export async function verifiedUser(raw,token,now=Date.now()){
 if(typeof raw!=='string'||!raw||raw.length>8192||typeof token!=='string'||!token)return null;
 const fields=new URLSearchParams(raw);
 if(new Set(fields.keys()).size!==[...fields.keys()].length)return null;
 const hash=fields.get('hash');
 if(!/^[a-f0-9]{64}$/.test(hash??''))return null;
 const at=Number(fields.get('auth_date'))*1000;
 if(!at||!Number.isFinite(at)||at>now+30000||now-at>24*3600000)return null;
 fields.delete('hash');fields.sort();
 const h=await hmac(await hmac('WebAppData',token),[...fields].map(([k,v])=>k+'='+v).join('\n'));
 if(!secureEqual(hash,Array.from(h,x=>x.toString(16).padStart(2,'0')).join('')))return null;
 try{const u=JSON.parse(fields.get('user'));return Number.isSafeInteger(u?.id)&&u.id>0?u:null;}catch{return null;}
}
