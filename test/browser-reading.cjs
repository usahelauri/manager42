const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname,sep}=require('node:path');
(async()=>{
 const {makeReading}=await import('../cloudflare/reading.mjs');
 const {profileState}=await import('../tgcloud/lib/core.js');
 let data={items:[],prefs:{tutorialDone:true}}, stored={};
 const reading=makeReading({owner:101,read:async()=>structuredClone(stored),mutate:async(_id,fn)=>{
  const d=structuredClone(stored),out=fn(d);stored=d;return out;
 }});
 const assets=resolve('.cf-build/assets');
 const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.woff2':'font/woff2'};
 const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  try{
   if(url.pathname.startsWith('/api/')){
    const parts=[];for await(const chunk of req)parts.push(chunk);
    const {initData,input}=JSON.parse(Buffer.concat(parts));
    const owner=initData==='test-owner';
    const result=url.pathname==='/api/tasks'?{...profileState(data,Date.now(),owner),tutorialDone:true,canDelegate:owner,groupMember:false}:
     await reading(owner?101:102,input);
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result));return;
   }
   const file=resolve(assets,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   assert(file.startsWith(assets+sep));
   res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'}).end(await readFile(file));
  }catch(error){res.writeHead(400,{'Content-Type':'application/json'}).end(JSON.stringify({error:error.message}));}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
  const base='http://127.0.0.1:'+server.address().port+'/';
  async function makePage(app){
   const page=await browser.newPage({viewport:{width:360,height:720},locale:'ru-RU'});
   await page.route('https://telegram.org/**',r=>r.abort());
   await page.addInitScript(app=>window.Telegram={WebApp:{initData:app}},app);
   return page;
  }
  const page=await makePage('test-owner'), errors=[];page.on('pageerror',e=>errors.push(String(e)));
  const choose=page.getByRole('dialog',{name:'Куда зайдём?'});
  const box=page.getByRole('dialog',{name:'Саморазвитие'});
  const selected=box.getByRole('checkbox',{name:'Прочитано: Первая книга',exact:true});
  await page.goto(base);
  await choose.getByRole('button',{name:'Саморазвитие'}).click();
  await box.getByText('Добавьте книги, которые хотите прочитать.').waitFor();
  await box.getByRole('button',{name:/Добавить книги/}).click();
  await box.getByRole('textbox',{name:'Названия книг'}).fill('Первая книга\nВторая книга');
  await box.getByRole('button',{name:'Добавить в список',exact:true}).click();
  await box.getByText('Добавлено: 2.',{exact:true}).waitFor();
  await selected.check();
  await box.getByText('Прочитано: 1 из 2').waitFor();
  assert.equal(await selected.isChecked(),true);
  await box.getByRole('button',{name:'Прочитано',exact:true}).click();
  assert.deepEqual(await box.getByRole('checkbox').count(),1);
  await page.reload();await choose.getByRole('button',{name:'Саморазвитие'}).click();
  await selected.waitFor();assert.equal(await selected.isChecked(),true);
  await selected.uncheck();
  await box.getByText('Прочитано: 0 из 2').waitFor();
  assert.equal(await selected.isChecked(),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth),true);
  assert.deepEqual(errors,[]);
  const guest=await makePage('test-guest');
  await guest.goto(base+'?startapp=reading');
  await guest.getByRole('button',{name:'Настройки Олега'}).waitFor();
  assert.equal(await guest.getByRole('button',{name:'Разделы'}).count(),0);
  assert.equal(await guest.getByRole('dialog',{name:'Саморазвитие'}).count(),0);
  console.log('Owner: import, mark, filter, reload, unmark. Guest: no section or deep link.');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
