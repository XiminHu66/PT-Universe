import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {parseHTML} from 'linkedom';
import {PUBLISHED_WINDOW,parsePublishedStatus,mergePublishedQuotas,mergePublishedHealth} from '../../../apps/resource-center/published-snapshot.mjs';
const html=readFileSync('../../apps/daily-nexus/index.html','utf8'),source=readFileSync('../../apps/daily-nexus/monitor-tab.js','utf8');
const {document}=parseHTML(html),events=new Map(),messages=[],childEvents=[],timers=new Map();let clock=Date.now(),timerId=0;
class Clock extends Date{static now(){return clock}}
const panel=document.querySelector('#view-monitor'),frame=document.querySelector('#monitorFrame');
const child={postMessage:(message,origin)=>messages.push({message,origin}),dispatchEvent:e=>childEvents.push(e.type)};
Object.defineProperty(frame,'contentWindow',{value:child});Object.defineProperty(document,'hidden',{value:false,writable:true});
let load;frame.addEventListener=(name,fn)=>{if(name==='load')load=fn;};
const location={href:'https://ximinhu66.github.io/PT-Universe/apps/daily-nexus/?view=home',origin:'https://ximinhu66.github.io'};
const window={addEventListener:(name,fn)=>events.set(name,fn)};
vm.runInNewContext(source,{document,window,location,history:{state:null,replaceState:(_,__,url)=>{location.href=String(url);}},URL,Event,Date:Clock,setTimeout:(fn,ms)=>{timers.set(++timerId,{fn,ms});return timerId},clearTimeout:id=>timers.delete(id),MutationObserver:class{observe(){}}});
assert.equal(frame.getAttribute('src'),null);assert.equal(timers.size,0);assert.equal(document.querySelector('#monitorStandalone'),null);
panel.classList.add('active');events.get('nexus-view-change')();const monitorURL=new URL(frame.src);assert.equal(monitorURL.pathname,'/PT-Universe/apps/resource-center/');assert.equal(monitorURL.searchParams.get('embedded'),'nexus');assert.equal(monitorURL.searchParams.get('view'),'overview');load();
assert.equal(messages.at(-1).message.active,true);assert.equal(messages.at(-1).message.view,'overview');assert.equal(timers.size,1);assert.equal([...timers.values()][0].ms,PUBLISHED_WINDOW);
document.querySelector('[data-monitor-view=projects]').click();assert.equal(messages.at(-1).message.view,'projects');assert.equal(new URL(location.href).searchParams.get('monitor'),'projects');
const emit=(origin,source,data)=>events.get('message')({origin,source,data});
emit('https://evil.example',child,{type:'pt-resource-view',view:'settings'});emit(location.origin,{}, {type:'pt-resource-view',view:'settings'});assert.equal(document.querySelector('[data-monitor-view=projects]').getAttribute('aria-current'),'page');
emit(location.origin,child,{type:'pt-resource-view',view:'settings'});assert.equal(document.querySelector('[data-monitor-view=settings]').getAttribute('aria-current'),'page');
assert.equal(timers.size,0,'other subtabs never poll for snapshots');
document.querySelector('[data-monitor-view=overview]').click();
emit(location.origin,child,{type:'pt-resource-status',connected:true,busy:false,message:'fixture updated'});
assert.equal(document.querySelector('#monitorStatus').textContent,'已连接 · 快照自动更新');
document.querySelector('#monitorRefresh').click();
assert.equal(messages.at(-1).message.action,'refresh');assert.equal(messages.at(-1).message.force,true);
const [id,tick]=[...timers.entries()][0];timers.delete(id);clock+=PUBLISHED_WINDOW;tick.fn();
assert.equal(messages.at(-1).message.action,'snapshot');assert.equal(messages.at(-1).message.force,false);assert.equal(timers.size,1);
const retained=frame.src;panel.classList.remove('active');events.get('nexus-view-change')();assert.equal(child.ptNexusActive,false);assert.equal(timers.size,0);assert.equal(frame.src,retained);
clock+=PUBLISHED_WINDOW;panel.classList.add('active');events.get('nexus-view-change')();assert.equal(messages.at(-1).message.action,'snapshot');assert.equal(timers.size,1);
document.querySelector('[data-monitor-view=releases]').click();assert.equal(messages.at(-1).message.view,'releases');assert.equal(timers.size,0,'release view has no polling');
document.querySelector('#monitorRefresh').click();assert.equal(messages.at(-1).message.action,'refresh');assert.equal(timers.size,0);
document.querySelector('[data-monitor-view=overview]').click();assert.equal(timers.size,1,'overview resumes its own cadence');
document.hidden=true;events.get('nexus-view-change')();assert.equal(timers.size,0);assert.equal(messages.at(-1).message.active,false);
console.log('PASS: one lazy iframe, compact unified controls, no standalone link, sender validation, fifteen-minute published snapshot reads, manual force refresh, pause and resume.');
const resourceHTML=readFileSync('../../apps/resource-center/index.html','utf8'),resourceSource=readFileSync('../../apps/resource-center/app.mjs','utf8').replace(/^import .*;\n/gm,'');
const releaseSource=readFileSync('../../apps/resource-center/releases.mjs','utf8').replace(/^import .*;\n/gm,'').replace('export function','function');
const activitySource=readFileSync('../../apps/resource-center/activity.mjs','utf8').replace(/^import .*;\n/gm,'').replaceAll('export function','function');
const usageSource=readFileSync('../../apps/resource-center/usage-view.mjs','utf8').replace(/^import .*;\n/gm,'').replaceAll('export function','function');
async function run({authenticated=true,unauthorized=false,deferVps=false,vpsFailures=0,cacheAge=null,deferredAuth=false,view='overview'}={}){
 const sourceCommit='a'.repeat(40);
 const page=parseHTML(resourceHTML).document,resourceEvents=new Map(),reads=[],connections=[],statuses=[],store=new Map();let token=authenticated?'fixture-read-grant':'',lastData=null,displayed=[],vpsAttempts=0,finishAuth=null;
 const metrics={sampleAt:new Date(clock).toISOString(),memory:{usedBytes:1e9,totalBytes:12e9},disk:{usedBytes:20e9,totalBytes:40e9},cpu:{percent:10},services:[]};
 if(cacheAge!==null)store.set('pt.resources.v4',JSON.stringify({vps:{fetchedAt:clock-cacheAge,metrics:{...metrics,sampleAt:new Date(clock-cacheAge).toISOString()},status:{items:[]}}}));
 Object.defineProperty(page,'hidden',{value:false,writable:true});
 const parent={document:{body:{dataset:{nexusView:'monitor'}},hidden:false},postMessage:m=>statuses.push(m)};
 const resourceWindow={parent,addEventListener:(name,fn)=>resourceEvents.set(name,fn)};
 const sandbox={PUBLISHED_WINDOW,parsePublishedStatus,mergePublishedQuotas,mergePublishedHealth,document:page,window:resourceWindow,location:{href:'https://ximinhu66.github.io/PT-Universe/apps/resource-center/?embedded=nexus&view='+view,origin:location.origin},URL,URLSearchParams,Date:Clock,Map,Set,JSON,Number,String,Math,AbortSignal,AbortController,DOMException,queueMicrotask,MutationObserver:class{observe(){}},
 localStorage:{getItem:key=>store.get(key)||null,setItem:(key,value)=>store.set(key,value)},
 RESOURCE_API:'https://api.example/resources',returningToNexus:false,resourceSession:()=>token,connectResources:(manual,view)=>{connections.push({manual,view});if(deferredAuth)return new Promise(resolve=>{finishAuth=()=>{token='fixture-read-grant';resolve();}});},clearResourceSession:()=>{token=''},
 actionsQuotas:()=>[],overviewHTML:(d,qs)=>{lastData=d;displayed=qs;return '<p>overview fixture</p>'},automaticHTML:()=>'',coverageHTML:()=>'',fmt:String,date:String,esc:String,finite:Number.isFinite,
 fetch:async(url,init)=>{reads.push({url,signal:init.signal,method:init.method,body:init.body,headers:init.headers});if(url.endsWith('/deployment.json'))return Response.json({sourceCommit});if(url.endsWith('/releases'))return Response.json({status:{state:'ok'},items:[]});if(url.endsWith('/vps')){vpsAttempts++;if(deferVps&&vpsAttempts===1)await new Promise((resolve,reject)=>{init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});});if(vpsAttempts<=vpsFailures)return Response.json({error:'temporary'},{status:503});}if(unauthorized)return Response.json({error:'expired'},{status:401});
  if(url.endsWith('/phone/status'))return Response.json({expires:clock+86400000,live:{at:clock-500,usage:{'cf-requests':{used:321,at:new Date(clock-5000).toISOString()}},health:{cloudflare:{at:clock-5000,state:'ok'}}}});
  if(url.endsWith('/activity'))return Response.json({views:{day:'2026-11-25',ownedBrowsers:1,tools:[{id:'deal-radar',first:'2026-10-01',weeksDays:0,monthDays:1,lastVisit:clock}]},dealRadar:{since:clock-31*86400000,observedAt:clock,week:{manual:null,schedule:{executions:5}},month:{manual:null,schedule:{executions:10}},recent:[]},dealRadarState:'connected'});
  if(url.endsWith('/usage'))return Response.json({day:'2026-11-16',since:'2026-11-15',today:{browsers:3,sharedAiAccounts:2,ownSharedAiAccounts:1},week:{browsers:7}});
  return Response.json(url.endsWith('/data')?{repositories:[],quotas:[{id:'cf-requests',used:null,limit:100000,provider:'Cloudflare'}],projects:[],connections:[]}:url.endsWith('/vps')?{sampleAt:new Date(clock).toISOString(),memory:{usedBytes:1e9,totalBytes:12e9},disk:{usedBytes:20e9,totalBytes:40e9},cpu:{percent:10},services:[]}:{status:{provider:new URL(url).searchParams.get('provider')||'browser',state:'ok'}});}
 };
 sandbox.createReleaseView=vm.runInNewContext('(()=>{'+releaseSource+'\nreturn createReleaseView})()',sandbox);
 sandbox.createActivityView=vm.runInNewContext('(()=>{'+activitySource+'\nreturn createActivityView})()',sandbox);
 sandbox.ownUsageIdentities=async()=>({browser:'a'.repeat(64),accounts:[]});
 sandbox.createUsageView=vm.runInNewContext('(()=>{'+usageSource+'\nreturn createUsageView})()',sandbox);
 vm.runInNewContext(resourceSource,sandbox);await new Promise(r=>setImmediate(r));
 const send=(data,origin=location.origin)=>resourceEvents.get('message')({origin,source:parent,data:{type:'pt-resource-host',view:'overview',active:true,...data}});
 return {page,reads,connections,statuses,send,resourceWindow,data:()=>lastData,displayed:()=>displayed,finishAuth:()=>finishAuth?.()};
}
const fresh=await run({authenticated:false});assert.equal(fresh.connections.length,1);assert.deepEqual(fresh.connections[0],{manual:false,view:'overview'});assert.equal(fresh.reads.length,0,'connect before fetching private data');fresh.send({});assert.equal(fresh.connections.length,1,'no duplicate connection during navigation');
const settled=()=>new Promise(r=>setImmediate(r));
const connected=await run();assert.equal(connected.connections.length,0);
assert.deepEqual(connected.reads.map(r=>r.url),['https://api.example/resources/data','https://api.example/phone/status']);
assert.equal(connected.reads[1].headers.authorization,'Bearer fixture-read-grant');
assert.equal(connected.displayed().find(q=>q.id==='cf-requests').used,321);
assert.equal(connected.displayed().find(q=>q.id==='cf-requests').observedAt,new Date(clock-5000).toISOString());
assert.equal(connected.data().automatic.cloudflare.state,'partial','coverage is not overstated');
const firstReads=connected.reads.length;
connected.send({action:'snapshot'});await settled();assert.equal(connected.reads.length,firstReads,'multiple automatic events reuse browser snapshot');
connected.send({action:'refresh',force:true},'https://evil.example');await settled();assert.equal(connected.reads.length,firstReads);
connected.send({active:false,theme:'dark'});assert.equal(connected.page.documentElement.dataset.theme,'dark');
connected.send({active:false,action:'refresh',force:true});await settled();assert.equal(connected.reads.length,firstReads);
clock+=PUBLISHED_WINDOW;connected.send({active:true,action:'snapshot'});await settled();
assert.equal(connected.reads.length,firstReads+1,'elapsed foreground snapshot budget permits exactly one cached read');
connected.send({action:'refresh',force:true});await settled();
assert.equal(connected.reads.length,firstReads+1+8,'manual refresh still bypasses browser caches');
const expired=await run({unauthorized:true});assert.equal(expired.connections.length,1,'401 automatically renews the existing connection');assert.equal(expired.connections[0].manual,false);
console.log('PASS: automatic connection before private reads, authorized published snapshot preserves observedAt, throttling and manual refresh are separate.');

