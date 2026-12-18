import {refreshTraffic,trafficDue} from './personal-traffic.mjs'
import {refreshVisaBulletin} from './personal-visa.mjs'

export async function samplePersonalWatch(previous,scheduled,{now=Date.now(),fetcher=fetch}={}){
 const old=previous||{}
 const minute=new Date(scheduled).getUTCMinutes()
 // Existing failures from the incompatible redirect setting can retry once
 // at the next normal source slot. Keep the steady-state cadence unchanged.
 const recovery=old.redirectRecovery||0
 const failed=x=>x?.status==='unavailable'||x?.status==='stale'
 const repairVisa=!(recovery&1)&&failed(old.visaBulletin)
 const repairTraffic=!(recovery&2)&&failed(old.traffic)
 // Separate low-volume checks from each other and the existing hourly first slot.
 if(minute===22&&(repairVisa||!Number.isFinite(old.visaBulletin?.checkedAt)||now-old.visaBulletin.checkedAt>=6*3600000-60000)){
  const visaBulletin=await refreshVisaBulletin(old.visaBulletin,{now,fetcher})
  return {...old,visaBulletin,redirectRecovery:recovery|1}
 }
 if(minute===37&&(repairTraffic||trafficDue(old.traffic,now))){
  const traffic=await refreshTraffic(old.traffic,{now,fetcher})
  return {...old,traffic,redirectRecovery:recovery|2}
 }
 return previous
}
