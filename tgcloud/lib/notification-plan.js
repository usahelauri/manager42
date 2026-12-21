import {local,parseLocal,quiet,reminder,offsets,overdueSlot} from './core.js';
export const minuteMs=60000;
const hour=60*minuteMs,dayMs=24*hour;
export const deliveredKey=(state,key)=>Object.hasOwn(state.delivered??{},key);
export function reminderHandled(state,event){
 if(deliveredKey(state,event.id)||state.notificationJobs?.[event.id])return true;
 if(!event.late)return false;
 // During rollout, a task already sent under the old hourly cadence counts for that day.
 const day=local(event.slot).slice(0,10),prefix=event.id.split('late-day:')[0]+'late:';
 return Object.entries(state.delivered??{}).some(([key,at])=>key.startsWith(prefix)&&Number.isFinite(at)&&local(at).slice(0,10)===day)
  ||Object.entries(state.notificationJobs??{}).some(([key,job])=>key.startsWith(prefix)&&job.sending&&Number.isFinite(job.nextAt)&&local(job.nextAt).slice(0,10)===day);
}

// The same time-window function as the dispatcher validates every prospective alarm.
export function digestSlot(actor,day,kind){
 return parseLocal(day+(kind==='morning'?'T09:00':'T21:30'))+(Number.isSafeInteger(actor)&&actor>0?actor%45*1000:0);
}
export function nextNotificationAt(state,now,actor=0){
 if(!state?.enabled)return null;
 let next=Infinity;
 const schedule=at=>{if(Number.isFinite(at))next=Math.min(next,at<=now?now+1000:at);};
 const allowed=at=>quiet(at)?parseLocal(local(at).slice(0,10)+'T09:00'):at;
 const jobs=state.notificationJobs??{};
 for(const job of Object.values(jobs))schedule(allowed(job.nextAt));
 const candidate=(t,at)=>{
  if(at<now)return;
  const ev=reminder(t,at);
  if(ev&&!reminderHandled(state,ev))schedule(at);
 };
 const day=local(now).slice(0,10);
 for(const kind of ['morning','evening']){
  const at=digestSlot(actor,day,kind),key=kind+':'+day;
  schedule(!deliveredKey(state,key)&&!jobs[key]&&now<Math.floor(at/minuteMs)*minuteMs+5*minuteMs?at:at+dayMs);
 }
 for(const t of state.items??[]){
  if(!Number.isFinite(t.due))continue;
  if(t.delegated){
   const check=(status,at)=>{
    const mark=status+':'+t.occ;
    if(!t.delegateNotified?.[mark])schedule(allowed(Math.max(now,at,t.delegateRetryAt?.[mark]??0)));
   };
   if(t.done)check('done',now);
   if(!t.done||t.completed>t.due)check('late',t.due);
  }
  if(t.done)continue;
  const current=reminder(t,now);
  if(current&&!reminderHandled(state,current))schedule(now);
  const dueMinute=Math.floor(t.due/minuteMs)*minuteMs;
  for(const [lead] of offsets)candidate(t,dueMinute-lead*minuteMs);
  const firstSlot=overdueSlot(t,t.due);
  const slot=Math.max(firstSlot,overdueSlot(t,now));
  candidate(t,slot);
  candidate(t,slot+dayMs);
 }
 return Number.isFinite(next)?next:null;
}
export function reminderExpiry(task,event,now){
 const due=Math.floor(task.due/minuteMs)*minuteMs;
 if(event.late)return Math.min(event.slot+hour,parseLocal(local(event.slot+dayMs).slice(0,10)+'T00:00'));
 const start=due-event.lead*minuteMs;
 return Math.max(now+1000,Math.min(due,start+10*minuteMs));
}
export function hasDelegationNotice(state,now){
 return state.items.some(t=>t.delegated&&(
  t.done&&!t.delegateNotified?.['done:'+t.occ]&&(t.delegateRetryAt?.['done:'+t.occ]??0)<=now
  ||t.due<=now&&(!t.done||t.completed>t.due)&&!t.delegateNotified?.['late:'+t.occ]&&(t.delegateRetryAt?.['late:'+t.occ]??0)<=now));
}
