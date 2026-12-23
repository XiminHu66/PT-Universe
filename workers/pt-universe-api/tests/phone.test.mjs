import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const db=new DatabaseSync(':memory:')
const DB={prepare(sql){return{bind(...v){this.args=v;return this},first(){return db.prepare(sql).get(...(this.args||[]))},run(){return {meta:db.prepare(sql).run(...(this.args||[]))}}}}}
let reads=0,hot=false,watch=0,missing=false
const now=new Date().toISOString()
const env={DB,PT_UNIVERSE_DATA:{async get(k){reads++
 if(missing)return null
 if(k.includes('/cloudflare/'))return JSON.stringify({packet:{quotas:[{id:'cf-kv-write',used:hot?880:40,observedAt:now}]}})
 return null}}}
async function monitorTransport(e,p,m){assert.equal(p,'/state');assert.equal(m,'GET');watch++;reads++;return Response.json({objects:[{type:'shopping',secret:'never-output'},{type:'hotel',config:{}},{type:'uscis'}],events:[]})}
async function readVpsSnapshot(){reads++;return {sampleAt:now,cpu:{percent:12}}}
const hash=async x=>Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(x))).toString('hex')
const {phoneRoute}=new Function('verifyMonitorToken','verifyResourceToken','monitorTransport','readVpsSnapshot','sanitizeVpsSnapshot','hash',fs.readFileSync(new URL('../src/phone.mjs',import.meta.url),'utf8').replace(/^import.*$/gm,'').replaceAll('export async','async')+';return {phoneRoute}')(k=>k==='admin',k=>k==='resource',monitorTransport,readVpsSnapshot,v=>v,hash)
async function call(op,token='admin',body={}){
 const url=new URL('https://localhost/api/phone/'+op)
 const r=await phoneRoute(new Request(url,{method:['snapshot','status'].includes(op)?'GET':'POST',headers:{authorization:'Bearer '+token},body:['snapshot','status'].includes(op)?undefined:JSON.stringify(body)}),env,url)
 return {status:r.status,...await r.json()}
}
assert.equal((await call('settings','bad')).status,401)
await call('settings')
assert.equal((await call('pair')).status,403)
const pair=await call('pair','admin',{resource:'resource'})
const {key}=await call('claim',pair.code)
assert.equal((await call('claim',pair.code)).status,401)
assert.equal((await call('save',key)).status,401)
assert.equal((await call('save','admin',{date:'bad'})).status,400)
await call('save','admin',{route:'SEA-DFW',price:'199',month:'2026-12',date:'2023-08-01'})
const first=await call('snapshot',key)
assert(!JSON.stringify(first).includes('never-output'))
assert.equal(first.data.watch.shopping,1);assert.equal(first.manual.price,'199')
assert.equal(first.data.values['vps-cpu'],12)
assert.equal(reads,8)
db.exec('UPDATE pt_phone4 SET due=0')
await Promise.all(Array.from({length:25},()=>call('snapshot',key)))
assert.equal(reads,16);assert.equal(watch,2)
hot=true;db.exec('UPDATE pt_phone4 SET due=0')
assert.equal((await call('snapshot',key)).data.hot,true)
assert.equal(reads,17)
missing=true;hot=false;db.exec('UPDATE pt_phone4 SET due=0')
const kept=await call('snapshot',key)
assert.equal(kept.data.values['cf-kv-write'],88)
assert.equal(kept.data.times['cf-kv-write'],Date.parse(now))
assert.equal(kept.data.hot,false)
assert.deepEqual(kept.data.usage,{})
assert.equal(reads,25)
const settings=await call('settings')
assert.equal(settings.watch.shopping,1)
assert(!JSON.stringify(settings).includes('cf-kv-write'))
await call('revoke');assert.equal((await call('snapshot',key)).status,401)
console.log('PASS claim, replay, permissions, settings, redaction, 25-way concurrency, hot KV, revocation')
for(const [days,minutes] of [[1,1],[45,12],[365,30]]){
 const t=Date.now(),p=await call('pair','admin',{resource:'resource',days,minutes})
 assert(Math.abs(p.deadline-t-minutes*60000)<2000)
 const d=await call('claim',p.code);assert.equal(d.status,200)
 assert(Math.abs(d.expires-Date.now()-days*86400000)<2000)
 assert.equal((await call('settings')).expires,d.expires)
}
for(const [days,minutes] of [[0,1],[1,31],[366,1],[1,0],[1.1,2],['1',3]])assert.equal((await call('pair','admin',{resource:'resource',days,minutes})).status,400)
const p=await call('pair','admin',{resource:'resource'})
db.exec('UPDATE pt_phone4 SET deadline=0')
assert.equal((await call('claim',p.code)).status,401)
console.log('PASS expiry, boundaries, selected device lifetime, invalid requests')