const interrupted=await run({deferVps:true});interrupted.send({action:'refresh',force:true});await settled();interrupted.send({active:false});await settled();
assert.notEqual(interrupted.data().vpsStatus?.state,'unavailable','intentional cancellation never invents a VPS outage');
interrupted.send({active:true});await settled();
assert.equal(interrupted.reads.filter(r=>r.url.endsWith('/vps')).length,1,'resuming never restarts a canceled manual VPS probe');
const oldCache=await run({cacheAge:4*60000});assert.equal(oldCache.reads.filter(r=>r.url.endsWith('/vps')).length,0,'automatic view does not re-probe even an old VPS sample');
assert.equal(oldCache.data().vpsStatus.observedAt,new Date(clock-4*60000).toISOString());
assert.equal(oldCache.data().vpsStatus.state,'last_good');
const recovered=await run({vpsFailures:1});recovered.send({action:'refresh',force:true});await settled();
assert.equal(recovered.reads.filter(r=>r.url.endsWith('/vps')).length,2);assert.equal(recovered.data().vpsStatus.state,'ok','manual transient failure recovers before warning');
const persistent=await run({vpsFailures:10,cacheAge:4*60000});persistent.send({action:'refresh',force:true});await settled();
assert.equal(persistent.reads.filter(r=>r.url.endsWith('/vps')).length,2,'persistent manual failure gets at most one retry');
assert.equal(persistent.data().vpsStatus.state,'unavailable','real failures remain visible');
assert.equal(persistent.data().vpsStatus.observedAt,new Date(clock-4*60000).toISOString(),'manual failure retains original sample');
console.log('PASS: old VPS cache is dated and never probed automatically; manual retry is bounded, canceled work does not restart.');

