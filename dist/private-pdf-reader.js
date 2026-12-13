const vendor=new URL('./pdfjs/',import.meta.url);
const asset=name=>new URL(name,vendor).href;
const node=(tag,text)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;return a;};
const btn=(text,action)=>{const a=node('button',text);a.className='minor';a.type='button';a.onclick=action;return a;};
const M=1024*1024;
export async function openPrivatePdf(entry,getRange,sync,account=''){
 const dialog=node('dialog'),panel=node('div'),heading=node('header'),h=node('h2',entry.title),content=node('div'),controls=node('div'),wrap=node('div'),status=node('p','Открываю PDF…'),position=node('input');
 dialog.className='cal-dialog disk-reader';panel.className='panel cal-panel';content.className='cal-content';wrap.className='private-pdf-page';controls.className='private-pdf-controls';status.className='cal-muted';status.setAttribute('role','status');
 dialog.setAttribute('aria-label',entry.title);
 const close=btn('×',()=>dialog.close());close.className='close';close.setAttribute('aria-label','Закрыть PDF');
 const abort=new AbortController();
 let loading,doc,rendering,page=1,total=0,zoom=1,request=0,save=Promise.resolve(),closed=false;
 const scope=/^\d{1,16}$/.test(account)?':'+account:'';
 const localKey='oleg:pdf-page'+scope+':'+entry.id;
 const stay=document.activeElement;
 function fail(message){if(!closed)status.textContent=message;}
 async function show(next,remember=true){
  if(closed||!doc||!Number.isInteger(next)||next<1||next>total)return;
  page=next;position.value=String(page);
  prev.disabled=page===1;after.disabled=page===total;
  const seq=++request;rendering?.cancel();status.textContent='Страница '+page+' из '+total;
  try{
   const p=await doc.getPage(next);if(closed||seq!==request)return;
   const scale1=p.getViewport({scale:1});
   const fit=Math.min(1.6,Math.max(260,wrap.clientWidth)/scale1.width)*zoom;
   const pixels=Math.min(devicePixelRatio||1,2),scale=Math.min(fit*pixels,Math.sqrt(4_000_000/(scale1.width*scale1.height)));
   const viewport=p.getViewport({scale});
   const canvas=node('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   canvas.style.width=Math.floor(scale1.width*fit)+'px';
   canvas.setAttribute('aria-label','Страница '+next);
   const task=p.render({canvas,viewport,annotationMode:0});
   rendering=task;await task.promise;
   if(closed||seq!==request)return;wrap.replaceChildren(canvas);
   if(remember){const progress={chapter:next-1,anchor:0,ratio:0,at:Date.now()};
    try{localStorage.setItem(localKey,JSON.stringify(progress));}catch{}
    if(next<=1500)save=save.catch(()=>{}).then(()=>sync({action:'setReaderProgress',id:entry.id,position:progress})).catch(()=>{});
   }
   return true;
  }catch(e){if(!closed&&seq===request&&e?.name!=='RenderingCancelledException')fail('Не удалось показать страницу PDF.');}
 }
 const prev=btn('‹',()=>show(page-1)),after=btn('›',()=>show(page+1)),smaller=btn('−',()=>{zoom=Math.max(.65,zoom-.2);show(page,false);}),bigger=btn('+',()=>{zoom=Math.min(3,zoom+.2);show(page,false);});
 prev.setAttribute('aria-label','Предыдущая страница');after.setAttribute('aria-label','Следующая страница');smaller.setAttribute('aria-label','Уменьшить страницу');bigger.setAttribute('aria-label','Увеличить страницу');
 position.type='number';position.min='1';position.step='1';position.inputMode='numeric';position.setAttribute('aria-label','Номер страницы');
 position.addEventListener('change',()=>{const newPage=Number(position.value);if(!Number.isInteger(newPage)||newPage<1||newPage>total)position.value=String(page);else show(newPage);});
 controls.append(prev,position,after,smaller,bigger);controls.hidden=true;
 heading.append(h,close);content.append(controls,status,wrap);panel.append(heading,content);dialog.append(panel);document.body.append(dialog);
 dialog.addEventListener('keydown',e=>{if(e.target===position)return;if(e.key==='ArrowRight'){e.preventDefault();show(page+1);}else if(e.key==='ArrowLeft'){e.preventDefault();show(page-1);}});
 dialog.addEventListener('close',()=>{closed=true;abort.abort();rendering?.cancel();loading?.destroy().catch(()=>{});dialog.remove();stay?.focus();},{once:true});
 dialog.showModal();
 try{
  const {PDFDataRangeTransport,getDocument,GlobalWorkerOptions}=await import(asset('pdf.min.mjs'));
  if(closed)return;
  GlobalWorkerOptions.workerSrc=asset('pdf.worker.min.mjs');
  async function fetchRange(begin,end){
   if(begin<0||end>entry.size||end<=begin)throw Error('range');
   const bytes=new Uint8Array(end-begin);
   for(let p=begin;p<end;p+=4*M){
    const q=Math.min(end,p+4*M),part=await getRange(p,q,abort.signal);
    if(part.byteLength!==q-p)throw Error('length');
    bytes.set(new Uint8Array(part),p-begin);
   }
   return bytes;
  }
  const first=await fetchRange(0,Math.min(entry.size,256*1024));if(closed)return;
  class Range extends PDFDataRangeTransport{
   requestDataRange(begin,end){fetchRange(begin,end).then(data=>{if(!closed)this.onDataRange(begin,data);}).catch(()=>{
    if(!closed){fail('Не удалось загрузить часть PDF. Закройте книгу и откройте снова.');loading?.destroy().catch(()=>{});}
   });}
   abort(){abort.abort();}
  }
  loading=getDocument({range:new Range(entry.size,first,true),rangeChunkSize:256*1024,disableStream:true,disableAutoFetch:true,isEvalSupported:false,enableXfa:false,cMapUrl:asset('cmaps/'),cMapPacked:true,standardFontDataUrl:asset('standard_fonts/'),wasmUrl:asset('wasm/'),iccUrl:asset('iccs/'),maxImageSize:32_000_000,canvasMaxAreaInBytes:64_000_000});
  loading.onPassword=()=>{fail('Этот PDF защищён паролем.');loading.destroy().catch(()=>{});};
  doc=await loading.promise;if(closed)return;
  total=doc.numPages;position.max=String(total);controls.hidden=false;
  let local,remote;try{local=JSON.parse(localStorage.getItem(localKey));}catch{}
  try{remote=(await sync({action:'getReaderProgress',id:entry.id})).position;}catch{}
  const saved=(local?.at??0)>(remote?.at??0)?local:remote;
  return await show(Math.min(total,Math.max(1,(saved?.chapter??0)+1)),false);
 }catch{if(!closed&&status.textContent==='Открываю PDF…')fail('Не удалось открыть PDF. Попробуйте ещё раз.');}
}
