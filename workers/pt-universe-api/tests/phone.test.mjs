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
 const r=await phoneRoute(new Request(url,{method:op==='snapshot'?'GET':'POST',headers:{authorization:'Bearer '+token},body:op==='snapshot'?undefined:JSON.stringify(body)}),env,url)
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
