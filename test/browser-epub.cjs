const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createHmac}=require('node:crypto');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname,sep}=require('node:path');
const {crc32,deflateRawSync}=require('node:zlib');
const fixtures={
 mimetype:'application/epub+zip',
 'META-INF/container.xml':'<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="Book/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
 'Book/book.opf':'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Тестовая книга</dc:title><dc:creator>Автор теста</dc:creator></metadata><manifest><item id="one" href="first.xhtml" media-type="application/xhtml+xml"/><item id="two" href="second%20part.xhtml" media-type="application/xhtml+xml"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/></manifest><spine><itemref idref="one"/><itemref idref="two"/></spine></package>',
 'Book/nav.xhtml':'<!DOCTYPE html><html><body><nav epub:type="toc"><ol><li><a href="first.xhtml">Начало</a></li><li><a href="second%20part.xhtml#begin">Продолжение</a></li></ol></nav></body></html>',
 'Book/first.xhtml':'<!DOCTYPE html><html><head><title/><link rel="stylesheet" href="https://epub-fixture.invalid/book.css"></head><body><h1>Первая глава</h1><p>Этот <em>текст</em> виден.</p><img src="https://epub-fixture.invalid/cover.png" alt="Внешняя иллюстрация"><iframe src="https://epub-fixture.invalid/preview"></iframe><a href="https://epub-fixture.invalid/">Ссылка остается только текстом.</a><style>body{display:none}</style><audio src="https://epub-fixture.invalid/read"></audio></body></html>',
 'Book/second part.xhtml':'<html><body><h1>Вторая глава</h1>'+Array.from({length:50},(_,i)=>'<p>Абзац '+(i+1)+'. Здесь несколько слов тестовой книги. Мы проверяем, что после закрытия читалка вернёт к этому же абзацу и сохранит номер выбранной главы.</p>').join('')+'</body></html>'
};
function zip(files){
 const data=[],directory=[];let offset=0,bytes=0;
 for(const [member,source] of Object.entries(files)){
  const name=Buffer.from(member),buffer=Buffer.from(source),method=member==='mimetype'?0:8,flags=0x800;
  const compressed=method?deflateRawSync(buffer):buffer,checksum=crc32(buffer),lh=Buffer.alloc(30+name.length),ch=Buffer.alloc(46+name.length);
  lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(flags,6);lh.writeUInt16LE(method,8);lh.writeUInt32LE(checksum,14);
  lh.writeUInt32LE(compressed.length,18);lh.writeUInt32LE(buffer.length,22);lh.writeUInt16LE(name.length,26);name.copy(lh,30);
  ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(flags,8);ch.writeUInt16LE(method,10);ch.writeUInt32LE(checksum,16);
  ch.writeUInt32LE(compressed.length,20);ch.writeUInt32LE(buffer.length,24);ch.writeUInt16LE(name.length,28);ch.writeUInt32LE(offset,42);name.copy(ch,46);
  directory.push(ch);data.push(lh,compressed);offset+=lh.length+compressed.length;bytes+=ch.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(directory.length,8);end.writeUInt16LE(directory.length,10);
 end.writeUInt32LE(bytes,12);end.writeUInt32LE(offset,16);return Buffer.concat([...data,...directory,end]);
}
const token='123456:example-test-token-synthetic';
function signed(id){
 const p=new URLSearchParams({user:JSON.stringify({id,first_name:'Тест'}),auth_date:String(Math.floor(Date.now()/1000)),query_id:'test-query'});
 p.sort();const sk=createHmac('sha256','WebAppData').update(token).digest();
 p.set('hash',createHmac('sha256',sk).update([...p].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();
}
(async()=>{
 const {makeReading}=await import('../cloudflare/reading.mjs');
 const {profileState}=await import('../tgcloud/lib/core.js');
 const {verifiedUser}=await import('../cloudflare/auth.mjs');
 const {validateReaderProgress,makeReaderProgress}=await import('../cloudflare/reader-progress.mjs');
 const offsets=new Map(),saved=new Map(),bookData={},taskData={items:[],prefs:{tutorialDone:true}};
 const store={async get(k){return offsets.get(k);},async put(k,v){offsets.set(k,v);},async transaction(fn){return fn(store);}};
 const reading=makeReading({owner:101,read:async()=>bookData,mutate:async(_id,fn)=>fn(bookData)});
 const assets=resolve('.cf-build/assets'),mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.woff2':'font/woff2'};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');const send=(code,v)=>res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(v));
  try{
   if(url.pathname.startsWith('/api/')){
    const parts=[];for await(const chunk of req)parts.push(chunk);
    const {initData,input}=JSON.parse(Buffer.concat(parts));const actor=(await verifiedUser(initData,token))?.id,owner=actor===101;
    if(url.pathname==='/api/tasks')return send(200,{...profileState(taskData,Date.now(),owner),tutorialDone:true,canDelegate:owner,groupMember:false});
    if(!owner)return send(403,{error:'Раздел доступен только владельцу.'});
    if(['getReaderProgress','setReaderProgress'].includes(input.action)){
     const result=await makeReaderProgress(store,validateReaderProgress(input));
     if(input.action==='setReaderProgress')saved.set(input.id,result.position);
     return send(200,result);
    }
    return send(200,await reading(actor,input));
   }
   const file=resolve(assets,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   assert(file.startsWith(assets+sep));
   res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(await readFile(file));
  }catch(error){send(400,{error:error.message});}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port+'/';
  async function makePage(id){
   const page=await browser.newPage({viewport:{width:360,height:720},locale:'ru-RU',isMobile:true,hasTouch:true});
   const errors=[],external=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.route('https://telegram.org/**',r=>r.abort());
   await page.route('https://epub-fixture.invalid/**',r=>{external.push(r.request().url());return r.abort();});
   await page.addInitScript(app=>window.Telegram={WebApp:{initData:app}},signed(id));
   return {page,errors,external};
  }
  const {page,errors,external}=await makePage(101);
  const choose=page.getByRole('dialog',{name:'Куда зайдём?'}),section=page.getByRole('dialog',{name:'Саморазвитие'}),shelf=page.getByRole('dialog',{name:'Читалка EPUB'}),reader=page.getByRole('dialog',{name:'Тестовая книга'});
  async function openShelf(){await choose.getByRole('button',{name:'Саморазвитие'}).click();await section.getByRole('button',{name:'Читалка EPUB'}).click();await shelf.getByText('На устройстве').or(shelf.getByText('Добавьте книгу в формате EPUB, чтобы читать здесь.')).waitFor();}
  await page.goto(base);await openShelf();
  const upload=shelf.getByLabel('Выберите файл EPUB');
  await upload.setInputFiles({name:'invalid.epub',mimeType:'application/epub+zip',buffer:Buffer.from('not a zip')});
  await shelf.getByRole('alert').getByText(/повреждён/).waitFor();
  await upload.setInputFiles({name:'test.epub',mimeType:'application/epub+zip',buffer:zip(fixtures)});
  await reader.getByRole('heading',{name:'Первая глава'}).waitFor();
  assert.equal(await reader.locator('em').textContent(),'текст');
  assert.equal(await reader.locator('.epub-text :is(img,iframe,style,audio,a)').count(),0);
  assert.deepEqual(external,[]);
  await reader.getByLabel('Тема чтения').selectOption('night');
  assert.equal(await reader.getAttribute('data-tone'),'night');
  await reader.getByRole('button',{name:'Увеличить шрифт'}).click();
  assert.equal(await reader.locator('.epub-text').evaluate(n=>getComputedStyle(n).fontSize),'21px');
  await reader.getByRole('button',{name:'Следующий ›'}).click();
  await reader.getByRole('heading',{name:'Вторая глава'}).waitFor();
  const area=reader.locator('.epub-scroll');
  const before=await area.evaluate(n=>{n.scrollTop=950;return n.scrollTop;});
  await page.waitForTimeout(600);
  await reader.getByRole('button',{name:'Вернуться к книгам'}).click();
  await shelf.getByRole('button',{name:/Продолжить чтение/}).waitFor();
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x=>x.startsWith('oleg-epub-pos-1:'))))?.anchor>1);
  await page.reload();await openShelf();
  await shelf.getByRole('button',{name:/Продолжить чтение/}).click();
  await reader.getByRole('heading',{name:'Вторая глава'}).waitFor();
  assert.ok(Math.abs((await area.evaluate(n=>n.scrollTop))-before)<38);
  assert.equal(await reader.getAttribute('data-tone'),'night');
  assert.equal(await reader.locator('.epub-text').evaluate(n=>getComputedStyle(n).fontSize),'21px');
  assert.ok([...saved.values()].some(p=>p.chapter===1&&p.anchor>1));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth),true);
  assert.deepEqual(errors,[]);
  const guest=await makePage(102);
  await guest.page.goto(base+'?startapp=reading');
  await guest.page.getByRole('button',{name:'Настройки Олега'}).waitFor();
  assert.equal(await guest.page.getByRole('button',{name:'Читалка EPUB'}).count(),0);
  for(const action of ['getReaderProgress','setReaderProgress']){
   const denied=await fetch(base+'api/reading',{method:'POST',body:JSON.stringify({initData:signed(102),input:{action,id:'a'.repeat(64)}})});
   assert.equal(denied.status,403);
  }
  console.log('Private Telegram route, valid EPUB, format rejection, safe markup, no external traffic, dark mode and font, save/reload and guest denial passed.');
 }finally{await browser?.close();await new Promise(resolveClose=>server.close(resolveClose));}
})().catch(error=>{console.error(error);process.exitCode=1;});