const retain=new Function(fs.readFileSync(new URL('../src/phone.mjs',import.meta.url),'utf8').split('function retainCounters')[1].split('export async function phoneRoute')[0].replace(/^/,'return function retainCounters'))()
const past={values:{'gh-cache':52,'cf-requests':77,'vps-cpu':80},times:{'gh-cache':900,'cf-requests':900,'vps-cpu':900},lower:['gh-cache']}
const newer=retain(past,{values:{'gh-cache':2,'cf-requests':0},times:{'gh-cache':800,'cf-requests':950},lower:[]})
assert.deepEqual(newer.values,{'gh-cache':52,'cf-requests':0})
assert.deepEqual(newer.lower,['gh-cache'])
console.log('PASS missing periods, out-of-order readings, reset to zero and scope boundaries')

// Exercise the independent scheduler and the phone route without a browser session.
const {pollPhone}=await import('../src/phone-poll.mjs')
const pair2=await call('pair','admin',{resource:'resource'})
const liveKey=(await call('claim',pair2.code)).key
let stamp=Math.floor(Date.now()/3600000)*3600000-2*3600000+420000
let queries=0,requests=0,kvReads=0,historyReads=0,fail=false,storageRequests=0,limitStorage=false,listStatus=200,billStatus=200
const feed={DB,RESOURCE_CF_ACCOUNT_ID:'a'.repeat(32),RESOURCE_CF_TOKEN:'test-cf',RESOURCE_GITHUB_TOKEN:'test-gh',PT_UNIVERSE_DATA:{get:async k=>{
 assert.equal(k,'private/resources/inventory-v1');kvReads++
 return JSON.stringify({quotas:[{id:'gh-storage',limit:.5},{id:'gh-compute',unit:'USD',limit:12}]})
}}}
const list=Array.from({length:20},(_,i)=>({name:'repo'+i,private:true,owner:{login:'XiminHu66'}}))
const fetcher=async (url,opt)=>{
 if(url.includes('cloudflare.com/')){
  queries++
  if(fail)return Response.json({errors:[{message:'permission denied'}]})
  return Response.json({data:{viewer:{accounts:[{kvOperationsAdaptiveGroups:[{dimensions:{actionType:'write'},sum:{requests:125}}],d1AnalyticsAdaptiveGroups:[{sum:{rowsRead:25000,rowsWritten:450}}],workersInvocationsAdaptive:[{sum:{requests:7200}}]}]}}})
 }
 requests++
 if(url.includes('/user/repos?'))return Response.json(list,{status:listStatus})
 if(url.includes('/settings/billing/usage'))return Response.json({usageItems:[{sku:'actions_linux',product:'actions',unitType:'minutes',quantity:10,grossAmount:3,repositoryName:'repo1',date:new Date(stamp).toISOString()}]},{status:billStatus})
 if(url.includes('/artifacts?'))return Response.json({total_count:1,artifacts:[{size_in_bytes:1000000}]})
 if(url.endsWith('/cache/usage')){
  storageRequests++
  if(limitStorage){limitStorage=false;return Response.json({}, {status:429,headers:{'retry-after':'1200'}})}
  return Response.json({active_caches_size_in_bytes:100000000})
 }
 throw Error('unexpected')
}
const tick=()=>pollPhone(feed,stamp,async()=>{historyReads++;return {quotas:[{id:'cf-browser',used:2,observedAt:new Date(stamp).toISOString()}]}},()=>stamp,fetcher,null)
await Promise.all([tick(),tick(),tick()])
assert.equal(queries,3)
for(let i=1;i<4;i++){stamp+=900000;await tick()}
assert.deepEqual([queries,requests,kvReads,historyReads],[12,42,1,1])
db.exec('UPDATE pt_phone4 SET due=9999999999999,snapshot=NULL WHERE id=1')
const live=await call('snapshot',liveKey)
assert.equal(live.data.values['gh-compute-usage'],25)
assert.equal(live.data.values['gh-artifacts'],4)
assert.equal(live.data.values['gh-cache'],1)
assert.equal(live.data.values['cf-kv-write'],12.5)
assert.equal(live.data.values['cf-browser'],20)
assert(!JSON.stringify(live).includes('repo1'))
assert.equal((await call('status','bad')).status,401)
const sampleTime=live.data.times['cf-kv-write']
fail=true;stamp+=900000;await tick()
const degraded=await call('snapshot',liveKey)
assert.equal(degraded.data.health.cloudflare.state,'authorization_required')
assert.equal(degraded.data.times['cf-kv-write'],sampleTime)
stamp+=900000;await tick();assert.equal(queries,15)
await call('revoke');stamp+=900000;assert.equal(await tick(),'inactive')
console.log('PASS scheduled live merge, hourly limits, duplicate lock, permission errors, backoff and revoked device')


