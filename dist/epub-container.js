const MB=1024*1024;
export const MAX_EPUB_BYTES=25*MB;
const MAX_ENTRIES=3500, MAX_CHAPTERS=1500, MAX_HTML=1.5*MB;
const utf8=new TextDecoder('utf-8',{fatal:true});
const bad=message=>{throw new Error(message);};
const broken=()=>bad('Файл EPUB повреждён или имеет неподдерживаемый формат.');
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 for(let j=0;j<8;j++)i=i&1?(i>>>1)^0xedb88320:i>>>1;
 return i;
});
function crc32(bytes){
 let n=0xffffffff;
 for(const byte of bytes)n=(n>>>8)^crcTable[(n^byte)&255];
 return (~n)>>>0;
}
const range=(start,length,end)=>Number.isInteger(start)&&Number.isInteger(length)&&start>=0&&length>=0&&start+length<=end;
function memberName(value){
 if(!value||value.length>1024||/^[\/]|[\\:\u0000-\u001f\u007f]/u.test(value)||value.split('/').some(s=>s==='.'||s==='..'))broken();
 return value;
}
function asBuffer(input){
 if(input instanceof ArrayBuffer)return new Uint8Array(input);
 if(ArrayBuffer.isView(input))return new Uint8Array(input.buffer,input.byteOffset,input.byteLength);
 return broken();
}
function zipIndex(input){
 const buf=asBuffer(input);
 if(buf.byteLength>MAX_EPUB_BYTES)bad('Выберите EPUB не больше 25 МБ.');
 const d=new DataView(buf.buffer,buf.byteOffset,buf.byteLength);
 const u16=i=>d.getUint16(i,true),u32=i=>d.getUint32(i,true);
 let end=-1;
 for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===buf.length){end=i;break;}
 if(end<0||u16(end+4)||u16(end+6))broken();
 const count=u16(end+10), length=u32(end+12), offset=u32(end+16);
 if(!count||count!==u16(end+8)||count>MAX_ENTRIES||!range(offset,length,end)||offset+length!==end)broken();
 let pos=offset,total=0;
 const entries=new Map();
 for(let i=0;i<count;i++){
  if(!range(pos,46,end)||u32(pos)!==0x02014b50)broken();
  const flags=u16(pos+8),method=u16(pos+10),checksum=u32(pos+16),packed=u32(pos+20),size=u32(pos+24);
  const nameLength=u16(pos+28),extraLength=u16(pos+30),commentLength=u16(pos+32),head=u32(pos+42);
  if(u16(pos+34)||!range(pos+46,nameLength+extraLength+commentLength,end)||!range(head,30,offset)||u32(head)!==0x04034b50)broken();
  const rawName=buf.subarray(pos+46,pos+46+nameLength),name=memberName(utf8.decode(rawName));
  const localNameLength=u16(head+26),localExtraLength=u16(head+28),start=head+30+localNameLength+localExtraLength;
  if(u16(head+6)!==flags||u16(head+8)!==method||nameLength!==localNameLength||
     !range(head+30,localNameLength+localExtraLength,offset)||!range(start,packed,offset)||
     rawName.some((v,j)=>v!==buf[head+30+j])||entries.has(name)||method===0&&packed!==size)broken();
  total+=size;
  if(total>220*MB)bad('EPUB слишком велик после распаковки.');
  if(!name.endsWith('/'))entries.set(name,{start,packed,size,flags,method,checksum});
  pos+=46+nameLength+extraLength+commentLength;
 }
 if(pos!==end)broken();
 return {entries,buf};
}
async function expand(index,name,max){
 const x=index.entries.get(name);
 if(!x)broken();
 if(x.flags&0x41)bad('Защищённые и зашифрованные EPUB не поддерживаются.');
 if(x.size>max||x.packed>max+MB)bad('Один из разделов EPUB слишком велик.');
 const compressed=index.buf.subarray(x.start,x.start+x.packed);
 let bytes;
 if(x.method===0)bytes=compressed;
 else if(x.method===8){
  let inflater;
  try{inflater=new DecompressionStream('deflate-raw');}
  catch{bad('Эта версия Telegram не умеет раскрывать EPUB. Обновите Telegram или откройте мини-приложение на другом устройстве.');}
  const input=new ReadableStream({
   start(){this.offset=0;},
   pull(c){const end=Math.min(this.offset+8192,compressed.length);if(end===this.offset){c.close();return;}
    c.enqueue(compressed.subarray(this.offset,end));this.offset=end;}
  });
  const reader=input.pipeThrough(inflater).getReader();let n=0;
  bytes=new Uint8Array(x.size);
  try{
   for(let part=await reader.read();!part.done;part=await reader.read()){
    if(n+part.value.byteLength>bytes.byteLength){await reader.cancel();broken();}
    bytes.set(part.value,n);n+=part.value.byteLength;
   }
   if(n!==x.size)broken();
  }finally{reader.releaseLock();}
 }else broken();
 if(crc32(bytes)!==x.checksum)broken();
 return bytes;
}
function decodeText(bytes){
 if(bytes[0]===0xff&&bytes[1]===0xfe)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
 if(bytes[0]===0xfe&&bytes[1]===0xff)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
 if(bytes[0]===60&&bytes[1]===0)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
 if(bytes[0]===0&&bytes[1]===60)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
 return utf8.decode(bytes);
}
function xml(text){
 // No external DTD, entities, or stylesheet processing instructions.
 if(/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/iu.test(text))broken();
 const d=new DOMParser().parseFromString(text,'application/xml');
 if(d.querySelector('parsererror'))broken();
 return d;
}
const els=(node,name)=>Array.from(node?.getElementsByTagNameNS('*',name)??[]);
function archivePath(base,href){
 if(typeof href!=='string'||href.length>1024||!href.trim())return null;
 let decoded;
 try{decoded=decodeURIComponent(href.split('#',1)[0].split('?',1)[0]);}catch{return null;}
 if(!decoded)return base||null;
 if(decoded.startsWith('/')||/[\\:\u0000-\u001f\u007f]/u.test(decoded))return null;
 const parts=base.split('/');parts.pop();
 for(const part of decoded.split('/')){
  if(part==='..'){if(!parts.length)return null;parts.pop();}
  else if(part!=='.'&&part)parts.push(part);
 }
 return parts.join('/')||null;
}
function titleText(s,n=180){return String(s??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim().slice(0,n);}
function template(text){
 // Template content in a detached document is never adopted into the app. In
 // particular its script, styles, URLs and event handlers are never activated.
 const t=document.implementation.createHTMLDocument('').createElement('template');
 // XHTML exporters often use <title/>. Treated as HTML this opens a raw-text
 // element and can swallow all chapter text, so close the empty title explicitly.
 t.innerHTML=text.replace(/<title\b([^<>]*?)\/\s*>/giu,'<title$1></title>');
 return t.content;
}
const safeTags=new Set('article aside section div p center h1 h2 h3 h4 h5 h6 b strong i em cite q blockquote pre code samp kbd sub sup del s mark small u br hr ul ol li dl dt dd table thead tbody tr th td ruby rt rp figure figcaption'.split(' '));
const dropTags=new Set('head title script style link meta base iframe frame frameset object embed input textarea button select option form svg math audio video source picture img canvas model template'.split(' '));
function sanitized(text){
 const input=template(text), fragment=document.createDocumentFragment(),queue=[[input,fragment,0]];
 let elements=0;
 for(;queue.length;){
  const [from,to,depth]=queue.pop();
  if(++elements>40000||depth>128)bad('Раздел EPUB слишком сложен для безопасного просмотра.');
  if(from.nodeType===3){to.append(document.createTextNode(from.data));continue;}
  if(from.nodeType!==1&&from.nodeType!==11)continue;
  const tag=from.localName;
  if(dropTags.has(tag))continue;
  let target=to;
  if(safeTags.has(tag)&&from.namespaceURI==='http://www.w3.org/1999/xhtml'){
   target=document.createElement(tag);to.append(target);
  }
  for(let child=from.lastChild;child;child=child.previousSibling)queue.push([child,target,depth+1]);
 }
 return fragment;
}
export async function inspectEpub(blob){
 if(!(blob instanceof Blob)||blob.size>MAX_EPUB_BYTES)bad('Выберите EPUB не больше 25 МБ.');
 try{
  const bytes=await blob.arrayBuffer(),index=zipIndex(bytes);
  const read=(name,max=256*1024)=>expand(index,name,max).then(decodeText);
  if(index.entries.has('mimetype')&&(await read('mimetype',128)).trim()!=='application/epub+zip')broken();
  const container=xml(await read('META-INF/container.xml',65536));
  const roots=els(container,'rootfile');
  const opf=archivePath('',(roots.find(r=>r.getAttribute('media-type')==='application/oebps-package+xml')??roots[0])?.getAttribute('full-path'));
  if(!opf)broken();
  const pack=xml(await read(opf,750*1024));
  const metadata=els(pack,'metadata')[0],manifest=els(pack,'manifest')[0],spine=els(pack,'spine')[0];
  const items=new Map();
  for(const item of els(manifest,'item')){
   const id=item.getAttribute('id'),path=archivePath(opf,item.getAttribute('href'));
   if(id&&path&&index.entries.has(path))items.set(id,{path,type:item.getAttribute('media-type'),properties:item.getAttribute('properties')??''});
  }
  const chapters=els(spine,'itemref').filter(node=>node.getAttribute('linear')!=='no')
   .map(node=>items.get(node.getAttribute('idref'))).filter(item=>item&&/^(application\/xhtml\+xml|text\/html)$/u.test(item.type))
   .map(item=>({path:item.path,title:''}));
  if(!chapters.length||chapters.length>MAX_CHAPTERS)bad('В EPUB не нашлось читаемых текстовых разделов.');
  const titleByPath=new Map();
  try{
   const nav=Array.from(items.values()).find(item=>item.properties.split(/\s+/u).includes('nav'));
   if(nav){
    const navigation=template(await read(nav.path,512*1024));
    const section=Array.from(navigation.querySelectorAll('nav')).find(n=>n.getAttribute('epub:type')==='toc')??navigation.querySelector('nav');
    for(const a of section?.querySelectorAll('a[href]')??[]){
     const path=archivePath(nav.path,a.getAttribute('href'));
     if(path&&!titleByPath.has(path))titleByPath.set(path,titleText(a.textContent,100));
    }
   }else{
    const ncx=items.get(spine?.getAttribute('toc'))??Array.from(items.values()).find(item=>item.type==='application/x-dtbncx+xml');
    if(ncx)for(const point of els(xml(await read(ncx.path,512*1024)),'navPoint')){
     const path=archivePath(ncx.path,els(point,'content')[0]?.getAttribute('src')),name=titleText(els(els(point,'navLabel')[0],'text')[0]?.textContent,100);
     if(path&&name&&!titleByPath.has(path))titleByPath.set(path,name);
    }
   }
  }catch{/* table of contents is optional; the package spine is authoritative */}
  for(const [i,c] of chapters.entries())c.title=titleByPath.get(c.path)||'Раздел '+(i+1);
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return {
   id,title:titleText(els(metadata,'title')[0]?.textContent)||titleText(blob.name?.replace(/\.epub$/iu,''))||'Без названия',
   author:titleText(els(metadata,'creator')[0]?.textContent,140),chapters,
   async readChapter(i){
    if(!Number.isInteger(i)||i<0||i>=chapters.length)broken();
    return sanitized(await read(chapters[i].path,MAX_HTML));
   }
  };
 }catch(e){if(e instanceof TypeError||e instanceof RangeError||e instanceof DOMException)broken();throw e;}
}
