import {goalProgress,goalValue} from './core.js?v=33';
const el=(tag,text,cls)=>{const a=document.createElement(tag);if(text!=null)a.textContent=text;if(cls)a.className=cls;return a;};
const button=(text,action,cls='minor')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
let dialog;
function formFor(category,caption,goal,save){
 if(dialog?.open)return;
 dialog?.remove();
 dialog=el('dialog',null,'goal-dialog');
 dialog.setAttribute('aria-labelledby','goal-title');
 const form=el('form',null,'panel goal-form'), head=el('header');
 const heading=el('h2',goal?'Изменить цель':'Новая цель');heading.id='goal-title';
 const close=button('×',()=>dialog.close(),'close');close.setAttribute('aria-label','Закрыть');
 head.append(heading,close);
 const field=(title,value,{decimal=false,max=80,optional=false,placeholder=''}={})=>{
  const label=el('label',title), input=el('input');input.value=value??'';
  input.name=title;input.maxLength=max;input.placeholder=placeholder;input.required=!optional;
  if(decimal)input.inputMode='decimal';label.append(input);return {label,input};
 };
 const name=field('Название',goal?.title,{placeholder:'Например, сократить время подачи'});
 const unit=field('Единица',goal?.unit,{max:16,optional:true,placeholder:'мин, ₽, %'});
 const start=field('Было',goal?.start,{decimal:true,max:14,placeholder:'25'});
 const current=field('Сейчас',goal?.current,{decimal:true,max:14,optional:!goal,placeholder:'Если пусто, возьмём «Было»'});
 const target=field('Цель',goal?.target,{decimal:true,max:14,placeholder:'15'});
 const numbers=el('div',null,'goal-fields');numbers.append(start.label,current.label,target.label);
 const err=el('p',null,'error');err.setAttribute('role','alert');
 const actions=el('div',null,'goal-actions');
 const submit=el('button','Сохранить','primary');submit.type='submit';actions.append(submit);
 let busy=false;
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 async function apply(input){
  if(busy)return;
  busy=close.disabled=true;err.textContent='';
  for(const ctl of actions.querySelectorAll('button'))ctl.disabled=true;
  try{await save({...input,category,version:goal?.version??null});dialog.close();}
  catch(e){err.textContent=e.message;}
  finally{busy=close.disabled=false;for(const ctl of actions.querySelectorAll('button'))ctl.disabled=false;}
 }
 form.onsubmit=e=>{
  e.preventDefault();
  void apply({action:'saveGoal',title:name.input.value,unit:unit.input.value,start:start.input.value,current:current.input.value.trim()||start.input.value,target:target.input.value});
 };
 if(goal)actions.append(button('Убрать цель',e=>{
  const b=e.currentTarget;
  if(!b.dataset.ok){b.dataset.ok='1';b.textContent='Подтвердить удаление';return;}
  void apply({action:'deleteGoal'});
 }));
 form.append(head,el('p','Категория: '+caption,'goal-secondary'),name.label,numbers,unit.label,err,actions);
 dialog.append(form);document.body.append(dialog);dialog.showModal();
}
export function goalCard(category,caption,goal,save){
 const block=el('section',null,'category-goal');
 const head=el('div',null,'goal-head'), heading=el('h3','Цель категории');
 const edit=button(goal?'Изменить цель':'Задать цель',()=>formFor(category,caption,goal,save));
 head.append(heading,edit);block.append(head);
 if(!goal){block.append(el('p','Укажите, с чего начали и какого результата хотите.','goal-secondary'));return block;}
 block.append(el('strong',goal.title,'goal-title'));
 const values=el('dl',null,'goal-values');
 for(const [label,key] of [['Было','start'],['Сейчас','current'],['Цель','target']]){
  const pair=el('div');pair.append(el('dt',label,'goal-secondary'),el('dd',goalValue(goal[key],goal.unit)));values.append(pair);
 }
 const progress=goalProgress(goal), meter=el('progress');meter.max=100;meter.value=progress.percent;meter.setAttribute('aria-label','Прогресс цели');
 block.append(values,meter,el('p',progress.reached?'Цель достигнута':'Прогресс: '+progress.percent+'%','goal-secondary'));
 return block;
}
