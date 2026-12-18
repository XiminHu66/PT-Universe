import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import {trafficDisplay,roadGlance,visaDate,sourceURL,VisaSite,WSDOTSite,tideEndpoint,decodeTides,nextTides} from '../../../apps/monitor-center/personal-view.mjs'

test('WSDOT unavailable/expired/partial are distinct from empty results',()=>{
 const now=Date.parse('2026-12-19T21:30Z')
 const one={status:'ok',windowEnd:now+12*3600000,total:27,partial:true,observedAt:now-180000,events:[{title:'Ended',endAt:now-1},{title:'Official alert without structured date',endAt:null}]}
 assert.equal(trafficDisplay(one,now).state,'ok')
 assert.equal(trafficDisplay(one,now).total,27)
 assert.equal(trafficDisplay(one,now).partial,true)
 assert.deepEqual(trafficDisplay(one,now).events.map(x=>x.title),['Official alert without structured date'])
 assert.deepEqual(trafficDisplay(one,one.windowEnd).events,[])
 assert.equal(trafficDisplay(one,one.windowEnd).state,'expired')
 assert.equal(trafficDisplay({status:'unavailable'},now).state,'unavailable')
 assert.equal(trafficDisplay({status:'stale',windowEnd:now+1,events:[{title:'last sighting'}]},now).state,'stale')
})
test('three-road glance shows exact known direction and timing, never no-traffic or ended active status',()=>{
 const now=Date.parse('2026-12-19T21:30Z')
 const glance={routes:[
  {road:'I-405',kind:'ramp',direction:'SB',segment:'NE 160th',timingLabel:'周六 22:00',endAt:now+10000},
  {road:'I-90',kind:'none',direction:null,segment:null,count:0},
  {road:'I-5',kind:'lane',direction:'NB',segment:'NE 130th–145th',timingLabel:'周五 23:00',endAt:now-100}
 ],other:{road:'SR-520',kind:'construction',direction:'WB',timingLabel:'周五 23:00',endAt:now-100}}
 const good=roadGlance({state:'ok',glance},now)
 assert.equal(good.rows[0].label,'匝道封闭')
 assert.equal(good.rows[0].direction,'南向')
 assert.equal(good.rows[0].time,'周六 22:00')
 assert.equal(good.rows[1].label,'未见公告')
 assert.equal(good.rows[1].tone,'muted')
 assert.equal(good.rows[2].label,'已到原结束时刻')
 assert.equal(good.rows[2].time,'待更新')
 assert.equal(good.other,null)
 assert.equal(roadGlance({state:'ok',partial:true,glance},now).rows[1].label,'覆盖不完整')
 assert.equal(roadGlance({state:'stale',glance},now).rows[0].label,'旧 · 匝道封闭')
 assert(roadGlance({state:'ok'},now).rows.every(x=>x.label==='待更新'))
 assert(roadGlance({state:'expired',glance},now).rows.every(x=>x.label==='待下个周末'))
})
test('uses exact authoritative link hosts and canonical date placeholders',()=>{
 assert.equal(sourceURL('javascript:alert(1)',VisaSite),VisaSite)
 assert.equal(sourceURL('https://travel.state.gov.evil.test/',VisaSite),VisaSite)
 assert.equal(sourceURL('https://user@travel.state.gov/',VisaSite),VisaSite)
 assert.equal(sourceURL('https://travel.state.gov/content/example.html',VisaSite),'https://travel.state.gov/content/example.html')
 assert.equal(sourceURL('https://www.wsdot.wa.gov/Travel',WSDOTSite),'https://www.wsdot.wa.gov/Travel')
 assert.equal(visaDate('C'),'无截止日（C）')
 assert.equal(visaDate('U'),'不可用（U）')
 assert.equal(visaDate('2023-06-01'),'2023-06-01')
})
test('NOAA parser preserves signed heights, converts UTC unambiguously and expires client cache',()=>{
 const now=Date.parse('2026-12-19T20:00Z')
 const q=new URL(tideEndpoint(now))
 assert.equal(q.hostname,'api.tidesandcurrents.noaa.gov')
 assert.equal(q.searchParams.get('time_zone'),'gmt')
 assert.equal(q.searchParams.get('station'),'9447427')
 assert.equal(q.searchParams.get('interval'),'hilo')
 assert.throws(()=>decodeTides({error:{message:'no station'}},now))
 const v=decodeTides({predictions:[{t:'2026-12-20 01:15',v:'10.75',type:'H'},{t:'2026-12-20 07:30',v:'-0.52',type:'L'}]},now)
 assert.equal(v.rows[1].height,-0.52)
 assert.equal(v.rows[0].at,Date.parse('2026-12-20T01:15Z'))
 assert.equal(nextTides(v,now+1).length,2)
 assert.equal(nextTides(v,now+43200000).length,0)
})
test('Scriptable widget draws all modes with no automatic NOAA or additional quota queries',async ()=>{
 const code=fs.readFileSync(new URL('../../../apps/monitor-center/PT-Monitor-4.txt',import.meta.url),'utf8')
 const now=Date.now(),drawn=[],requests=[],save=[],shown=[],safari=[]
 const season=new Date(now+6*3600000).toISOString().slice(0,16).replace('T',' ')
 const later=new Date(now+8*3600000).toISOString().slice(0,16).replace('T',' ')
 const cfg={run:true,menu:-1,get mode(){return this.run?'watch-live':'resource'}}
 const q={}
 const p={
  traffic:{status:'ok',total:32,observedAt:now-50000,windowEnd:now+86400000,events:[{kind:'closure',title:'Fixture road'}],glance:{routes:[{road:'I-405',kind:'ramp',direction:'SB',segment:'NE 160th',timingLabel:'周五 21:00'},{road:'I-90',kind:'ramp',direction:'EB',segment:'Factoria Blvd',timingLabel:'周五 21:00'},{road:'I-5',kind:'lane',direction:'NB',segment:'NE 130th–145th',timingLabel:'周六 22:00'}]}},
  visaBulletin:{status:'ok',month:'2027-01',observedAt:now-50000,finalAction:'2023-01-01',datesForFiling:'2023-06-01'}
 }
 class FauxDraw {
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
   if(this.url.endsWith('/phone/snapshot'))return JSON.stringify({data:{at:now,personal:p,values:{},times:{}},expires:now+86400000})
   if(this.url.includes('noaa.gov'))return JSON.stringify({predictions:[{t:season,v:'10.78',type:'H'},{t:later,v:'0.75',type:'L'}]})
   assert.fail('unexpected '+this.url)
  }
 }
 const mocks={
  Intl, Date, console,
  args:{get widgetParameter(){return cfg.mode}},
  config:{get runsInWidget(){return cfg.run}},
  FileManager:{local:()=>({documentsDirectory:()=>'',joinPath:(_,s)=>s,fileExists:s=>s==='pt-phone-v4.json'&&!!q.db,readString:()=>q.db,writeString:(_,s)=>{q.db=s;save.push(s)}})},
  Keychain:{contains:k=>k==='pt.monitor.v4.device',get:()=>'synthetic'},
  Script:{setWidget(){},complete(){}}, URLScheme:{forRunningScript:()=>''}, ListWidget:class{setPadding(){} addImage(){return {applyFittingContentMode(){},centerAlignImage(){}}}},
  Color:class{},Rect:class{},Size:class{},DrawContext:FauxDraw, Font:{boldSystemFont(){},systemFont(){}}, Image:{fromData(){}},Data:{fromBase64String(){}}, Alert:FauxAlert, Request:FauxRequest,Safari:{open:u=>safari.push(u)}
 }
 const run=()=>vm.runInNewContext('(async()=>{'+code+'})()',mocks)
 await run()
 assert.equal(requests.length,1)
 assert.equal(requests[0].endsWith('/phone/snapshot'),true)
 assert(drawn.some(t=>t.includes('32 条相关公告')))
 for(const wanted of ['I-405 南向','I-90 东向','I-5 北向','NE 160th','Factoria Blvd','NE 130th–145th','周六 22:00'])assert(drawn.includes(wanted),wanted)
 assert(drawn.some(t=>t.includes('A 2023-01-01    B 2023-06-01')))
 assert(drawn.some(t=>t.includes('在 Scriptable 菜单查潮位')))
 cfg.run=false;cfg.menu=10
 await run();await run()
 assert.equal(requests.filter(r=>r.includes('noaa.gov')).length,1)
 assert.equal(shown.length,2)
 assert(shown[0].includes('10.78 ft'))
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
})
