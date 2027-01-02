// Synthetic data only. Run with node tests/model.test.mjs, no dependencies.
import {advance, batch, decode, diff, receipt, restore} from '../model.mjs';
let count=0;
function check(ok,name) {
  if(!ok)throw Error(name);
  count++;
}
function rejects(fn,name) {
  let threw=false;
  try{fn()}catch{threw=true}
  check(threw,name);
}
const id='TST0000000001', other='TST0000000002';
const t='2025-05-02T12:00:00.000Z', later='2025-06-16T03:30:00.000Z';
const event={eventCode:'TEST',eventId:'one',eventTimestamp:t,createdAtTimestamp:t};
const details={data:{receiptNumber:id,formType:'I-485',events:[event,{...event,eventId:'two'}],
  submissionDate:'2025-05-01',updatedAtTimestamp:t,actionRequired:false,closed:false,
  evidenceRequests:[],notices:[],applicantName:'OMIT',representativeName:'OMIT',documents:['OMIT']}};
const status={receiptNumber:id,jurisdiction:'XYZ',currentActionCode:'TEST',statusTitle:'Testing',currentActionCodeDate:t};
const empty={data:null};
const merged=batch(decode([details,status,empty].map(x=>JSON.stringify(x)).join('\n')));
check(merged.skipped===1&&merged.items.length===1,'group by receipt and skip null');
const first=advance(null,merged.items[0],t);
const base=first.record;
check(first.first&&base.seen.details===t&&base.seen.status===t&&!base.seen.location,'first import');
check(!JSON.stringify(base).includes('OMIT'),'strip personal data and documents');
check(receipt(' tst-0000000001 ')===id,'normalize receipt');
check(batch([status,{...status,receiptNumber:other}]).items.length===2,'two cases');
rejects(()=>batch([status,{...status,jurisdiction:'ABC'}]),'duplicate conflict');
rejects(()=>batch([empty]),'null is not a check');
rejects(()=>decode('not JSON'),'invalid JSON');
rejects(()=>batch([{receiptNumber:id,submissionDate:'2025-02-30'}]),'invalid date');
rejects(()=>batch([{...status,receiptNumber:'bad'}]),'bad receipt');
rejects(()=>batch([{...status,closed:'false'}]),'malformed boolean');
rejects(()=>batch([{...status,cmsFailure:true}]),'server error');
const apply=(record,row)=>advance(record,batch([row]).items[0],later);
const repeat=apply(base,{...details.data,events:[...details.data.events].reverse()});
check(!repeat.changes.length&&repeat.record.history.length===1&&repeat.record.checked===later,'reordered records');
check(repeat.record.seen.status===t&&repeat.record.seen.details===later,'partial import timestamps');
const extra={...details.data,updatedAtTimestamp:later,events:[...details.data.events,{...event,eventId:'three',createdAtTimestamp:later}]};
const changed=apply(base,extra);
check(changed.changes.some(x=>x.text.includes('TEST +1')),'same event time new row');
check(changed.record.history[1].data.jurisdiction==='XYZ','preserve other source');
check(apply(base,{receiptNumber:id,updatedAtTimestamp:later}).changes.length===1,'timestamp only');
check(apply(base,{...status,jurisdiction:'ABC'}).changes.some(x=>x.key==='jurisdiction'),'office change');
check(apply(base,{...details.data,actionRequired:true,evidenceRequests:[{letterId:'test'}]}).changes.length===2,'evidence request');
check(diff({events:[event]},{events:[{...event,eventId:'different'}]}).length===1,'same count content change');
rejects(()=>apply(changed.record,details),'stale snapshot');
rejects(()=>apply(base,{...status,formType:'I-131'}),'form mismatch');
rejects(()=>apply(base,{...status,receiptNumber:other}),'wrong case');
const backup={format:'pt-uscis/1',cases:[changed.record]};
const copy=restore(JSON.parse(JSON.stringify(backup)))[0];
check(copy.history.length===2&&!apply(copy,extra).changes.length,'backup round trip');
rejects(()=>restore({...backup,cases:[base,base]}),'duplicate backup');
let many=base;
for(let i=0;i<110;i++)many=apply(many,{...status,statusTitle:'Example '+i}).record;
check(many.history.length===100,'bounded history');
console.log(count+' checks passed');
