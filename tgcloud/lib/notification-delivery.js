import {local} from './core.js';
import {deliveredKey,minuteMs} from './notification-plan.js';
const dayMs=1440*minuteMs;
const leaseMs=2*minuteMs;
const maxRetries=5;
const refMatches=(state,ref)=>!ref||state.items.some(t=>t.id===ref.id&&t.occ===ref.occ&&t.rev===ref.rev&&t.due===ref.due&&!t.done);
function fail(state,now,kind){
 const day=local(now).slice(0,10),oldest=local(now-8*dayMs).slice(0,10),counts=state.notificationFailures??={};
 for(const d of Object.keys(counts))if(d<oldest)delete counts[d];
 const bucket=counts[day]??={uncertain:0,failed:0};
 bucket[kind]++;
}
export function reserveNotification(state,key,now,make,metadata={}){
 if(!state.enabled||deliveredKey(state,key))return null;
 const jobs=state.notificationJobs??={},previous=jobs[key];
 if(previous){
  if(!refMatches(state,previous.ref)){delete jobs[key];return null;}
  if(/:late:\d+$/u.test(key)&&!previous.sending){delete jobs[key];return null;}
  if(key.includes(':late-day:')&&!previous.sending&&key.split(':late-day:').at(-1)!==local(now).slice(0,10)){delete jobs[key];return null;}
  if(previous.nextAt>now)return null;
  if(previous.sending||previous.expiresAt<=now){
   delete jobs[key];(state.delivered??={})[key]=now;
   fail(state,now,previous.sending?'uncertain':'failed');
   return null;
  }
 }else if(!make)return null;
 if(!previous&&Object.keys(jobs).length>=100)return null;
 const payload=previous?.payload??make?.(state);
 if(!payload)return null;
 const attempt=(previous?.attempt??0)+1;
 const job={payload,attempt,sending:true,nextAt:now+leaseMs,expiresAt:previous?.expiresAt??metadata.expiresAt??now+45*minuteMs,ref:previous?.ref??metadata.ref};
 jobs[key]=job;
 return job;
}
export function settleNotification(state,key,now,attempt,result){
 const jobs=state.notificationJobs??={},job=jobs[key];
 if(!job?.sending||job.attempt!==attempt)return false;
 if(!refMatches(state,job.ref)&&result.type!=='accepted'&&result.type!=='uncertain'){delete jobs[key];return false;}
 if(result.type==='retry'&&job.attempt<maxRetries&&result.nextAt<job.expiresAt){
  job.sending=false;job.nextAt=result.nextAt;return true;
 }
 delete jobs[key];
 const sent=state.delivered??={};
 for(const [k,v] of Object.entries(sent))if(now-v>10*dayMs)delete sent[k];
 sent[key]=now;
 if(result.type!=='accepted')fail(state,now,result.type==='uncertain'?'uncertain':'failed');
 return true;
}
export function deliveryFailure(error,now){
 const seconds=Number(error?.parameters?.retry_after);
 // A flood-control response is the only retried Telegram write. Timeout or
 // 5xx may follow successful delivery; never resend those without a receipt.
 if((error?.error_code===429||error?.error_code==null)&&Number.isFinite(seconds)&&seconds>0)return {type:'retry',nextAt:now+Math.ceil(seconds)*1000};
 if(error?.error_code>=400&&error.error_code<500)return {type:'failed'};
 return {type:'uncertain'};
}
export function yesterdayDeliveryIssues(state,now){
 const bucket=state.notificationFailures?.[local(now-dayMs).slice(0,10)];
 return {failed:bucket?.failed??0,uncertain:bucket?.uncertain??0};
}
