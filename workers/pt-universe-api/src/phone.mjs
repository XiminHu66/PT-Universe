// Single-owner widget. Never call a quota collector on a cache miss.
import {verifyMonitorToken} from './monitor'
import {verifyResourceToken} from './resources'
import {hash,monitorTransport,readVpsSnapshot} from './knowledge'
import {sanitizeVpsSnapshot} from './vps'
const ORIGIN='https://ximinhu66.github.io'
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('')
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private,no-store','referrer-policy':'no-referrer'}})
const denied=()=>json({error:'请重新登录或配对'},401)
const limits={'cf-requests':100000,'cf-kv-read':100000,'cf-kv-write':1000,'cf-kv-list':1000,'cf-kv-delete':1000,'cf-d1-read':5000000,'cf-d1-write':100000,'cf-browser':10}
const day=n=>new Date(n).toISOString().slice(0,10)
async function cached(env,p,now){
 const gh=p.startsWith('github'),period=gh?(p==='github-billing'?day(now).slice(0,7):'inventory'):day(now)
 const token=gh?env.RESOURCE_GITHUB_TOKEN||'public':p==='browser'?'binding':[env.RESOURCE_CF_TOKEN,env.RESOURCE_CF_ACCOUNT_ID].join(':')
 const key='private/resources/'+(p==='github-billing'?'actions-usage-v4':'cache-v3')+'/'+p+'/'+period+'/'+(await hash(token)).slice(0,32)
 return JSON.parse(await env.PT_UNIVERSE_DATA.get(key)||'null')?.packet
}
export async function samplePhone(env,now){
 const values={},times={},usage={},lower=[]
 const add=(key,pct,at,partial=false)=>{
  const t=Date.parse(at)
  if(!Number.isFinite(pct)||pct<0||!Number.isFinite(t)||t>now+60000)return
  values[key]=Math.min(100,pct);times[key]=t;if(partial)lower.push(key)
 }
 const cf=await cached(env,'cloudflare',now).catch(()=>null)
 function ingest(packet){
  for(const q of packet?.quotas||[]){
   const max=limits[q.id]
   if(!Number.isFinite(max)||!Number.isFinite(q.used)||q.used<0||!Number.isFinite(Date.parse(q.observedAt))||day(Date.parse(q.observedAt))!==day(now))continue
   usage[q.id]={used:q.used,limit:max,at:q.observedAt}
   add(q.id,q.used*100/max,q.observedAt,q.lowerBound)
  }
 }
 ingest(cf)
 const hot=Object.entries(usage).some(([k,v])=>k.startsWith('cf-kv-')&&v.used>=.8*v.limit)
 if(hot)return {at:now,values,times,usage,lower,hot}
 const [browser,bill,storage,inventory,base,vps,watch]=await Promise.allSettled([
  ...['browser','github-billing','github-storage','github-inventory'].map(p=>cached(env,p,now)),
  env.PT_UNIVERSE_DATA.get('private/resources/inventory-v1').then(t=>JSON.parse(t||'null')),
  readVpsSnapshot(env).then(sanitizeVpsSnapshot),
  monitorTransport(env,'/state','GET',null).then(async r=>{
   if(!r.ok)throw Error('watch')
   const s=await r.json(),objects=s.objects.filter(o=>!o.paused),hotels=objects.filter(o=>o.type==='hotel')
   return {shopping:objects.filter(o=>o.type==='shopping').length,hotel:hotels.length,
    offers:s.events.filter(e=>!e.read&&e.kind==='hotel_opportunity'&&!['approved','rejected','expired'].includes(e.claimState)).length,
    due:hotels.filter(o=>{const t=Date.parse(o.config?.cancelBy);return t>now&&t<=now+86400000}).length,at:now}
  })
 ])
 ingest(browser.value)
 const u=bill.value?.actionUsage
 if(u?.observedAt?.slice(0,7)===day(now).slice(0,7))add('gh-compute-usage',u.computeUsedPercent,u.observedAt,u.coveragePartial)
 const repos=new Map()
 for(const list of [base.value?.repositories,inventory.value?.repositories,storage.value?.repositories]){
  for(const r of list||[])repos.set(r.name,{...repos.get(r.name),...r})
 }
 const all=[...repos.values()],priv=all.filter(r=>r.visibility==='private'&&(r.workflows?.length||r.artifacts))
 const art=priv.map(r=>r.artifacts).filter(a=>Number.isFinite(a?.bytes)&&Number.isFinite(Date.parse(a.observedAt)))
 const cap=base.value?.quotas?.find(q=>q.id==='gh-storage')?.limit
 if(art.length&&cap>0)add('gh-artifacts',art.reduce((n,a)=>n+a.bytes,0)/1e9/cap*100,art.map(a=>a.observedAt).sort()[0],art.length!==priv.length||art.some(a=>a.partial))
 const worst=all.map(r=>r.cache).filter(c=>Number.isFinite(c?.bytes)).sort((a,b)=>b.bytes-a.bytes)[0]
 if(worst)add('gh-cache',worst.bytes/1e8,worst.observedAt,all.some(r=>r.workflows?.length&&!r.cache))
 for(const k of ['cpu','memory','disk'])add('vps-'+k,vps.value?.[k]?.percent,vps.value?.sampleAt)
 return {at:now,values,times,usage,lower,hot,watch:watch.value}
}
function clean(v){
 const out={}
 for(const [k,re] of Object.entries({route:/^[A-Z]{3}-[A-Z]{3}$/,price:/^\d{1,5}(\.\d{1,2})?$/,month:/^20\d\d-(0[1-9]|1[012])$/,date:/^(20\d\d-\d\d-\d\d|C|U)$/})){
  if(typeof v?.[k]!=='string'||(v[k]&&!re.test(v[k])))return null
  out[k]=v[k]
 }
 if(!!out.route!==!!out.price||!!out.month!==!!out.date)return null
 if(out.date.length>1&&(!Number.isFinite(Date.parse(out.date))||new Date(out.date).toISOString().slice(0,10)!==out.date))return null
 return out
}
// Keep the latest valid measurement per counter. A snapshot time is not a sample time.
function retainCounters(previous,next){
 const lower=new Set(next.lower||[])
 for(const id of ['gh-compute-usage','gh-artifacts','gh-cache','cf-requests','cf-kv-write','cf-d1-read','cf-browser']){
  const valid=r=>Number.isFinite(r?.values?.[id])&&r.values[id]>=0&&r.values[id]<=100&&Number.isSafeInteger(r.times?.[id])&&r.times[id]>0&&r.times[id]<=Date.now()+60000
  if(!valid(previous)||(valid(next)&&next.times[id]>=previous.times[id]))continue
  next.values[id]=previous.values[id]
  next.times[id]=previous.times[id]
  if(previous.lower?.includes(id))lower.add(id);else lower.delete(id)
 }
 next.lower=[...lower]
 return next
}
// Only the existing paired-device snapshot returns the Personal Watch selection.
function visiblePersonal(raw){
 const visa=raw?.visaBulletin
 if(!raw?.traffic&&!visa)return null
 return {
  traffic:raw.traffic||null,
  visaBulletin:visa?{status:visa.status,month:visa.month,finalAction:visa.finalAction,datesForFiling:visa.datesForFiling,url:visa.url,observedAt:visa.observedAt,checkedAt:visa.checkedAt}:null
 }
}
export async function phoneRoute(req,env,url,recover){
 const op=url.pathname.slice('/api/phone/'.length),t=Date.now(),auth=req.headers.get('authorization')||''
 if(url.search||(req.headers.has('origin')&&req.headers.get('origin')!==ORIGIN))return denied()
 const token=auth.replace(/^Bearer /,''),q=sql=>env.DB.prepare(sql)
 if(op==='version'&&req.method==='GET')return json({version:4,customExpiry:true,retainCounters:true,pollMinutes:15,manualSync:452})
 if(op==='status'&&req.method==='GET'){
  if(!await verifyResourceToken(token))return denied()
  try{
   const owner=await q('SELECT expires,(SELECT snapshot FROM pt_phone4 WHERE id=2) AS live,(SELECT due FROM pt_phone4 WHERE id=2) AS slot FROM pt_phone4 WHERE id=1').first()
   // The lease is written before upstream work; an uncompleted slot is visible even without counters.
   const attemptAt=Number.isSafeInteger(owner?.slot)&&owner.slot>0?owner.slot*900000+420000:0
   return json({expires:owner?.expires||0,attemptAt,live:JSON.parse(owner?.live||'null')?.public||null})
  }catch(e){if(String(e).includes('no such table: pt_phone4'))return json({expires:0,attemptAt:0,live:null});throw e}
 }
 if(op==='snapshot'&&req.method==='GET'){
  if(!/^[a-f0-9]{64}$/.test(token))return denied()
  const h=await hash(token)
  const row=await q('SELECT snapshot,manual,due,expires,(SELECT snapshot FROM pt_phone4 WHERE id=2) AS live FROM pt_phone4 WHERE id=1 AND device=? AND expires>?').bind(h,t).first()
  if(!row)return denied()
  let data=JSON.parse(row.snapshot)
  let combined=JSON.parse(row.live||'null'),live=combined?.public
  let pending
  if(recover&&req.headers.get('X-PT-Refresh')==='manual'){
   let timer
   pending=Promise.race([
    Promise.resolve().then(()=>recover(h,!live?.at||t-live.at>1200000)).catch(()=>null),
    new Promise(resolve=>{timer=setTimeout(resolve,10500)})
   ]).finally(()=>clearTimeout(timer))
  }
  const pressure=Object.entries(live?.usage||{}).some(([k,v])=>k.startsWith('cf-kv-')&&v.at.slice(0,10)===day(t)&&v.used>=.8*v.limit)
  if(row.due<=t&&!pressure){
   const lock=await q('UPDATE pt_phone4 SET due=? WHERE id=1 AND device=? AND due<=?').bind(t+1800000,h,t).run()
   if(lock.meta.changes){
    const fresh=retainCounters(data,await samplePhone(env,t))
    if(!fresh.watch&&data?.watch)fresh.watch=data.watch
    await q('UPDATE pt_phone4 SET snapshot=? WHERE id=1 AND due=?').bind(JSON.stringify(fresh),t+1800000).run()
    data=fresh
   }
  }
  if(pending){
   await pending
   const latest=await q('SELECT (SELECT snapshot FROM pt_phone4 WHERE id=2) AS live FROM pt_phone4 WHERE id=1 AND device=? AND expires>?').bind(h,Date.now()).first()
   if(!latest)return denied()
   combined=JSON.parse(latest.live||'null');live=combined?.public
  }
  if(live){
   data=retainCounters(live,data||{values:{},times:{},lower:[],at:live.at})
   const usage={}
   for(const src of [data.usage,live.usage])for(const [id,v] of Object.entries(src||{})){
    if(v.at.slice(0,10)===day(t)&&(!usage[id]||v.at>=usage[id].at))usage[id]=v
   }
   data.usage=usage
   data.hot=Object.entries(usage).some(([k,v])=>k.startsWith('cf-kv-')&&v.used>=.8*v.limit)
   data.pollAt=live.at;data.health=live.health
  }
  const personal=visiblePersonal(combined?.personal)
  if(personal&&data)data={...data,personal}
  return json({data,manual:JSON.parse(row.manual),expires:row.expires})
 }
 if(req.method!=='POST'||!['pair','claim','save','revoke','settings'].includes(op))return json({error:'unknown'},404)
 if(op==='claim'){
  if(!/^[a-f0-9]{64}$/.test(token))return denied()
  const digest=await hash(token)
  // Legacy pending codes have no duration suffix. Compare the entire value on redemption.
  const pending=await q('SELECT code FROM pt_phone4 WHERE id=1 AND deadline>?').bind(t).first()
  const [expected,duration='90']=String(pending?.code||'').split(':')
  const days=Number(duration)
  if(expected!==digest||!Number.isInteger(days)||days<1||days>365)return denied()
  const key=random()
  const r=await q("UPDATE pt_phone4 SET device=?,expires=?,code='',deadline=0 WHERE id=1 AND code=? AND deadline>?").bind(await hash(key),t+days*86400000,pending.code,t).run()
  return r.meta.changes?json({key,expires:t+days*86400000}):denied()
 }
 if(!await verifyMonitorToken(token))return denied()
 if(Number(req.headers.get('content-length'))>5200)return json({error:'size'},413)
 const raw=await req.text();if(raw.length>5200)return json({error:'size'},413)
 let body
 try{body=JSON.parse(raw||'{}')}catch{return json({error:'无效请求'},400)}
 if(!body||typeof body!=='object')return json({error:'无效请求'},400)
 if(op==='settings'||op==='pair'){
  await q("CREATE TABLE IF NOT EXISTS pt_phone4(id INTEGER PRIMARY KEY,code TEXT DEFAULT '',deadline INTEGER DEFAULT 0,device TEXT DEFAULT '',expires INTEGER DEFAULT 0,due INTEGER DEFAULT 0,snapshot TEXT DEFAULT 'null',manual TEXT DEFAULT 'null')").run()
  await q('INSERT OR IGNORE INTO pt_phone4(id) VALUES(1)').run()
 }
 if(op==='settings'){
  const row=await q('SELECT manual,expires,snapshot FROM pt_phone4 WHERE id=1').first()
  const snapshot=JSON.parse(row.snapshot)
  return json({manual:JSON.parse(row.manual),expires:row.expires,watch:snapshot?.watch||null})
 }
 if(op==='pair'){
  if(typeof body.resource!=='string'||!await verifyResourceToken(body.resource))return json({error:'请在同一标签页连接资源后台后返回'},403)
  const {days=90,minutes=5}=body
  if(!Number.isInteger(days)||days<1||days>365||!Number.isInteger(minutes)||minutes<1||minutes>30)return json({error:'授权限 1–365 天，配对码限 1–30 分钟'},400)
  const code=random(),deadline=t+minutes*60000
  await q('UPDATE pt_phone4 SET code=?,deadline=? WHERE id=1').bind((await hash(code))+":"+days,deadline).run()
  return json({code,days,minutes,deadline})
 }
 if(op==='revoke'){
  await q("UPDATE pt_phone4 SET code='',device='',deadline=0,expires=0 WHERE id=1").run()
  return json({ok:true})
 }
 const manual=clean(body)
 if(!manual)return json({error:'检查航线、金额、月份和日期'},400)
 await q('UPDATE pt_phone4 SET manual=? WHERE id=1').bind(JSON.stringify({...manual,at:t})).run()
 return json({ok:true})
}
