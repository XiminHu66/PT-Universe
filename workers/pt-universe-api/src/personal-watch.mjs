import {refreshTraffic,trafficDue} from './personal-traffic.mjs'
import {refreshVisaBulletin} from './personal-visa.mjs'

export async function samplePersonalWatch(previous,scheduled,{now=Date.now(),fetcher=fetch}={}){
 const old=previous||{}
 const minute=new Date(scheduled).getUTCMinutes()
 // Separate low-volume checks from each other and the existing hourly first slot.
 if(minute===22&&(!Number.isFinite(old.visaBulletin?.checkedAt)||now-old.visaBulletin.checkedAt>=6*3600000-60000)){
  const visaBulletin=await refreshVisaBulletin(old.visaBulletin,{now,fetcher})
  return {...old,visaBulletin}
 }
 if(minute===37&&trafficDue(old.traffic,now)){
  const traffic=await refreshTraffic(old.traffic,{now,fetcher})
  return {...old,traffic}
 }
 return previous
}
