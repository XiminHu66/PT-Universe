// This schedule only runs for an active paired device. id=2 holds bounded
// aggregates and a lease, separate from id=1 (owner / VPS / watch data).
import {ResourceCollector} from '../../../services/resource-monitor/collector.mjs'
import {cloudflareDatasets} from '../../../services/resource-monitor/cloudflare.mjs'
import {actionsUsage} from '../../../services/resource-monitor/actions.mjs'
import {samplePersonalWatch} from './personal-watch.mjs'
const SLOT=900000, HOUR=3600000
const valid=n=>Number.isFinite(n)&&n>=0
const date=t=>new Date(t).toISOString()
const origin='https://api.github.com'
function failure(e){
 return ['authorization_required','rate_limited','response_too_large'].includes(e?.code)?e.code:'unavailable'
}
export async function pollPhone(env,scheduled,history,clock=Date.now,fetcher=fetch,samplePersonal=samplePersonalWatch){
 const now=clock(),slot=Math.floor(scheduled/SLOT)
 if(!Number.isSafeInteger(slot)||now-scheduled>300000||now<scheduled-30000)return 'late'
 const q=s=>env.DB.prepare(s)
 let owner
 try{owner=await q("SELECT expires FROM pt_phone4 WHERE id=1 AND device<>'' AND expires>?").bind(now).first()}
 catch(e){if(String(e).includes('no such table: pt_phone4'))return 'inactive';throw e}
 if(!owner)return 'inactive'
 const lease=await q('INSERT INTO pt_phone4(id,due) VALUES(2,?) ON CONFLICT(id) DO UPDATE SET due=excluded.due WHERE pt_phone4.due<excluded.due').bind(slot).run()
 if(!lease.meta.changes)return 'duplicate'
 const prev=JSON.parse((await q('SELECT snapshot FROM pt_phone4 WHERE id=2').first()).snapshot)||{}
 const a=prev.public||{values:{},times:{},lower:[],usage:{},health:{}}
 const reader=new ResourceCollector({clock,fetcher,cache:new Map(),inflight:new Map()})
 const health=(k,state)=>{a.health[k]={at:now,state}}
 function add(k,n,at=now,partial=false){
  if(!valid(n)||!valid(at)||at>now+60000||at<(a.times[k]||0))return
  a.values[k]=Math.min(n,100);a.times[k]=at
  a.lower=a.lower.filter(x=>x!==k);if(partial)a.lower.push(k)
 }
 const limits={'cf-requests':100000,'cf-kv-read':100000,'cf-kv-write':1000,'cf-kv-list':1000,'cf-kv-delete':1000,'cf-d1-read':5000000,'cf-d1-write':100000,'cf-browser':10}
 for(const [id,v] of Object.entries(a.usage))if(v.at.slice(0,10)!==date(now).slice(0,10))delete a.usage[id]
 function usage(id,used,at,lower=false){
  if(!valid(used)||!limits[id]||!valid(at)||date(at).slice(0,10)!==date(now).slice(0,10))return
  a.usage[id]={used,at:date(at),limit:limits[id]}
  add(id,100*used/limits[id],at,lower)
 }
 const account=env.RESOURCE_CF_ACCOUNT_ID
 async function cloud(){
  if(!env.RESOURCE_CF_TOKEN||!/^[a-f0-9]{32}$/i.test(account||''))return health('cloudflare','needs_authorization')
  if(prev.cfRetry>now)return
  const groups=cloudflareDatasets(date(now)).filter(g=>['workers','kv','d1'].includes(g.key))
  const results=await Promise.all(groups.map(async g=>{
   try{
    const query='query { viewer { accounts(filter: {accountTag: "'+account+'"}) { '+g.body+' } } }'
    const r=await reader.json('https://api.cloudflare.com/client/v4/graphql',{authorization:'Bearer '+env.RESOURCE_CF_TOKEN,'content-type':'application/json'},{method:'POST',body:JSON.stringify({query})})
    if(r.errors?.length)return r.errors.some(e=>/permission|authoriz|forbidden/i.test(e.message))?'authorization_required':'unavailable'
    const acc=r.data?.viewer?.accounts
    if(acc?.length!==1)return 'authorization_required'
    const pairs=g.take(acc[0])
    if(!pairs.length||!pairs.every(([,n])=>valid(n)))return 'unavailable'
    for(const [id,n] of pairs)usage(id,n,now)
    return 'ok'
   }catch(e){if(e.retryAfter)prev.cfRetry=now+e.retryAfter*1000;return failure(e)}
  }))
  const bad=results.find(s=>s!=='ok')
  health('cloudflare',!bad?'ok':results.includes('ok')?'partial':bad)
  if(!results.includes('ok'))prev.cfRetry=Math.max(prev.cfRetry||0,now+HOUR)
 }
 async function github(){
  if(!env.RESOURCE_GITHUB_TOKEN){health('billing','needs_authorization');health('storage','needs_authorization');return}
  if(prev.ghRetry>now)return
  // Expired rate limits must not permanently stop the storage batches.
  delete prev.ghRetry
  const h=reader.ghHeaders(env)
  const get=url=>reader.json(origin+url,h).catch(e=>{
   if(e.code==='rate_limited')prev.ghRetry=now+(e.retryAfter||3600)*1000
   throw e
  })
  const cycle=Math.floor(slot/4)
  if(prev.cycle!==cycle){
   prev.cycle=cycle
   const d=new Date(now)
   const [list,bill,inventory]=await Promise.allSettled([
    get('/user/repos?affiliation=owner&per_page=100&sort=pushed'),
    get('/users/XiminHu66/settings/billing/usage?year='+d.getUTCFullYear()+'&month='+(d.getUTCMonth()+1)),
    env.PT_UNIVERSE_DATA.get('private/resources/inventory-v1').then(s=>JSON.parse(s||'{}'))
   ])
   const repos=Array.isArray(list.value)?list.value.filter(r=>r.owner?.login?.toLowerCase()==='ximinhu66'&&/^[a-z0-9_.-]+$/i.test(r.name)&&!['.','..'].includes(r.name)):null
   if(!repos?.length){
    // Monthly allowance needs current repo visibility. Do not calculate from old/private metadata.
    health('billing',bill.status==='rejected'?failure(bill.reason):'inventory_unavailable')
    health('storage',repos?'needs_authorization':failure(list.reason))
    prev.repos=[]
    return
   }
   const inv=inventory.value||{}
   prev.cap=inv.quotas?.find(q=>q.id==='gh-storage')?.limit
   prev.partial=repos.length>20
   // Keep at most 20 repo identifiers in the private scheduler row. Never return them.
   prev.repos=repos.slice(0,20).map(r=>({name:r.name,private:r.private===true}))
   prev.cursor=0
   const names=new Set(prev.repos.map(r=>r.name))
   prev.stats=(prev.stats||[]).filter(x=>names.has(x.name))
   try{
    if(!bill.value)throw bill.reason
    const u=actionsUsage(bill.value,list.value,inv,date(now))
    if(!valid(u.computeUsedPercent))health('billing','missing_limit')
    else if(u.coveragePartial&&u.computeUsedPercent===0)health('billing','partial')
    else{add('gh-compute-usage',u.computeUsedPercent,now,u.coveragePartial);health('billing',u.coveragePartial?'partial':'ok')}
   }catch(e){health('billing',failure(e))}
  }
  if(!prev.repos?.length||prev.ghRetry>now)return
  const batch=prev.repos.slice(prev.cursor,prev.cursor+5)
  if(!batch.length)return
  let failed
  for(let i=0;i<batch.length&&!(prev.ghRetry>now);i+=2){
   const group=batch.slice(i,i+2)
   prev.cursor+=group.length
   await Promise.all(group.map(async r=>{
    const api='/repos/XiminHu66/'+r.name+'/actions/'
    const stat=prev.stats.find(s=>s.name===r.name)||{name:r.name}
    if(!prev.stats.includes(stat))prev.stats.push(stat)
    const [cache,art]=await Promise.allSettled([get(api+'cache/usage'),r.private?get(api+'artifacts?per_page=100'):null])
    if(valid(cache.value?.active_caches_size_in_bytes))stat.cache={bytes:cache.value.active_caches_size_in_bytes,at:now}
    else failed=failure(cache.reason)
    if(r.private){
     if(Array.isArray(art.value?.artifacts)&&art.value.artifacts.every(x=>valid(x.size_in_bytes))){
      stat.art={bytes:art.value.artifacts.filter(x=>!x.expired).reduce((n,x)=>n+x.size_in_bytes,0),at:now,partial:art.value.total_count>100}
     }else failed=failure(art.reason)
    }
   }))
  }
  const caches=prev.stats.map(s=>s.cache).filter(x=>x&&now-x.at<2*HOUR)
  const priv=prev.repos.filter(r=>r.private)
  const arts=priv.map(r=>prev.stats.find(s=>s.name===r.name)?.art).filter(x=>x&&now-x.at<2*HOUR)
  const full=caches.length===prev.repos.length&&!prev.partial
  const complete=arts.length===priv.length&&!arts.some(x=>x.partial)&&!prev.partial
  if(caches.length&&(full||!a.times['gh-cache']))add('gh-cache',Math.max(...caches.map(x=>x.bytes))/1e8,Math.min(...caches.map(x=>x.at)),!full)
  if(arts.length&&prev.cap>0&&(complete||!a.times['gh-artifacts']))add('gh-artifacts',arts.reduce((n,x)=>n+x.bytes,0)/1e7/prev.cap,Math.min(...arts.map(x=>x.at)),!complete)
  health('storage',prev.ghRetry>now?'rate_limited':failed||(!prev.cap?'missing_limit':full&&complete?'ok':'partial'))
 }
 const tasks=[cloud(),github()]
 if(prev.browserHour!==Math.floor(slot/4)){
  prev.browserHour=Math.floor(slot/4)
  tasks.push((async()=>{const result=await history();const row=result?.quotas?.find(x=>x.id==='cf-browser')
   if(row&&valid(row.used)){usage(row.id,row.used,Date.parse(row.observedAt),true);health('browser','partial')}else health('browser','unavailable')})())
 }
 if(samplePersonal)tasks.push(Promise.resolve().then(()=>samplePersonal(prev.personal,scheduled,{now,fetcher})).then(result=>{if(result)prev.personal=result}).catch(()=>{}))
 const done=await Promise.allSettled(tasks)
 if(done[0].status==='rejected')health('cloudflare','unavailable')
 if(done[1].status==='rejected')health('storage','unavailable')
 if(done[2]?.status==='rejected')health('browser','unavailable')
 a.at=now;prev.public=a
 const saved=await q("UPDATE pt_phone4 SET snapshot=? WHERE id=2 AND due=? AND EXISTS(SELECT 1 FROM pt_phone4 WHERE id=1 AND expires>? AND device<>'')").bind(JSON.stringify(prev),slot,clock()).run()
 if(!saved.meta.changes)return 'superseded'
 const state=Object.fromEntries(Object.entries(a.health).map(([k,v])=>[k,v.state]))
 console.log('pt_poller',JSON.stringify({at:date(now),state}))
 return state
}