// A rate limit suppresses requests during its lease, not all future storage batches.
const pair3=await call('pair','admin',{resource:'resource'})
const recoverKey=(await call('claim',pair3.code)).key
db.exec('DELETE FROM pt_phone4 WHERE id=2')
stamp=Math.floor(Date.now()/3600000)*3600000-3*3600000+420000
fail=false
limitStorage=true
await tick()
const limitedStorage=await call('snapshot',recoverKey)
assert.equal(limitedStorage.data.health.storage.state,'rate_limited')
assert.equal(limitedStorage.data.values['gh-compute-usage'],25)
const stopped=storageRequests
stamp+=900000;await tick()
assert.equal(storageRequests,stopped)
stamp+=900000;await tick()
assert.equal(storageRequests-stopped,5)
const recovered=await call('snapshot',recoverKey)
assert.notEqual(recovered.data.health.storage.state,'rate_limited')
assert.equal(recovered.data.values['gh-cache'],1)
assert.equal(recovered.data.values['cf-kv-write'],12.5)
assert.equal((await call('status','resource')).attemptAt,stamp)

stamp+=1800000;listStatus=403;billStatus=429
await tick()
const different=await call('snapshot',recoverKey)
assert.equal(different.data.health.billing.state,'rate_limited')
assert.equal(different.data.health.storage.state,'authorization_required')
assert.equal(different.data.values['gh-compute-usage'],25)
stamp+=4*900000;billStatus=200
await tick()
const inventoryMissing=await call('status','resource')
assert.equal(inventoryMissing.live.health.billing.state,'inventory_unavailable')
assert.equal(inventoryMissing.live.health.storage.state,'authorization_required')
assert.equal(inventoryMissing.live.values['gh-compute-usage'],25)
const pendingStamp=stamp+900000
db.prepare('UPDATE pt_phone4 SET due=? WHERE id=2').run(Math.floor(pendingStamp/900000))
const pending=await call('status','resource')
assert.equal(pending.attemptAt,pendingStamp)
assert.equal(pending.live.at,stamp)
assert.equal((await call('status',recoverKey)).status,401)
console.log('PASS storage 429 cooldown / recovery, distinct GitHub billing and repo outcomes, no exposure to device credential; owner can detect an unfinished lease')

