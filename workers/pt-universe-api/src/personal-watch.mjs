import {refreshTraffic,trafficDue} from './personal-traffic.mjs'
import {refreshVisaBulletin} from './personal-visa.mjs'

function visaDue(v,now){
 const date=new Date(now),day=date.getUTCDate()
 const waiting=day>=8&&day<=25&&(!v?.month||v.month<=date.toISOString().slice(0,7))
 const interval=waiting?1800000:21600000
 return !Number.isFinite(v?.checkedAt)||now-v.checkedAt>=interval-60000
}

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
 if((minute===22||minute===52)&&(repairVisa||visaDue(old.visaBulletin,now))){
  const visaBulletin=await refreshVisaBulletin(old.visaBulletin,{now,fetcher})
  return {...old,visaBulletin,redirectRecovery:recovery|1}
 }
 if(minute===37&&(repairTraffic||trafficDue(old.traffic,now))){
  const traffic=await refreshTraffic(old.traffic,{now,fetcher})
  return {...old,traffic,redirectRecovery:recovery|2}
 }
 return previous
}

// Paired manual sync shares a short lock, including for simultaneous taps.
export async function repairPersonal(env,digest,now,fetcher=fetch){
 const q=sql=>env.DB.prepare(sql)
 const row=await q('SELECT snapshot,deadline FROM pt_phone4 WHERE id=2').first()
 if(!row||row.deadline>now)return
 const saved=JSON.parse(row.snapshot||'null')
 if(!saved?.public)return
 const old=saved.personal||{}
 const retry=x=>x?.status!=='ok'&&(!x?.checkedAt||now-x.checkedAt>=900000||!old.redirectRecovery)
 const roads=retry(old.traffic)||trafficDue(old.traffic,now)
 const visa=!old.visaBulletin?.checkedAt||now-old.visaBulletin.checkedAt>=120000
 if(!roads&&!visa)return
 // The pairing code lives on row 1. Row 2 uses deadline solely for manual repair.
 const guard="EXISTS(SELECT 1 FROM pt_phone4 WHERE id=1 AND device=? AND expires>?)"
 const lock=await q('UPDATE pt_phone4 SET deadline=? WHERE id=2 AND deadline<=? AND snapshot=? AND '+guard).bind(now+120000,now,row.snapshot,digest,now).run()
 if(!lock.meta.changes)return
 const [traffic,visaBulletin]=await Promise.all([
  roads?refreshTraffic(old.traffic,{now,fetcher}):old.traffic,
  visa?refreshVisaBulletin(old.visaBulletin,{now,fetcher,force:true}):old.visaBulletin
 ])
 const personal={...old,traffic,visaBulletin,redirectRecovery:3}
 // Never replace a concurrently published poll or return a revoked device's selection.
 await q('UPDATE pt_phone4 SET snapshot=? WHERE id=2 AND deadline=? AND snapshot=? AND '+guard).bind(JSON.stringify({...saved,personal}),now+120000,row.snapshot,digest,Date.now()).run()
}
