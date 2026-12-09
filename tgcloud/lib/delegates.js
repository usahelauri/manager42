export function namedDelegates(allowedIds,owner,raw){
 let map;
 try{map=JSON.parse(raw??'{}');}catch{return [];}
 if(!map||Array.isArray(map)||typeof map!=='object')return [];
 const invited=allowedIds.filter(id=>id!==owner);
 return Object.entries(map).flatMap(([suffix,label])=>{
  if(!/^\d{4,16}$/.test(suffix)||typeof label!=='string')return [];
  const name=label.trim();
  if(!name||name.length>60||/[\u0000-\u001f\u007f]/u.test(name))return [];
  const matches=invited.filter(id=>String(id).endsWith(suffix));
  return matches.length===1?[{id:matches[0],name}]:[];
 }).filter((entry,i,all)=>all.findIndex(x=>x.id===entry.id)===i);
}
