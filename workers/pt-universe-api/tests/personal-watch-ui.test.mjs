import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
test('Scriptable widget draws all modes with automatic cached NOAA and bounded fallback for missing bulletins',async ()=>{
 const code=fs.readFileSync(new URL('../../../apps/monitor-center/PT-Monitor-4.txt',import.meta.url),'utf8')
 const now=Date.parse("2026-12-18T22:32:15Z"),drawn=[],requests=[],save=[],shown=[],safari=[]
 const season=new Date(now+6*3600000).toISOString().slice(0,16).replace('T',' ')
 const later=new Date(now+8*3600000).toISOString().slice(0,16).replace('T',' ')
 const cfg={run:true,menu:-1,get mode(){return this.run?'watch-live':'resource'}}
 const q={}
 const p={
  traffic:{status:'ok',total:32,observedAt:now-50000,windowEnd:now+86400000,events:[{kind:'closure',title:'Fixture road'}],glance:{routes:[{road:'I-405',kind:'ramp',direction:'SB',segment:'NE 160th',timingLabel:'周五 21:00'},{road:'I-90',kind:'ramp',direction:'EB',segment:'Factoria Blvd',timingLabel:'周五 21:00'},{road:'I-5',kind:'lane',direction:'NB',segment:'NE 130th–145th',timingLabel:'周六 22:00'}]}},
  visaBulletin:{status:'ok',month:'2026-12',observedAt:now-50000,finalAction:'2023-08-01'}
 }
 class FauxDraw {
  addPath(){} fillPath(){} setStrokeColor(){} setLineWidth(){} strokePath(){}
  setFillColor(){} fillRect(){} fillEllipse(){} setTextColor(){} setFont(){} setTextAlignedRight(){} setTextAlignedLeft(){} setTextAlignedCenter(){}
  drawTextInRect(s){drawn.push(s)} drawImageInRect(){} getImage(){return {}}
 }
 class FauxAlert {
  addAction(){} addCancelAction(){} async presentSheet(){return cfg.menu}
  async presentAlert(){shown.push(this.message);return -1}
 }
 class FauxRequest {
  constructor(url){this.url=url;requests.push(url);this.response={statusCode:200}}
  async loadString(){
   if(this.url.endsWith('/phone/snapshot'))assert.equal(this.headers['X-PT-Refresh'],cfg.menu===2?'manual':undefined)
   if(this.url.endsWith('/phone/snapshot'))return JSON.stringify({data:{at:now,personal:p,values:{},times:{}},expires:now+86400000})
   if(this.url.includes('noaa.gov'))return JSON.stringify({predictions:[{t:season,v:'10.78',type:'H'},{t:later,v:'0.75',type:'L'}]})
   if(this.url.startsWith('https://raw.githubusercontent.com/')){
    assert.equal(this.headers,undefined)
    if(cfg.offline)throw Error('offline')
    const month=cfg.month||'2026-12'
    if(this.url.includes('xjokerabab'))return JSON.stringify({month,rows:[{category:'EB-1',chargeability:'CHN',chart:'A',cutoff_date:cfg.second}]})
    return JSON.stringify({bulletin:month,rows:[
     {bulletin:month,kind:'employment',country:'CN',category:'EB1',chart:'dates_for_filing',status:'date',date:'2024-07-01'},
     {bulletin:month,kind:'employment',country:'CN',category:'EB1',chart:'final_action',status:'date',date:cfg.first||'2023-08-01'}
    ]})
   }
   if(this.url.startsWith('https://travel.state.gov/')){
    assert.equal(this.headers,undefined)
    if(cfg.offline||cfg.officialDown)throw Error('offline')
    if(this.url.endsWith('visa-bulletin.html'))return '<a href="/content/travel/en/legal/visa-law0/visa-bulletin/2027/visa-bulletin-for-january-2027.html">July</a>'
    const table=d=>'<table><tr><th>Employment-Based</th><th>China-mainland born</th></tr><tr><td>1st</td><td>'+d+'</td></tr></table>'
    return '<h1>Visa Bulletin for January 2027</h1><p>A. Final Action Dates for Employment Based Preference Cases</p>'+table('05MAY23')
   }
   assert.fail('unexpected '+this.url)
  }
 }
 const mocks={
  Timer:{schedule:(t,repeats,fn)=>setTimeout(fn,1)},Intl, Date:class extends Date{static now(){return now}}, console,
  args:{get widgetParameter(){return cfg.mode}},
  config:{get runsInWidget(){return cfg.run}},
  FileManager:{local:()=>({documentsDirectory:()=>'',joinPath:(_,s)=>s,fileExists:s=>!!q[s],readString:s=>q[s],copy:(a,b)=>{if(q[b])throw Error('exists');q[b]=q[a]},remove:k=>delete q[k],writeString:(k,s)=>{q[k]=s;save.push(s)}})},
  Keychain:{contains:k=>k==='pt.monitor.v4.device',get:()=>'synthetic'},
  Script:{setWidget(){},complete(){}}, URLScheme:{forRunningScript:()=>''}, ListWidget:class{setPadding(){} addImage(){return {applyFittingContentMode(){},centerAlignImage(){}}}},
  Point:class{},Path:class{move(){}addLine(){}addRoundedRect(){}},Color:class{},Rect:class{},Size:class{},DrawContext:FauxDraw, Font:{boldSystemFont(){},systemFont(){}}, Image:{fromData(){}},Data:{fromBase64String(){}}, Alert:FauxAlert, Request:FauxRequest,Safari:{open:u=>safari.push(u)}
 }
 const run=()=>vm.runInNewContext('(async()=>{'+code+'})()',mocks)
 await run()
 assert.equal(requests.length,2)
 assert.equal(requests[0].endsWith('/phone/snapshot'),true)
 assert(drawn.some(t=>t.includes('32 条相关公告')))
 for(const wanted of ['I-405 南向','I-90 东向','I-5 北向','NE 160th','Factoria Blvd','NE 130th–145th','周六 22:00'])assert(drawn.includes(wanted),wanted)
 assert(drawn.some(t=>t.includes('2023-08-01')))
 assert(drawn.some(t=>t.startsWith('高 ')&&t.includes('低 ')))
 cfg.run=false;cfg.menu=10
 await run();await run()
 assert.equal(requests.filter(r=>r.includes('noaa.gov')).length,1)
 assert.equal(shown.length,2)
 assert(shown[0].includes('10.78 ft'))
 cfg.menu=11
 await run()
 assert(shown.at(-1).includes('NE 160th')&&shown.at(-1).includes('2023-08-01'))
 assert.equal(requests.length,2)
 cfg.run=true
 await run()
 assert.equal(requests.filter(r=>r.includes('noaa.gov')).length,1)
 assert(drawn.some(t=>t.startsWith('高 ')&&t.includes('低 ')))
 // Return to the resource widget, reusing the same app data and unrelated Codex path.
 Object.defineProperty(mocks.args,'widgetParameter',{value:'resource'})
 await run()
 assert(drawn.includes('Resource Monitor')&&drawn.includes('Codex 剩余'))
 assert.equal(requests.length,2)
 assert.equal(safari.length,0)
 assert(save.length>=2)
 cfg.run=false;cfg.menu=2
 await run()
 assert.equal(requests.length,3)
 assert(shown.at(-1).includes('I-405')&&shown.at(-1).includes('32 条相关公告')&&shown.at(-1).includes('2023-08-01'),shown.at(-1))
 assert(shown.at(-1).includes('Cloudflare 暂无当日用量'))

 p.visaBulletin={status:'unavailable'}
 delete q['pt-watch-public.json'];delete q['pt-phone-v4.json']
 await run()
 const result=()=>shown.at(-1)
 assert(result().includes('EB-1 中国 · 表 A 2023-08-01'),result())
 assert(!result().includes('2024-07-01'))
 assert.equal(requests.filter(r=>r.includes('raw.githubusercontent.com')).length,1)
 await run()
 assert.equal(requests.filter(r=>r.includes('raw.githubusercontent.com')).length,1)
 const expire=()=>{const cache=JSON.parse(q['pt-watch-public.json']);cache.aAttempt=now-7*3600000;q['pt-watch-public.json']=JSON.stringify(cache)}
 cfg.month='2027-01';cfg.first=cfg.second='2023-09-01'
 expire();await run()
 assert(result().includes('2023-09-01 · 2027-01'),result())
 assert.equal(requests.filter(r=>r.includes('travel.state.gov')).length,0)
 // An older feed cannot replace a newer month, even when its cutoff looks later.
 cfg.month='2026-12';cfg.first='2024-12-01';cfg.officialDown=true
 expire();await run();await run()
 assert(result().includes('2023-09-01 · 2027-01 · 缓存'),result())
 assert.equal(requests.filter(r=>r.includes('travel.state.gov')).length,1)
 cfg.officialDown=false;cfg.month='2027-01';cfg.first='2023-10-01';cfg.second='2023-11-01'
 delete q['pt-watch-public.json']
 await run()
 assert(result().includes('2023-05-05 · 2027-01'),result())
 assert.equal(requests.filter(r=>r.includes('travel.state.gov')).length,3)
 cfg.offline=true
 delete q['pt-watch-public.json']
 await run()
 assert(result().includes('2023-08-01 · 2026-12 · 缓存'),result())
 assert(!drawn.some(x=>x.includes('表 B')))
 cfg.offline=false;cfg.run=true;cfg.menu=-1
 const runMode=(family,param)=>vm.runInNewContext('(async()=>{'+code+'})()',{...mocks,config:{runsInWidget:true,widgetFamily:family},args:{widgetParameter:param}})
 for(const largeFirst of [false,true]){
  for(const k of Object.keys(q))delete q[k]
  requests.length=0;drawn.length=0
  p.visaBulletin={status:'ok',month:'2026-12',observedAt:now,finalAction:'2023-08-01'}
  q['pt-monitor-snapshot.lock']=(now-90000)+'-abandoned'
  const modes=[['medium','resource'],['medium','watch-live'],['large','']]
  if(largeFirst)modes.reverse()
  await Promise.all(modes.map(args=>runMode(...args)))
  assert.equal(requests.filter(r=>r.endsWith('/phone/snapshot')).length,1)
  assert.equal(requests.filter(r=>r.includes('noaa.gov')).length,1)
  assert.equal(requests.length,2)
  assert.equal(drawn.filter(t=>t==='Resource Monitor').length,2)
  assert.equal(drawn.filter(t=>t==='Personal Watch').length,2)
  assert.equal(drawn.filter(t=>t==='2023-08-01').length,2)
  assert.deepEqual(Object.keys(q).sort(),['pt-phone-v4.json','pt-watch-public.json'])
  await runMode('large','');assert.equal(requests.length,2)
 }
})