// New personal data keeps the existing owner/device privileges; Resource Overview cannot fetch it.
const p4=await call('pair','admin',{resource:'resource'})
const personalKey=(await call('claim',p4.code)).key
db.exec('UPDATE pt_phone4 SET due=9999999999999 WHERE id=1')
const row2=db.prepare('SELECT snapshot FROM pt_phone4 WHERE id=2').get()
const savedPersonal={traffic:{status:'ok',events:[],checkedAt:Date.now()},visaBulletin:{status:'ok',month:'2026-12',finalAction:'2023-08-01',datesForFiling:'2024-07-01',url:'https://travel.state.gov/bulletin',_cache:{etag:'do-not-expose'}}}
db.prepare('UPDATE pt_phone4 SET snapshot=? WHERE id=2').run(JSON.stringify({...JSON.parse(row2.snapshot),personal:savedPersonal}))
assert.equal((await call('snapshot',personalKey)).data.personal.visaBulletin.month,'2026-12')
assert.equal((await call('settings')).personal,undefined)
assert.equal((await call('settings','resource')).status,401)
assert(!JSON.stringify(await call('status','resource')).includes('visaBulletin'))
assert(!JSON.stringify(await call('snapshot',personalKey)).includes('do-not-expose'))
assert(!JSON.stringify(await call('settings')).includes('do-not-expose'))
await call('revoke');assert.equal((await call('snapshot',personalKey)).status,401)
console.log('PASS Personal Watch uses existing owner/device only, no Resource Overview or source cache metadata exposure')

// Production callers still call pollPhone with no new arguments; its private default sampler runs.
const p5=await call('pair','admin',{resource:'resource'})
const device5=(await call('claim',p5.code)).key
const slot37=Math.floor(Date.now()/3600000)*3600000+37*60000
db.prepare("UPDATE pt_phone4 SET due=0,snapshot='null' WHERE id=2").run()
let publicReads=0
await pollPhone({DB},slot37,async()=>null,()=>slot37,async url=>{
 assert.equal(new URL(url).hostname,'data.wsdot.wa.gov')
 publicReads++;return Response.json({features:[]})
})
assert.equal(publicReads,2)
assert.equal((await call('snapshot',device5)).data.personal.traffic.status,'ok')
assert.equal((await call('status','resource')).live.personal,undefined)
assert.equal((await call('settings')).personal,undefined)
await call('revoke')
console.log('PASS unchanged Worker entry reaches the private default sampler, one existing persisted row and no shared settings payload')

const {repairPersonal}=await import('../src/personal-watch.mjs')
const pair6=await call('pair','admin',{resource:'resource'})
const key6=(await call('claim',pair6.code)).key
db.exec("UPDATE pt_phone4 SET due=9999999999999 WHERE id=1")
db.prepare("UPDATE pt_phone4 SET snapshot=?,deadline=0 WHERE id=2").run(JSON.stringify({public:{at:Date.now(),values:{},times:{}},personal:{traffic:{status:'unavailable'},visaBulletin:{status:'unavailable'}}}))
let attempts=0,trafficReads=0,visaReads=0
async function manual(token){
 const url=new URL('https://localhost/api/phone/snapshot')
 const resp=await phoneRoute(new Request(url,{headers:{authorization:'Bearer '+token,'X-PT-Refresh':'manual'}}),env,url,async(digest,overdue)=>{
  attempts++
  assert.equal(overdue,false)
  await repairPersonal(env,digest,Date.now(),async url=>{
   if(url.includes('wsdot.wa.gov')){trafficReads++;return Response.json({features:[]})}
   visaReads++;throw Error('offline')
  })
 })
 return {status:resp.status,...await resp.json()}
}
assert.equal((await manual('0'.repeat(64))).status,401)
assert.equal(attempts,0)
await Promise.all([manual(key6),manual(key6)])
const fixed=await manual(key6)
assert.equal(fixed.data.personal.traffic.status,'ok')
assert.equal(fixed.data.personal.visaBulletin.status,'unavailable')
assert.deepEqual([trafficReads,visaReads],[2,1])
await call('revoke')
assert.equal((await manual(key6)).status,401)
console.log('PASS manual sync device gate, concurrent recovery, independent upstream failure and two-minute lock')
