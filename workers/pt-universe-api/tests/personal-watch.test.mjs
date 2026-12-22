import assert from 'node:assert/strict'
import {weekend,normalizeTraffic,refreshTraffic,trafficDue} from '../src/personal-traffic.mjs'
import {samplePersonalWatch} from '../src/personal-watch.mjs'
const now=Date.parse('2026-12-18T20:37:00Z'),w=weekend(now)
assert.equal(new Date(w.windowStart).toISOString(),'2026-12-19T08:00:00.000Z')
assert.equal(new Date(w.windowEnd).toISOString(),'2026-12-21T08:00:00.000Z')
assert.equal(weekend(Date.parse('2027-03-14T19:00:00Z')).windowEnd-weekend(Date.parse('2027-03-14T19:00:00Z')).windowStart,47*3600000)
const row=(i,title,override={})=>({OBJECTID:i,Road:'I-405',RoadDirection:'Northbound',LastModifiedDate:now-10000,HeadlineMessage:title,RoadClosedFlag:0,...override})
const a=row(10,'<br/>Ramp will be closed from Friday, Dec. 18 to Saturday, Dec. 19.')
const b=row(12,'Construction between December 17 through Dec. 21, 2026.')
const c=row(9,'Two lanes closed on Dec. 21, 2026.')
const d=row(7,'Lane planned closed Saturday, December 26.')
const e=row(5,'Road will close during weekends only.')
const f=row(6,'Disabled vehicle cleared on December 19.',{Road:'SR-400'})
const merged=normalizeTraffic([a,b,c,d,e,f,{...a,OBJECTID:11}],w,now)
assert.deepEqual(merged.map(x=>x.id),['10','12','5'])
assert.deepEqual(merged.map(x=>x.timing),['dated','dated','verify'])
assert.equal(merged[0].kind,'closure');assert.equal(merged[0].startAt,null)
let calls=[]
const fetcher=async (url,opts)=>{assert.equal(opts.redirect,'manual');calls.push(url);return Response.json({features:(calls.length%2?[a,d]:[b]).map(attributes=>({attributes}))})}
const good=await refreshTraffic(null,{now,fetcher})
assert.equal(good.status,'ok');assert.equal(good.total,2);assert.equal(calls.length,2)
for(const url of calls){const u=new URL(url);assert.equal(u.hostname,'data.wsdot.wa.gov');assert.equal(u.searchParams.get('returnGeometry'),'false');assert.equal(u.searchParams.get('resultRecordCount'),'120');assert.ok(u.searchParams.get('geometry'))}
const degraded=await refreshTraffic(good,{now:now+3600000,fetcher:async()=>new Response('',{status:503})})
assert.equal(degraded.status,'stale');assert.equal(degraded.observedAt,now);assert.equal(degraded.events.length,2)
const different=await refreshTraffic(good,{now:now+4*86400000,fetcher:async()=>Response.json({error:{code:400}})})
assert.equal(different.status,'unavailable');assert.equal(different.events.length,0)
assert.equal(trafficDue(good,now+60*60000),false)
assert.equal(trafficDue(good,now+6*3600000),true)
assert.equal(trafficDue(good,now+4*86400000),true)
const readCount=calls.length
const saved=await samplePersonalWatch(null,now,{now,fetcher})
assert.equal(saved.traffic.total,2);assert.equal(calls.length,readCount+2)
const recent={...saved,visaBulletin:{checkedAt:now,status:'ok',month:'2026-12'}}
assert.equal(await samplePersonalWatch(recent,now+900000,{now:now+900000,fetcher}),recent)
assert.equal(await samplePersonalWatch(saved,now+3600000,{now:now+3600000,fetcher}),saved)
assert.equal(calls.length,readCount+2)
console.log('PASS weekend Pacific and DST, exact roads, dated vs unknown, de-duplication, conditional selection, stale retention and no old-window leaks')

// Manual redirect policy never follows a 3xx, even when the response points elsewhere.
let redirected=0
const denied=await refreshTraffic(null,{now,fetcher:async(url,opts)=>{
 assert.equal(new URL(url).hostname,'data.wsdot.wa.gov');assert.equal(opts.redirect,'manual');redirected++
 return Response.redirect('https://external.test/')
}})
assert.equal(denied.status,'unavailable');assert.equal(redirected,1)
// Each pre-fix failure gets one retry in its old hourly slot, not every slot.
let retries=0
const failingFetcher=async()=>{retries++;return new Response(null,{status:503})}
const old={traffic:denied,visaBulletin:{status:'unavailable',checkedAt:now-15*60000}}
const afterVisa=await samplePersonalWatch(old,now+45*60000,{now:now+45*60000,fetcher:failingFetcher})
assert.equal(afterVisa.redirectRecovery,1);assert.equal(retries,1)
const afterRoad=await samplePersonalWatch(afterVisa,now+3600000,{now:now+3600000,fetcher:failingFetcher})
assert.equal(afterRoad.redirectRecovery,3);assert.equal(retries,2)
const second=await samplePersonalWatch(afterRoad,now+75*60000,{now:now+75*60000,fetcher:failingFetcher})
assert.equal(retries,3)
assert.equal(second.visaBulletin.checkedAt,now+75*60000)
const released={...second,visaBulletin:{status:'ok',month:'2027-01',checkedAt:now+75*60000}}
for(const mins of [105,120])assert.equal(await samplePersonalWatch(released,now+mins*60000,{now:now+mins*60000,fetcher:failingFetcher}),released)
assert.equal(retries,3)
