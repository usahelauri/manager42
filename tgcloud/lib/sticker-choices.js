export function reminderSticker(event){
 if(event.late)return event.lateHour===0?'overdue':event.lateHour===1?'angry':null;
 return ({10080:'control',4320:'working',2880:'waiting',1440:'check',360:'working',60:'check',15:'urgent'})[event.lead]??null;
}