const inPlace=await run({authenticated:false,deferredAuth:true});assert.equal(inPlace.reads.length,0);inPlace.finishAuth();await settled();await settled();
assert.deepEqual(inPlace.reads.map(x=>x.url),['https://api.example/resources/data','https://api.example/phone/status'],'a returned auth grant displays published data without live probes');

const usagePanel=connected.page.querySelector('#usage-panel');
assert.equal(fresh.page.querySelector('#usage-panel').hidden,true);
assert.equal(usagePanel.hidden,false);
assert.match(usagePanel.querySelector('.usage-watch').textContent,/1 个待核对账户/);
usagePanel.querySelector('[data-period=week]').click();
assert.equal(usagePanel.querySelector('.usage-stat strong').textContent,'7');
usagePanel.querySelector('[data-mark]').click();await new Promise(r=>setImmediate(r));
assert.equal(connected.reads.at(-1).method,'POST');
assert.deepEqual(JSON.parse(connected.reads.at(-1).body),{browser:'a'.repeat(64),accounts:[]});
connected.send({view:'settings'});assert.equal(usagePanel.hidden,true);
console.log('PASS: usage figures stay inside the authenticated overview, show unknown Gemini accounts, period switching and persist owner marks.');

const release=await run({view:'releases'});
assert.deepEqual(release.reads.map(x=>x.url),['../../deployment.json','https://api.example/resources/releases']);
assert.equal(release.page.querySelectorAll('.release-card').length,3);
assert.match(release.page.querySelector('[data-project=nexus]').textContent,/aaaaaaaa/);
assert.equal(release.page.querySelector('[data-accept=nexus]').getAttribute('aria-label'),'Daily Nexus 人工验收');
console.log('PASS: release subtab reads only its sources, renders three projects and gates acceptance on a known version.');

const activity=await run({view:'activity'});
assert.deepEqual(activity.reads.map(x=>x.url),['https://api.example/resources/activity']);
assert.match(activity.page.querySelector('#workspace').textContent,/可考虑改手动/);
activity.page.querySelector('[data-activity-period=week]').click();
assert.match(activity.page.querySelector('#workspace').textContent,/手动／自动（7 天）/);
activity.send({view:'activity',action:'refresh',force:false});
await new Promise(r=>setImmediate(r));
assert.equal(activity.reads.length,1);
console.log('PASS: activity view requests only its private endpoint, caches manual reads and shows supported candidates.');
