// @ts-ignore Tested with node:sqlite and injected public-feed adapters.
import {dailyRoute,dailyTick,schedule as dailySchedule} from './super-daily.mjs';
import {readDailyOrbit,readVpsDealBoard} from './knowledge';
import {publicDealBoard} from './deal-radar';
import {verifyBackendSession} from './anythingllm-auth';
// @ts-ignore Dependency-free widget route, tested with Node SQLite.
import {phoneRoute} from './phone.mjs';
// @ts-ignore Dependency-free scheduled reader.
import {pollPhone} from './phone-poll.mjs';
// @ts-ignore Same paired-device sampler as the scheduled Worker.
import {repairPersonal} from './personal-watch.mjs';
import {readResourceBrowser} from './resources-browser';
import {readVpsGameSnapshot} from './knowledge';
import {onDemandRoute} from './on-demand-data';
import {knowledgeRoute} from './knowledge';
import {vpsRoute} from './vps';
import {resourcesRoute} from './resources';
import {dealRadarRoute} from './deal-radar';
import {monitorRoute} from './monitor';
import {dealLabRoute} from './deal-lab';
import {dealPromotionRoute} from './deal-promotion';
import {SITE_REFRESH_REVISION} from './site-updates';
import {browserSiteList,browserChapterBatch} from './browser-site-parser';
import { museRoute } from './muse';
import { investmentRoute } from './investment';
import { decisionRoute, decisionTick } from './decision';
import { launch, limits as browserLimits, history as browserHistory, type Browser, type Page } from '@cloudflare/playwright';
import { researchRoute } from './research';
import { workbenchRoute } from './workbench';
import { geminiProbeRoute } from './gemini-probe';
import { researchAIRoute } from './research-ai';
import { lifeAiRoute } from './life-ai';
import { foodRecipesRoute } from './food-recipes';
import { anythingLLMRoute } from './anythingllm';
import { mediaRoute } from './media';
import {checkAiRoute} from './check-ai';
import { contentHubRoute, hubTick } from './content-hub';
import {pruneUsage,recordUsageAccount,toolVisit,usageVisit} from './usage';

type RefreshScope='all'|'sites'|'music'|'games';
type RefreshOrigin='manual'|'scheduled:08:31';
type ScheduledRefreshScope='sites'|'music';
type RefreshMessage={requestId:string;scope:RefreshScope;source:RefreshOrigin;limitKeys?:string[];gameCommit?:string};
type RefreshRunSummary={request_id:string;scope:RefreshScope;status:string;started_at:string|null;completed_at:string|null;error:string|null};
type RefreshBudget={day:string;officialDailyMs:number;safeDailyMs:number;usedMs:number;reservedMs:number;remainingMs:number;estimatedFullRefreshMs:number;remainingRefreshes:number;platformUsedMs:number;reservePercent:number;resetsAt:string;scheduledRunFinished:boolean;inFlightRefreshes:number};
type Json=Record<string,unknown>;

const DATA_FILES=['site-updates.json','music.json','game-releases.json','feed.json','state.json','game-state.json'];
const BROWSER_DATA_FILES=new Set(['site-updates.json','music.json']);
const WATCHDOG_DATA_FILES=new Set(['site-updates.json','music.json']);
const FALLBACK_AFTER_MS=20*3600_000;
const GAME_SYNC_AFTER_MS=30*3600_000;
const OFFICIAL_BROWSER_DAILY_MS=600_000;
const SAFE_BROWSER_DAILY_MS=300_000;
const DEFAULT_FULL_REFRESH_MS=50_000;
const RAW='https://raw.githubusercontent.com/XiminHu66/PT-Universe/main/apps/tsugi-checker/data/';
const allowedOrigins=new Set(['https://ximinhu66.github.io','http://localhost:8000','http://127.0.0.1:8000']);
const jsonHeaders={'content-type':'application/json; charset=utf-8','cache-control':'no-store'};
const VSPO_YOUTUBE_CHANNELS=[
  ['花芽すみれ','UCyLGcqYs7RsBb3L0SJfzGYA'],['花芽なずな','UCiMG6VdScBabPhJ1ZtaVmbw'],['小雀とと','UCgTzsBI0DIRopMylJEDqnog'],['一ノ瀬うるは','UC5LyYg6cCA4yHEYvtUsir3g'],
  ['胡桃のあ','UCIcAj6WkJ8vZ7DeJVgmeqKw'],['兎咲ミミ','UCnvVG9RbOW3J6Ifqo-zKLiw'],['空澄セナ','UCF_U2GCKHvDz52jWdizppIA'],['橘ひなの','UCvUc0m317LWTTPZoBQV479A'],
  ['英リサ','UCurEA8YoqFwimJcAuSHU0MQ'],['如月れん','UCGWa1dMU_sDCaRQjdabsVgg'],['神成きゅぴ','UCMp55EbT_ZlqiMS3lCj01BQ'],['八雲べに','UCjXBuHmWkieBApgBhDuJMMQ'],
  ['藍沢エマ','UCPkKpOHxEDcwmUAnRpIu-Ng'],['紫宮るな','UCD5W21JqNMv_tV9nfjvF9sw'],['猫汰つな','UCIjdfjcSaEgdjwbgjxC3ZWg'],['白波らむね','UC61OwuYOVuKkpKnid-43Twg'],
  ['小森めと','UCzUNASdzI4PV5SlqtYwAkKQ'],['夢野あかり','UCS5l_Y0oMVTjEos2LuyeSZQ'],['夜乃くろむ','UCX4WL24YEOUYd7qDsFSLDOw'],['紡木こかげ','UC-WX1CXssCtCtc2TNIRnJzg'],
  ['千燈ゆうひ','UCuDY3ibSP2MFRgf7eo3cojg'],['蝶屋はなび','UCL9hJsdk9eQa0IlWbFB2oRg'],['甘結もか','UC8vKBjGY2HVfbW9GAmgikWw'],['銀城サイネ','UC2xXx1m1jeL0W84_0jTg-Yw'],
  ['龍巻ちせ','UCoW8qQy80mKH0RJTKAK-nNA'],['青月レミア','UCCra1t-eIlO3ULyXQQMD9Xw'],['Arya Kuroha','UCLlJpxXt6L5d-XQ0cDdIyDQ'],['Jira Jisaki','UCeCWj-SiJG9SWN6wGORiLmw'],
  ['Narin Mikure','UCKSpM183c85d5V2cW5qaUjA'],['Riko Solari','UC7Xglp1fske9zmRe7Oj8YyA'],['Eris Suzukami','UCp_3ej2br9l9L1DSoHVDZGw'],['Juno Umezono','UCRJV_1aV4aZjFAEUn6o5arw']
] as const;

function cors(request:Request){
  const origin=request.headers.get('origin')||'';
  return {'access-control-allow-origin':allowedOrigins.has(origin)?origin:'https://ximinhu66.github.io','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS','access-control-allow-headers':'authorization,content-type,range','access-control-expose-headers':'x-pt-model,x-pt-attempts,retry-after,content-disposition,content-range,accept-ranges','access-control-max-age':'86400','vary':'Origin'};
}
function reply(request:Request,value:unknown,status=200,extra:HeadersInit={}){return new Response(JSON.stringify(value),{status,headers:{...jsonHeaders,...cors(request),...extra}})}
function error(request:Request,message:string,status=400){return reply(request,{error:message},status)}
function now(){return new Date().toISOString()}
function text(value:unknown){return String(value??'').replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#(?:39|x27);/g,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()}
function absolute(value:string,base:string){try{return new URL(value,base).href}catch{return value}}
function safeJson<T>(value:string|null,fallback:T):T{try{return value?JSON.parse(value) as T:fallback}catch{return fallback}}
async function timedFetch(input:RequestInfo|URL,init:RequestInit={},timeout=20_000){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);try{return await fetch(input,{...init,signal:controller.signal})}finally{clearTimeout(timer)}}
async function withDeadline<T>(promise:Promise<T>,timeout:number,label:string):Promise<T>{let timer:ReturnType<typeof setTimeout>|undefined;try{return await Promise.race([promise,new Promise<T>((_,reject)=>{timer=setTimeout(()=>reject(new Error(`${label} 超过 ${Math.round(timeout/1000)} 秒`)),timeout)})])}finally{if(timer)clearTimeout(timer)}}
async function closeFast(target:{close:()=>Promise<unknown>}){try{await withDeadline(target.close(),4_000,'Browser 关闭')}catch{/* Cloudflare 会在事件结束后回收失联会话。 */}}
function tunePage(page:Page){page.setDefaultTimeout(8_000);page.setDefaultNavigationTimeout(20_000);return page}
async function sha256(value:string){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));return [...bytes].map(x=>x.toString(16).padStart(2,'0')).join('')}
function timingSafe(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}

async function getData(env:Env,name:string){
  const entry=await env.PT_UNIVERSE_DATA.getWithMetadata<{updatedAt?:string}>(`data/${name}`),cached=entry.value;
  const updatedAt=Date.parse(entry.metadata?.updatedAt||''),age=Date.now()-updatedAt;
  const stale=(WATCHDOG_DATA_FILES.has(name)&&(!Number.isFinite(updatedAt)||age>FALLBACK_AFTER_MS))||(name==='game-releases.json'&&(!Number.isFinite(updatedAt)||age>GAME_SYNC_AFTER_MS));
  if(cached&&!stale)return cached;
  try{
    const response=await timedFetch(RAW+name,{headers:{'user-agent':'PT-Universe/1.0','accept':'application/json'}},12_000);
    if(response.ok){
      const remote=await response.text();
      if(!cached)return remote;
      const cachedGenerated=Date.parse(safeJson<{generated_at?:string}>(cached,{}).generated_at||''),remoteGenerated=Date.parse(safeJson<{generated_at?:string}>(remote,{}).generated_at||'');
      if(Number.isFinite(remoteGenerated)&&(!Number.isFinite(cachedGenerated)||remoteGenerated>cachedGenerated)){
        await env.PT_UNIVERSE_DATA.put(`data/${name}`,remote,{metadata:{updatedAt:new Date(remoteGenerated).toISOString()}});
        return remote;
      }
    }
  }catch(e){console.warn('github_fallback_failed',{name,error:String(e)})}
  if(cached)return cached;
  throw new Error(`数据 ${name} 不可用`);
}
async function putData(env:Env,name:string,value:unknown){await env.PT_UNIVERSE_DATA.put(`data/${name}`,JSON.stringify(value),{metadata:{updatedAt:now()}})}
async function previous<T>(env:Env,name:string,fallback:T):Promise<T>{return safeJson(await getData(env,name).catch(()=>null),fallback)}
async function repositorySnapshot<T>(name:string,fallback:T):Promise<T>{try{const response=await timedFetch(`${RAW}${name}?snapshot=${Date.now()}`,{headers:{'user-agent':'PT-Universe/1.0','accept':'application/json','cache-control':'no-cache'}},12_000);if(!response.ok)throw new Error(`GitHub raw ${response.status}`);return await response.json<T>()}catch(e){console.warn('repository_snapshot_failed',{name,error:String(e)});return fallback}}

async function authenticate(request:Request,env:Env,id:string){
  const token=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  if(!token)return false;
  const row=await env.DB.prepare('SELECT token_hash FROM sync_accounts WHERE sync_id = ?').bind(id).first<{token_hash:string}>();
  return !!row&&timingSafe(row.token_hash,await sha256(token));
}

function median(values:number[]){
  const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);
  return sorted.length?sorted.length%2?sorted[middle]:Math.round((sorted[middle-1]+sorted[middle])/2):DEFAULT_FULL_REFRESH_MS;
}
async function refreshBudget(env:Env):Promise<RefreshBudget>{
  const [usage,durations,scheduled,active,platform]=await Promise.all([
    env.DB.prepare("SELECT COALESCE(SUM(duration_ms),0) AS total FROM refresh_runs WHERE scope IN ('all','sites','music') AND status IN ('success','partial','failed') AND completed_at >= datetime('now','start of day')").first<{total:number}>(),
    env.DB.prepare("SELECT duration_ms FROM refresh_runs WHERE scope='all' AND status='success' AND duration_ms IS NOT NULL ORDER BY rowid DESC LIMIT 7").all<{duration_ms:number}>(),
    env.DB.prepare("SELECT COUNT(*) AS total FROM refresh_runs WHERE scope IN ('all','sites','music') AND source LIKE 'scheduled:%' AND status IN ('success','partial','failed') AND completed_at >= datetime('now','start of day')").first<{total:number}>(),
    env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN source LIKE 'scheduled:%' THEN 1 ELSE 0 END) AS scheduled FROM refresh_runs WHERE scope IN ('all','sites','music') AND status IN ('queued','running')").first<{total:number;scheduled:number}>(),
    browserHistory(env.BROWSER).catch(()=>[])
  ]);
  const samples=(durations.results||[]).map(row=>Number(row.duration_ms)).filter(value=>Number.isFinite(value)&&value>0);
  const estimatedFullRefreshMs=Math.max(35_000,Math.min(60_000,median(samples)));
  const utcStart=new Date();utcStart.setUTCHours(0,0,0,0);
  const platformUsedMs=platform.filter(x=>x.endTime>=+utcStart).reduce((total,x)=>total+Math.max(0,x.endTime-Math.max(x.startTime,+utcStart)),0);
  const usedMs=Math.max(0,Number(usage?.total||0),platformUsedMs);
  const inFlightRefreshes=Math.max(0,Number(active?.total||0));
  const scheduledRunFinished=Number(scheduled?.total||0)>0;
  const scheduledReservedMs=!scheduledRunFinished&&Number(active?.scheduled||0)===0?estimatedFullRefreshMs:0;
  const reservedMs=scheduledReservedMs+inFlightRefreshes*estimatedFullRefreshMs;
  const remainingMs=Math.max(0,SAFE_BROWSER_DAILY_MS-usedMs-reservedMs);
  const reset=new Date();reset.setUTCHours(24,0,0,0);
  return {
    day:new Date().toISOString().slice(0,10),
    officialDailyMs:OFFICIAL_BROWSER_DAILY_MS,
    safeDailyMs:SAFE_BROWSER_DAILY_MS,
    usedMs,reservedMs,remainingMs,estimatedFullRefreshMs,platformUsedMs,
    remainingRefreshes:Math.max(0,Math.floor(remainingMs/estimatedFullRefreshMs)),
    reservePercent:50,resetsAt:reset.toISOString(),scheduledRunFinished,inFlightRefreshes
  };
}
async function syncRoute(request:Request,env:Env,url:URL,verify=authenticate){
  if(url.pathname==='/api/sync/register'&&request.method==='POST'){
    const body=await request.json<{id?:string;token?:string}>();
    if(!body.id||!body.token||!/^[-0-9a-f]{36}$/i.test(body.id)||body.token.length<32)return error(request,'无效的同步凭据');
    await env.DB.prepare('INSERT INTO sync_accounts(sync_id,token_hash,created_at) VALUES(?,?,?)').bind(body.id,await sha256(body.token),now()).run();
    return reply(request,{ok:true},201);
  }
  const match=url.pathname.match(/^\/api\/sync\/([^/]+)\/([^/]+)$/);
  if(!match)return null;
  const id=decodeURIComponent(match[1]),scope=decodeURIComponent(match[2]);
  if(!/^[\w-]{1,40}$/.test(scope)||!await verify(request,env,id))return error(request,'同步凭据无效',401);
  if(request.method==='GET'){
    const row=await env.DB.prepare('SELECT ciphertext,revision,updated_at FROM sync_blobs WHERE sync_id=? AND scope=?').bind(id,scope).first<{ciphertext:string;revision:number;updated_at:string}>();
    return reply(request,row?{ciphertext:row.ciphertext,revision:row.revision,updatedAt:row.updated_at}:{ciphertext:null,revision:0,updatedAt:null});
  }
  if(request.method==='PUT'){
    const body=await request.json<{ciphertext?:string;baseRevision?:number}>();
    if(!body.ciphertext||body.ciphertext.length>2_000_000)return error(request,'同步数据为空或超过 2 MB');
    if(scope==='todo-dashboard'||scope==='idea-notes'||scope==='food-ledger'||scope==='food-recipes'||scope==='food-shopping'||scope==='research-workbench'){
      // Atomic compare-and-swap protects concurrently edited project and note documents.
      const base=body.baseRevision;
      if(typeof base!=='number'||!Number.isSafeInteger(base)||base<0)return error(request,'同步版本无效');
      const revision=base+1,updatedAt=now();
      const result=await env.DB.prepare(`INSERT INTO sync_blobs(sync_id,scope,ciphertext,revision,updated_at)
        SELECT ?,?,?,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM sync_blobs WHERE sync_id=? AND scope=? AND revision=?)
        ON CONFLICT(sync_id,scope) DO UPDATE SET ciphertext=excluded.ciphertext,revision=excluded.revision,updated_at=excluded.updated_at
        WHERE sync_blobs.revision=?`).bind(id,scope,body.ciphertext,revision,updatedAt,base,id,scope,base,base).run();
      if(result.meta.changes!==1)return error(request,'另一台设备刚刚更新了数据，请再次同步并选择版本',409);
      return reply(request,{revision,updatedAt});
    }
    const prior=await env.DB.prepare('SELECT revision FROM sync_blobs WHERE sync_id=? AND scope=?').bind(id,scope).first<{revision:number}>();
    const revision=(prior?.revision||0)+1,updatedAt=now();
    await env.DB.prepare(`INSERT INTO sync_blobs(sync_id,scope,ciphertext,revision,updated_at) VALUES(?,?,?,?,?)
      ON CONFLICT(sync_id,scope) DO UPDATE SET ciphertext=excluded.ciphertext,revision=excluded.revision,updated_at=excluded.updated_at`).bind(id,scope,body.ciphertext,revision,updatedAt).run();
    return reply(request,{revision,updatedAt});
  }
  return error(request,'Method not allowed',405);
}

async function enqueue(request:Request,env:Env,scope:RefreshScope,source:'manual',gameCommit?:string){
  const requestId=crypto.randomUUID(),stamp=now(),limitKeys:string[]=[];
  if(source==='manual'){
    const key=`${scope}:${request.headers.get('cf-connecting-ip')||'unknown'}`;
    const row=await env.DB.prepare('SELECT last_requested_at FROM refresh_limits WHERE limit_key=?').bind(key).first<{last_requested_at:string}>();
    const cooldown=scope==='all'?30*60_000:10*60_000;
    const lastRequestedAt=Date.parse(row?.last_requested_at||'');
    if(Number.isFinite(lastRequestedAt)&&Date.now()-lastRequestedAt<cooldown){
      const recent=await env.DB.prepare(`SELECT request_id,scope,status,started_at,completed_at,error
        FROM refresh_runs WHERE scope=? ORDER BY rowid DESC LIMIT 1`).bind(scope).first<RefreshRunSummary>();
      const active=recent?.status==='queued'||recent?.status==='running';
      return reply(request,{
        requestId:recent?.request_id||null,
        scope,
        status:recent?.status||'cooldown',
        reused:true,
        reason:'cooldown',
        lastRequestedAt:row?.last_requested_at||null,
        cooldownUntil:new Date(lastRequestedAt+cooldown).toISOString(),
        completedAt:recent?.completed_at||null,
        error:recent?.error||null,
        budget:scope==='all'||scope==='sites'||scope==='music'?await refreshBudget(env):null
      },active?202:200);
    }
    if(scope==='all'||scope==='sites'||scope==='music'){
      const budget=await refreshBudget(env);
      if(budget.remainingRefreshes<1)return reply(request,{error:'今日安全余量内预计刷新次数已用完；UTC 次日自动恢复',reason:'browser_budget',retryable:false,budget},429);
      const browserKey='browser:global',browserRow=await env.DB.prepare('SELECT last_requested_at FROM refresh_limits WHERE limit_key=?').bind(browserKey).first<{last_requested_at:string}>();
      if(browserRow&&Date.now()-Date.parse(browserRow.last_requested_at)<30_000)return reply(request,{error:'Browser 会话冷却中，请 30 秒后重试',reason:'browser_session',retryAfterSeconds:30,budget},429,{'retry-after':'30'});
      await env.DB.prepare('INSERT INTO refresh_limits(limit_key,last_requested_at) VALUES(?,?) ON CONFLICT(limit_key) DO UPDATE SET last_requested_at=excluded.last_requested_at').bind(browserKey,stamp).run();limitKeys.push(browserKey);
    }
    await env.DB.prepare('INSERT INTO refresh_limits(limit_key,last_requested_at) VALUES(?,?) ON CONFLICT(limit_key) DO UPDATE SET last_requested_at=excluded.last_requested_at').bind(key,stamp).run();limitKeys.push(key);
  }
  await env.DB.prepare('INSERT INTO refresh_runs(request_id,scope,source,status,started_at) VALUES(?,?,?,?,?)').bind(requestId,scope,source,'queued',stamp).run();
  await env.REFRESH_QUEUE.send({requestId,scope,source,limitKeys,gameCommit} satisfies RefreshMessage);
  return reply(request,{requestId,scope,status:'queued',budget:scope==='all'||scope==='sites'||scope==='music'?await refreshBudget(env):null},202);
}

async function vspoStreams(request:Request){
  const source='https://www.vspo-schedule.com/en/schedule/live';
  const response=await timedFetch(source,{headers:{'user-agent':'Mozilla/5.0 (compatible; PT-Universe/1.0)','accept':'text/html,application/xhtml+xml'}},15_000);
  if(!response.ok)throw new Error(`VSPO schedule ${response.status}`);
  const raw=await response.text(),html=raw.replace(/\\"/g,'"').replace(/\\u0026/g,'&').replace(/\\\//g,'/');
  const memberNames=new Map<string,string>(VSPO_YOUTUBE_CHANNELS.map(([member,channelId])=>[channelId,member]));
  const items=[] as Array<Record<string,unknown>>;
  const seen=new Set<string>();
  for(const match of html.matchAll(/\{"id":"([^"]+)","type":"livestream"([\s\S]{0,30000}?)"status":"live"/g)){
    const id=match[1],block=match[2],pick=(key:string)=>(block.match(new RegExp(`"${key}":"([^"]*)"`))||[])[1]||'';
    const channelId=pick('channelId'),url=pick('link'),avatar=pick('channelThumbnailUrl'),channelTitle=pick('channelTitle');
    if(!id||!url||seen.has(id))continue;seen.add(id);
    const member=memberNames.get(channelId)||text(channelTitle).replace(/[【〖][^】〗]*(?:VSPO|ぶいすぽ)[^】〗]*[】〗]/gi,'').replace(/\s*[\/|｜]\s*[^\/|｜]+$/,'').trim()||'VSPO!';
    items.push({id,member,channel_id:channelId,avatar,url,is_live:true,platform:pick('platform')||'youtube',source:'vspo_schedule'});
  }
  if(/"status":"live"/.test(html)&&!items.length)throw new Error('VSPO schedule live entries could not be parsed');
  return reply(request,{generated_at:now(),source:'Spodule VSPO! live schedule',source_url:source,successful_sources:1,total_sources:1,live_count:items.length,items},200,{'cache-control':'public,max-age=120,stale-while-revalidate=300'});
}

function pacificToday(){
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(new Date());
  const pick=(type:string)=>Number(parts.find(part=>part.type===type)?.value||0);
  return {year:pick('year'),month:pick('month'),day:pick('day')};
}
function seattleDateKey(label:string){
  const match=text(label).match(/(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})/i);
  if(!match)return '';
  const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
  const month=months.indexOf(match[1].toLowerCase())+1,day=Number(match[2]),today=pacificToday();
  let year=today.year;
  if(month<today.month-6)year++;
  return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
}
function seattleTime(raw:string){
  const value=text(raw);
  if(!value||/all day/i.test(value))return '12:00';
  const match=value.match(/(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?/i);
  if(!match)return '12:00';
  let hour=Number(match[1])%12;if(match[3].toLowerCase()==='p')hour+=12;
  return `${String(hour).padStart(2,'0')}:${match[2]||'00'}`;
}
function parseSeattleEvents(html:string){
  const datePattern=/<p[^>]*class=["'][^"']*date-bar__date[^"']*["'][^>]*>([\s\S]*?)<\/p>/gi;
  const dates=[...html.matchAll(datePattern)],items:Array<Record<string,unknown>>=[];
  const seen=new Set<string>();
  for(let index=0;index<dates.length;index++){
    const dateKey=seattleDateKey(dates[index][1]);if(!dateKey)continue;
    const start=(dates[index].index||0)+dates[index][0].length,end=index+1<dates.length?(dates[index+1].index||html.length):html.length;
    const block=html.slice(start,end);
    const eventPattern=/<div[^>]*class=["'][^"']*event-list__time[^"']*["'][^>]*>([\s\S]*?)<\/div>[\s\S]{0,12000}?<h2[^>]*class=["'][^"']*event-list__title[^"']*["'][^>]*>[\s\S]*?<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/h2>[\s\S]{0,6000}?<div[^>]*class=["'][^"']*event-list__price[^"']*["'][^>]*>([\s\S]*?)<\/div>[\s\S]{0,6000}?<div[^>]*class=["'][^"']*event-list__tags[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
    for(const match of block.matchAll(eventPattern)){
      const title=text(match[3]),key=title.toLowerCase().replace(/[^a-z0-9\p{L}]+/gu,' ');if(!title||seen.has(key))continue;seen.add(key);
      const price=text(match[4]),tags=[...match[5].matchAll(/<span[^>]*>([\s\S]*?)<\/span>/gi)].map(tag=>text(tag[1])).filter(Boolean);
      const venue=tags.at(-1)||'Seattle Center',eventType=tags[0]||'Local Event',free=/free/i.test(price);
      const href=absolute(match[2],'https://www.seattlecenter.com/events/event-calendar');
      items.push({
        id:`seattle-center:${href.split('/').pop()||key.slice(0,40)}`,title,date:`${dateKey}T${seattleTime(match[1])}:00`,dateKey,
        category:'local',source:`Seattle Center · ${free?'免费':price||eventType} · ${venue}`,url:href,manual:false,
        priority:(free?105:82)+(/festival|arts|movies|sports|workshops/i.test(tags.join(' '))?8:0),free,venue,event_type:eventType
      });
    }
  }
  return items.sort((a,b)=>Date.parse(String(a.date))-Date.parse(String(b.date))||Number(b.priority)-Number(a.priority)).slice(0,30);
}
async function seattleEvents(request:Request){
  const source='https://www.seattlecenter.com/events/event-calendar';
  const response=await timedFetch(source,{headers:{'user-agent':'PT-Universe/1.0 (+https://github.com/XiminHu66/PT-Universe)','accept':'text/html,application/xhtml+xml'}},15_000);
  if(!response.ok)throw new Error(`Seattle Center ${response.status}`);
  const items=parseSeattleEvents(await response.text());
  return reply(request,{generated_at:now(),source,location:'Seattle, WA',items},200,{'cache-control':'public,max-age=1800,stale-while-revalidate=21600'});
}

async function proxyRoute(request:Request,url:URL){
  const common={'user-agent':'PT-Universe/1.0 (+https://github.com/XiminHu66/PT-Universe)','accept':'application/json,text/plain,*/*'};
  let target:URL|undefined;
  if(url.pathname==='/api/vtuber/vspo')return vspoStreams(request);
  if(url.pathname==='/api/events/seattle')return seattleEvents(request);
  if(url.pathname==='/api/weather'){
    const lat=Number(url.searchParams.get('lat')),lon=Number(url.searchParams.get('lon'));
    if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return error(request,'无效坐标');
    target=new URL('https://api.open-meteo.com/v1/forecast');
    target.search=new URLSearchParams({latitude:String(lat),longitude:String(lon),current:'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,precipitation,rain,weather_code,cloud_cover,wind_speed_10m',hourly:'temperature_2m,precipitation_probability,weather_code',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset',timezone:'auto',forecast_days:'7',temperature_unit:url.searchParams.get('unit')==='fahrenheit'?'fahrenheit':'celsius',wind_speed_unit:'mph'}).toString();
  }else if(url.pathname==='/api/geocode'){
    const q=(url.searchParams.get('q')||'').slice(0,160);if(!q)return error(request,'缺少地址');
    target=new URL('https://nominatim.openstreetmap.org/search');target.search=new URLSearchParams({q,format:'jsonv2',limit:'5'}).toString();
  }else if(url.pathname==='/api/route'){
    const from=url.searchParams.get('from')||'',to=url.searchParams.get('to')||'';
    if(!/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(from)||!/^-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?$/.test(to))return error(request,'路线坐标无效');
    target=new URL(`https://router.project-osrm.org/route/v1/driving/${from};${to}`);target.search='overview=false&steps=false&alternatives=true';
  }else if(url.pathname==='/api/live/wallstreet'){
    const endpoint='https://api-one-wscn.awtmt.com/apiv1/content/lives';
    const firstUrl=new URL(endpoint);firstUrl.search='channel=global-channel&client=pc&limit=100&first_page=true';
    const firstResponse=await fetch(firstUrl,{headers:common,cf:{cacheEverything:true,cacheTtl:300}});
    if(!firstResponse.ok)return new Response(firstResponse.body,{status:firstResponse.status,headers:{'content-type':firstResponse.headers.get('content-type')||'application/json',...cors(request)}});
    const payload=await firstResponse.json<any>(),firstItems=Array.isArray(payload?.data?.items)?payload.data.items:[],cursor=payload?.data?.next_cursor;
    let items=firstItems;
    if(cursor&&firstItems.length){
      const secondUrl=new URL(endpoint);secondUrl.search=new URLSearchParams({channel:'global-channel',client:'pc',limit:'100',cursor:String(cursor)}).toString();
      const secondResponse=await fetch(secondUrl,{headers:common,cf:{cacheEverything:true,cacheTtl:300}});
      if(secondResponse.ok){
        const secondPayload=await secondResponse.json<any>(),secondItems=Array.isArray(secondPayload?.data?.items)?secondPayload.data.items:[];
        const seen=new Set<string>();items=[...firstItems,...secondItems].filter((item:any)=>{const key=String(item?.id||`${item?.display_time||''}:${item?.content_text||item?.content||''}`);if(seen.has(key))return false;seen.add(key);return true}).slice(0,200);
      }
    }
    return reply(request,{...payload,data:{...payload.data,items}},200,{'cache-control':'public,max-age=120'});
  }
  if(!target)return null;
  const upstream=await fetch(target,{headers:common,cf:{cacheEverything:true,cacheTtl:300}});
  return new Response(upstream.body,{status:upstream.status,headers:{'content-type':upstream.headers.get('content-type')||'application/json',...cors(request),'cache-control':'public,max-age=120'}});
}

function parseRss(xml:string,source:{id:string;label:string;category:string;url:string}){
  const blocks=xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi)||[];
  return blocks.slice(0,100).map((block,index)=>{
    const pick=(tag:string)=>text((block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`,'i'))||[])[1]);
    const link=pick('link')||((block.match(/<link[^>]+href=["']([^"']+)/i)||[])[1]||'');
    const date=pick('pubDate')||pick('published')||pick('updated');
    return {id:`${source.id}-${Date.parse(date)||index}`,source:source.id,source_label:source.label,category:source.category,title:pick('title'),summary:pick('description')||pick('summary'),url:absolute(link,source.url),published_at:new Date(date||Date.now()).toISOString()};
  }).filter(x=>x.title&&x.url);
}
async function refreshNews(env:Env){
  const sources=[
    {id:'gnn',label:'巴哈姆特 GNN',category:'繁中 ACG',url:'https://gnn.gamer.com.tw/rss.xml'},
    {id:'gcores',label:'机核 GCORES',category:'中文游戏文化',url:'https://www.gcores.com/rss'},
    {id:'yystv',label:'游研社',category:'中文游戏文化',url:'https://www.yystv.cn/rss/feed'},
    {id:'gamelook',label:'GameLook 游戏大观',category:'中文游戏产业',url:'http://www.gamelook.com.cn/feed'}
  ];
  const items:unknown[]=[],states:Record<string,Json>={};
  for(const source of sources){try{const r=await timedFetch(source.url,{headers:{'user-agent':'PT-Universe/1.0'}},15_000);if(!r.ok)throw new Error(String(r.status));const rows=parseRss(await r.text(),source);items.push(...rows);states[source.id]={label:source.label,ok:true,count:rows.length}}catch(e){states[source.id]={label:source.label,ok:false,count:0,error:String(e)}}}
  if(!items.length)throw new Error('全部新闻源失败');
  const value={generated_at:now(),items:items.sort((a:any,b:any)=>Date.parse(b.published_at)-Date.parse(a.published_at)),sources:states};await putData(env,'acg-news.json',value);return {count:items.length,sources:states};
}

async function browserPlatformStatus(env:Env){
  const [quota,closed]=await Promise.all([browserLimits(env.BROWSER),browserHistory(env.BROWSER)]);
  const utcStart=new Date();utcStart.setUTCHours(0,0,0,0);
  const recent=closed.filter(s=>s.endTime>=+utcStart).map(s=>({startTime:s.startTime,endTime:s.endTime,durationMs:Math.max(0,s.endTime-Math.max(s.startTime,+utcStart)),closeReason:s.closeReasonText}));
  return {checked_at:now(),allowedBrowserAcquisitions:quota.allowedBrowserAcquisitions,timeUntilNextAllowedBrowserAcquisition:quota.timeUntilNextAllowedBrowserAcquisition,activeSessions:quota.activeSessions.length,maxConcurrentSessions:quota.maxConcurrentSessions,recentClosedUsageMs:recent.reduce((n,s)=>n+s.durationMs,0),recentSessions:recent,resetsAt:new Date(+utcStart+86400000).toISOString()};
}

async function withBrowser<T>(env:Env,fn:(browser:Browser)=>Promise<T>){
  let browser:Browser|undefined,lastError:unknown;
  for(let attempt=0;attempt<3&&!browser;attempt++)try{browser=await launch(env.BROWSER,{keep_alive:60_000})}catch(e){lastError=e;if(!String(e).includes('429')||attempt===2)throw e;await new Promise(resolve=>setTimeout(resolve,22_000))}
  if(!browser)throw lastError;
  // Keep one page open for the whole refresh, including the gaps between source pages.
  const keeper=await browser.newPage().catch(async e=>{await closeFast(browser);throw e});
  try{return await fn(browser)}finally{await closeFast(keeper);await closeFast(browser)}
}
function normalizedUrl(value:unknown){try{const url=new URL(String(value||''));url.hash='';url.search='';return url.href.replace(/\/$/,'')}catch{return String(value||'').replace(/[?#].*$/,'').replace(/\/$/,'')}}
function normalizedLabel(value:unknown){return text(value).normalize('NFKC').toLowerCase().replace(/[\s\W_]+/gu,'')}
function siteItemKey(item:any){return `${item?.source||''}|${normalizedUrl(item?.url||item?.latest_url)||normalizedLabel(item?.title)}`}
function hasChapter(value:unknown){const cleaned=text(value);return Boolean(cleaned&&!/^(?:最新更新|更新|latest)$/i.test(cleaned))}
function hasUpdateTime(value:unknown){const cleaned=text(value);return Boolean(cleaned&&!/cloudflare|实时抓取|刚刚抓取/i.test(cleaned))}
function newerStamp(...values:unknown[]){return values.map(x=>text(x)).filter(Boolean).sort((a,b)=>(Date.parse(b)||0)-(Date.parse(a)||0))[0]||''}
function mergeSiteItem(current:any,history:any){
  if(Date.parse(history?.latest_checked_at||'')>Date.parse(current?.latest_checked_at||'')||(!current?.latest_checked_at&&history?.latest_checked_at)) [current,history]=[history,current];
  const currentChapter=hasChapter(current?.latest),latest=currentChapter?current.latest:(hasChapter(history?.latest)?history.latest:(current?.latest||history?.latest||''));
  return {...history,...current,latest,
    cover:current?.cover||history?.cover||'',
    latest_url:(currentChapter&&current?.latest_url?current.latest_url:'')||history?.latest_url||current?.latest_url||current?.url||history?.url||'',
    updated_text:hasUpdateTime(current?.updated_text)?current.updated_text:(hasUpdateTime(history?.updated_text)?history.updated_text:''),
    chapter_count:current?.chapter_count??history?.chapter_count??null,
    fetched_at:newerStamp(current?.fetched_at,history?.fetched_at)
  };
}
function siteItemTime(item:any){const raw=hasUpdateTime(item?.updated_text)?item.updated_text:(item?.updated_at||item?.changed_at||'');const parsed=Date.parse(raw||'');return Number.isFinite(parsed)?parsed:(Date.parse(item?.fetched_at||'')||0)}
function mergeSiteRows(current:any[],history:any[],limit:number){
  const rows=new Map<string,any>();
  current.forEach((row,index)=>{const item={...row,order:row.order??index};rows.set(siteItemKey(item),item)});
  history.forEach((row,index)=>{const key=siteItemKey(row);if(!key)return;rows.set(key,rows.has(key)?mergeSiteItem(rows.get(key),row):{...row,order:current.length+index})});
  return [...rows.values()].sort((a,b)=>siteItemTime(b)-siteItemTime(a)||(Number(a.order)||0)-(Number(b.order)||0)).slice(0,limit);
}
// Read content as soon as work links exist; analytics/scripts must not block a source.
async function sourcePage(browser:Browser,url:string,selector:string){
  const page=tunePage(await browser.newPage());
  // Keep asset requests inside the browser, avoiding one Worker RPC per resource.
  try{
    await page.goto(url,{waitUntil:'commit',timeout:12_000});
    await page.locator(selector).first().waitFor({state:'attached',timeout:8_000});
    return page;
  }catch(e){await closeFast(page);throw e}
}
async function scrapeLinks(browser:Browser,url:string,source:string,label:string,type:string,limit:number,_patterns:string[]){
  let rows:any[]=[],lastError:unknown;
  for(let attempt=0;attempt<2&&!rows.length;attempt++){
    let page:Page|undefined;
    try{page=await sourcePage(browser,url,'a[href*="'+(source==='linovelib'?'/novel/':'/comic/')+'"]');rows=await page.evaluate(browserSiteList,{url,source,label,type,limit})}
    catch(e){lastError=e}finally{if(page)await closeFast(page)}
  }
  if(!rows.length)throw lastError||Error('来源未返回作品');
  const fetchedAt=now();
  return rows.map((x:any,index:number):any=>({id:`${source}-${btoa(unescape(encodeURIComponent(x.url))).slice(-24)}`,type,source,source_label:label,title:text(x.title),latest:text(x.latest),updated_text:text(x.updated_text),url:x.url,cover:x.cover,latest_url:x.latest_url||'',chapter_count:null,fetched_at:fetchedAt,latest_checked_at:hasChapter(x.latest)?fetchedAt:null,order:index}));
}
async function verifySiteChapters(browser:Browser,rows:any[],source:string,indexUrl:string){
  // Fetch from the browser's same-origin session: 60 novels must not consume the
  // Worker's 50 external-subrequest quota or starve later sources and games.
  const started=Date.now();
  const page=await sourcePage(browser,indexUrl,'a[href]');
  try{
    for(let offset=0;offset<rows.length;offset+=10){
      if(Date.now()-started>60_000){for(const row of rows.slice(offset))row.enrich_error='来源核验超时，等待兜底';break}
      const batch=rows.slice(offset,offset+10);
      const details=await page.evaluate(browserChapterBatch,{urls:batch.map(x=>x.url),source});
      for(let i=0;i<batch.length;i++){
        const row=batch[i],response=details[i];
        const detail=response?.detail||{};
        if(hasChapter(detail.latest)){Object.assign(row,detail,{latest_checked_at:now()});delete row.enrich_error}
        else row.enrich_error=response?.error||'详情页没有最新章节：'+(detail.diagnostic_title||'空白响应');
      }
    }
    // A real page navigation can recover anti-bot or fetch-only failures.
    for(const row of rows.filter(x=>!x.latest_checked_at&&!(source==='copymanga'&&/详情页没有最新章节：.*(?:拷[贝貝]|Copy)/i.test(x.enrich_error||'')))){
      if(Date.now()-started>85_000)break;
      try{
        await page.goto(row.url,{waitUntil:'commit',timeout:6_000});
        await page.locator(source==='linovelib'?'.book-status':'title').first().waitFor({state:'attached',timeout:4_000});
        const detail=(await page.evaluate(browserChapterBatch,{urls:[],source,currentUrl:row.url}))[0]?.detail||{};
        if(!hasChapter(detail.latest))row.enrich_error='详情页没有最新章节：'+(detail.diagnostic_title||'空白响应');
        if(hasChapter(detail.latest)){Object.assign(row,detail,{latest_checked_at:now()});delete row.enrich_error}
      }catch(e){row.enrich_error=String(e)}
    }
  }finally{await closeFast(page)}
}
async function refreshSites(env:Env,sharedBrowser?:Browser,source:RefreshOrigin='manual'){
  const cached=await previous<any>(env,'site-updates.json',{items:[],sources:{}});
  const repository=await repositorySnapshot<any>('site-updates.json',{items:[],sources:{}});
  const history=[...(cached.items||[]),...(repository.items||[])];
  const scrape=async(browser:Browser)=>{
    const sources=[
      {id:'manhuagui',label:'漫画柜',type:'manga',url:'https://m.manhuagui.com/update/',limit:60,patterns:['/comic/']},
      {id:'linovelib',label:'BiliNovel / Linovelib',type:'novel',url:'https://tw.linovelib.com/wenku/',limit:60,patterns:['/novel/','/book/']},
      {id:'copymanga',label:'拷贝漫画 · CopyManga',type:'manga',url:'https://www.mangacopy.com/',limit:48,patterns:['/comic/','/h5/details/comic/']}
    ];
    const items:any[]=[],states:Record<string,Json>={};
    for(const s of sources){
      console.log('refresh_source_started',{source:s.id});
      const prior=history.filter((x:any)=>x.source===s.id);
      if(source==='scheduled:08:31'&&siteSourceFresh(cached,s.id,pacificRefreshTime(new Date()).day)){
        items.push(...mergeSiteRows([],prior,s.limit));states[s.id]=cached.sources[s.id];continue;
      }
      try{
        let fresh:any[]=[],discoveryError='';
        try{fresh=await scrapeLinks(browser,s.url,s.id,s.label,s.type,s.limit,s.patterns)}
        catch(e){
          if(s.id!=='copymanga')throw e;
          // Recheck known works individually when the update index is unavailable.
          discoveryError=String(e);
          fresh=mergeSiteRows([],prior,s.limit).map((x:any)=>({...x,latest:'',latest_url:'',latest_checked_at:null,enrich_error:undefined}));
        }

        if(s.id==='linovelib'&&fresh.length<s.limit){
          const next=await scrapeLinks(browser,'https://tw.linovelib.com/wenku/lastupdate_0_0_0_0_0_0_0_2_0.html',s.id,s.label,s.type,s.limit-fresh.length,s.patterns);
          const known=new Set(fresh.map((x:any)=>x.url));fresh.push(...next.filter((x:any)=>!known.has(x.url)));
        }
        if(!fresh.length)throw new Error('来源未返回作品');
        const discoveredCount=fresh.length;
        if(s.id==='linovelib'||s.id==='copymanga'){
          // Retained tracked works are checked too, even when absent from the latest index.
          fresh=mergeSiteRows(fresh,prior,s.limit).map((row:any)=>({...row,latest_checked_at:null}));
          await verifySiteChapters(browser,fresh,s.id,s.url);
        }
        const verified=fresh.filter((x:any)=>x.latest_checked_at).length,rows=mergeSiteRows(fresh,prior,s.limit);
        items.push(...rows);states[s.id]={label:s.label,ok:true,count:rows.length,freshCount:fresh.length,discoveredCount,verifiedChapterCount:verified,checked_at:now(),degraded:Boolean(discoveryError)||verified<fresh.length,discovery_error:discoveryError||undefined,discovery_mode:discoveryError?'verified-known-works':'latest-update-index',unverified:fresh.filter((x:any)=>!x.latest_checked_at).map((x:any)=>({title:x.title,url:x.url,error:x.enrich_error||'最新章节未核实'})),chapterCount:rows.filter((x:any)=>hasChapter(x.latest)).length,coverCount:rows.filter((x:any)=>x.cover).length};
      }catch(e){const fallback=mergeSiteRows([],prior,s.limit);items.push(...fallback);states[s.id]={label:s.label,ok:false,count:fallback.length,checked_at:now(),error:String(e),fallback:true}}
      console.log('refresh_source_completed',{source:s.id,state:states[s.id]});
      // Save each completed source before continuing: a platform CPU termination
      // cannot roll back already verified novels/manga.
      const pending=sources.filter(x=>!states[x.id]);
      const partialStates={...states,...Object.fromEntries(pending.map(x=>[x.id,{...(cached.sources?.[x.id]||{}),ok:false,fallback:true,degraded:true,error:'本轮来源核验尚未完成'}]))};
      await putData(env,'site-updates.json',{generated_at:now(),items:mergeSiteRows([...items,...history.filter(x=>pending.some(p=>p.id===x.source))],[],400),sources:partialStates,refresh_revision:SITE_REFRESH_REVISION,refresh_source:source});

    }
    const deduped=mergeSiteRows(items,[],400);
    return {generated_at:now(),items:deduped,sources:states,refresh_revision:SITE_REFRESH_REVISION};
  };
  const result=sharedBrowser?await scrape(sharedBrowser):await withBrowser(env,scrape);
  if(!result.items.length)throw new Error('全部漫画/小说源失败');await putData(env,'site-updates.json',{...result,refresh_source:source});return {count:result.items.length,sources:result.sources};
}

function musicKey(item:any){return `${normalizedLabel(item?.title)}|${normalizedLabel(item?.artist)}`}
function mergeSongs(current:any[],histories:any[][]){
  const known=new Map<string,any>();
  histories.slice().reverse().forEach(rows=>(rows||[]).forEach(row=>{const key=musicKey(row),prior=known.get(key)||{};known.set(key,{...prior,...row,artwork:row.artwork||prior.artwork||'',apple_music_url:row.apple_music_url||prior.apple_music_url||''})}));
  return (current||[]).map(row=>{const old=known.get(musicKey(row))||{};return {...old,...row,artwork:row.artwork||old.artwork||'',apple_music_url:row.apple_music_url||old.apple_music_url||''}});
}
function mergeMusicHistory(primary:any,secondary:any){
  const current=primary&&typeof primary==='object'?primary:{},old=secondary&&typeof secondary==='object'?secondary:{};
  const list=(key:string)=>{const rows=Array.isArray(current[key])&&current[key].length?current[key]:(old[key]||[]);return mergeSongs(rows,[old[key]||[],current[key]||[]])};
  const releases=list('new_releases').length?list('new_releases'):list('recent_songs');
  return {...old,...current,weekly_chart:list('weekly_chart'),recent_chart:list('recent_chart'),new_releases:releases,recent_songs:releases,sources:{...(old.sources||{}),...(current.sources||{})}};
}
async function lookupCover(title:string,artist:string){try{const r=await timedFetch(`https://itunes.apple.com/search?term=${encodeURIComponent(`${title} ${artist}`)}&country=JP&media=music&entity=song&limit=3`,{headers:{'user-agent':'PT-Universe/1.0','accept':'application/json'}},6_000);const j=await r.json<any>();const result=(j.results||[]).find((x:any)=>x.artworkUrl100)||j.results?.[0];return result?.artworkUrl100?.replace(/\d+x\d+bb/,'300x300bb')||''}catch{return ''}}
async function refreshMusic(env:Env,sharedBrowser?:Browser,source:RefreshOrigin='manual'){
  const cached=await previous<any>(env,'music.json',{});
  const repository=await repositorySnapshot<any>('music.json',{});
  const old=mergeMusicHistory(cached,repository);
  const scrape=async(browser:Browser)=>{
    const page=tunePage(await browser.newPage()),sources:Record<string,Json>={};let weekly:any[]=[],recent:any[]=[];
    try{await page.goto('https://www.billboard-japan.com/charts/detail?a=hot100',{waitUntil:'domcontentloaded',timeout:20_000});weekly=await page.locator('td.name_td').evaluateAll(els=>els.slice(0,30).map((el:any,index:number)=>{const tr=el.closest('tr'),img=tr?.querySelector('img'),title=(el.querySelector('p.musuc_title')?.textContent||'').trim(),artist=(el.querySelector('p.artist_name')?.textContent||'').trim(),link=el.querySelector('a[href]')?.href||location.href;return {rank:index+1,title,artist,artwork:img?.getAttribute('data-src')||img?.getAttribute('data-original')||img?.src||'',url:link,youtube_music_url:`https://music.youtube.com/search?q=${encodeURIComponent(`${title} ${artist}`)}`}}).filter((x:any)=>x.title));if(!weekly.length)throw new Error('Billboard 本轮未解析出歌曲');weekly=mergeSongs(weekly,[old.weekly_chart||[]]);const stamp=now();sources.billboard_japan={label:'Billboard JAPAN Hot 100',ok:true,count:weekly.length,fresh_count:weekly.length,checked_at:stamp,last_success_at:stamp,coverCount:weekly.filter((x:any)=>x.artwork).length}}catch(e){weekly=old.weekly_chart||[];sources.billboard_japan={label:'Billboard JAPAN Hot 100',ok:false,count:weekly.length,fresh_count:0,checked_at:now(),last_success_at:old.sources?.billboard_japan?.last_success_at||null,error:String(e),fallback:true}}
    try{await page.goto('https://kworb.net/youtube/insights/jp.html',{waitUntil:'domcontentloaded',timeout:20_000});recent=await page.locator('#weeklytable tbody tr').evaluateAll(els=>els.map((el:any,index:number)=>{const c=[...el.querySelectorAll('td')].map((x:any)=>x.textContent.trim()),track=c[2]||'',cut=track.indexOf(' - '),artist=cut>0?track.slice(0,cut).trim():'YouTube Japan',title=cut>0?track.slice(cut+3).trim():track.trim(),weeks=Number(c[3])||0,movement=c[1]||'';return {rank:Number(c[0])||index+1,rank_change:movement,is_new:movement.toUpperCase()==='NEW'||weeks===1,title,artist,weeks,peak:Number(c[4])||null,streams:c[6]||'',streams_change:c[7]||'',url:`https://www.youtube.com/results?search_query=${encodeURIComponent(track)}`,youtube_music_url:`https://music.youtube.com/search?q=${encodeURIComponent(`${title} ${artist}`)}`,source:'youtube_japan_recent',source_label:'YouTube Japan Weekly · 8 周内'}}).filter((x:any)=>x.title&&x.weeks>0&&x.weeks<=8).slice(0,30));if(!recent.length)throw new Error('近期榜无 8 周内歌曲');sources.youtube_japan_recent={label:'YouTube Japan Weekly via Kworb',ok:true,count:recent.length,fresh_count:recent.length,checked_at:now(),last_success_at:now()}}catch(e){recent=(old.recent_chart||old.recent_songs||[]).filter((x:any)=>Number(x.weeks||99)<=8).slice(0,30);sources.youtube_japan_recent={label:'YouTube Japan Weekly via Kworb',ok:false,count:recent.length,fresh_count:0,checked_at:now(),last_success_at:old.sources?.youtube_japan_recent?.last_success_at||null,error:String(e),fallback:true}}finally{await closeFast(page)}
    recent=mergeSongs(recent,[old.recent_chart||[],old.weekly_chart||[]]);
    const unresolved=[...recent,...weekly].filter(song=>!song.artwork).slice(0,12);
    for(const song of unresolved)if(!song.artwork)song.artwork=await lookupCover(song.title,song.artist);
    const releases=old.new_releases?.length?old.new_releases:(old.recent_songs||[]);
    sources.apple_music_weekly_new={label:'Apple Music Japan · 本周新曲',ok:false,count:releases.length,fresh_count:0,checked_at:now(),last_success_at:old.sources?.apple_music_weekly_new?.last_success_at||null,fallback:releases.length>0,stale:true,error:'Cloudflare 本轮未重新抓取 Apple Music；保留旧歌曲但不标记为今日新数据'};
    sources.youtube_japan_recent={...(sources.youtube_japan_recent||{}),coverCount:recent.filter((x:any)=>x.artwork).length};
    return {...old,generated_at:now(),chart_date:new Date().toISOString().slice(0,10),recent_chart:recent,recent_songs:releases,new_releases:releases,weekly_chart:weekly,sources};
  };
  const result=sharedBrowser?await scrape(sharedBrowser):await withBrowser(env,scrape);
  if(!result.recent_chart?.length&&!result.weekly_chart?.length)throw new Error('音乐榜单抓取失败');await putData(env,'music.json',{...result,refresh_source:source});return {recent:result.recent_chart.length,weekly:result.weekly_chart.length,sources:result.sources};
}

async function refreshGames(env:Env,gameCommit?:string){
  const cachedRaw=await env.PT_UNIVERSE_DATA.get('data/game-releases.json');
  const cached=safeJson<any>(cachedRaw,{items:{mobile:[],pc:[],console:[]},sources:{}});
  let current=cached,imported=false,remoteError='';
  if(!gameCommit)try{
    const vps=await readVpsGameSnapshot(env);
    const stamp=Date.parse(vps.generated_at),old=Date.parse(current.generated_at||'');
    const count=['mobile','pc','console'].reduce((n,k)=>n+(vps.items[k]?.length||0),0);
    if(count&&Number.isFinite(stamp)&&stamp<=Date.now()+300000&&(!Number.isFinite(old)||stamp>old)){current=vps;await putData(env,'game-releases.json',vps);imported=true;}
  }catch(e){console.warn('vps_game_feed_unavailable',String(e));}
  try{
    const gameUrl=gameCommit?`https://raw.githubusercontent.com/XiminHu66/PT-Universe/${gameCommit}/apps/tsugi-checker/data/game-releases.json`:`${RAW}game-releases.json?refresh=${Date.now()}`;
    let remote:any=null;
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await timedFetch(gameUrl,{headers:{'user-agent':'PT-Universe/1.0','accept':'application/json','cache-control':'no-cache'}},15_000);
        if(!response.ok)throw new Error(`GitHub raw ${response.status}`);
        remote=await response.json<any>();break;
      }catch(e){if(attempt===2)throw e;await new Promise(resolve=>setTimeout(resolve,2_000))}
    }
    const items=remote.items||{},total=['mobile','pc','console'].reduce((sum,key)=>sum+(Array.isArray(items[key])?items[key].length:0),0);
    if(!remote.generated_at||!total)throw new Error('GitHub 游戏快照无效或为空');
    const remoteGenerated=Date.parse(remote.generated_at),cachedGenerated=Date.parse(current.generated_at||'');
    if(Number.isFinite(remoteGenerated)&&(!Number.isFinite(cachedGenerated)||remoteGenerated>cachedGenerated||(remoteGenerated===cachedGenerated&&!!gameCommit&&current.import_commit_sha!==gameCommit))){
      current=gameCommit?{...remote,import_commit_sha:gameCommit}:remote;await putData(env,'game-releases.json',current);imported=true;
    }
  }catch(e){remoteError=String(e);console.warn('game_snapshot_import_failed',{error:remoteError})}
  const items=current.items||{},counts={mobile:(items.mobile||[]).length,pc:(items.pc||[]).length,console:(items.console||[]).length};
  if(!counts.mobile&&!counts.pc&&!counts.console)throw new Error(remoteError||'游戏快照不可用');
  return {...counts,generatedAt:current.generated_at||null,imported,pipeline:current.refresh_source?.startsWith('vps:')?'VPS game snapshot · 08:31 Pacific':'GitHub daily games · 08:31 Pacific',qf:'paused',sources:current.sources||{},remoteError:remoteError||undefined};
}

async function runRefresh(env:Env,scope:RefreshScope,source:RefreshOrigin='manual',gameCommit?:string){
  const result:Json={};
  if(scope==='all'){
    // Games are independent and must not inherit browser/detail quota failures.
    if(source!=='scheduled:08:31')try{result.games=await refreshGames(env)}catch(e){result.games={error:String(e)}}
    await withBrowser(env,async browser=>{
      try{result.sites=await refreshSites(env,browser,source)}catch(e){result.sites={error:String(e)}}
      try{result.music=await refreshMusic(env,browser,source)}catch(e){result.music={error:String(e)}}
    });
  }else if(scope==='sites')result.sites=await refreshSites(env,undefined,source);
  else if(scope==='music')result.music=await refreshMusic(env,undefined,source);
  else if(scope==='games')result.games=await refreshGames(env,gameCommit);
  const state={generated_at:now(),scope,refresh_source:source,result};await putData(env,'state.json',state);return result;
}

const pacificRefreshFormatter=new Intl.DateTimeFormat('en-US',{
  timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'
});
function pacificRefreshTime(instant:Date){
  const parts=pacificRefreshFormatter.formatToParts(instant);
  const get=(key:string)=>parts.find(x=>x.type===key)?.value||'';
  return {day:`${get('year')}-${get('month')}-${get('day')}`,hour:Number(get('hour')),minute:Number(get('minute'))};
}
function samePacificDay(stamp:string){return Number.isFinite(Date.parse(stamp))&&pacificRefreshTime(new Date(stamp)).day===pacificRefreshTime(new Date()).day}
function insideScheduledWindow(instant:Date){
  const {hour,minute}=pacificRefreshTime(instant);
  return hour===8&&minute>=31;
}
function scheduledRefreshSlot(due:Date,cron:string){
  const {day,hour,minute}=pacificRefreshTime(due);
  if(hour!==8)return null;
  if(minute===31&&cron==='31 15,16 * * *')return {day,kind:'primary'} as const;
  if(minute===45&&cron==='*/15 * * * *')return {day,kind:'recovery'} as const;
  return null;
}
function freshPacificMorning(stamp:string,day:string){
  const ms=Date.parse(stamp||'');
  if(!Number.isFinite(ms)||ms>Date.now()+300_000)return false;
  const local=pacificRefreshTime(new Date(ms));
  return local.day===day&&local.hour>=8;
}
function siteSourceFresh(snapshot:any,id:string,day:string){
  const source=snapshot?.sources?.[id];
  return source?.ok===true&&!source.fallback&&!source.discovery_error
    &&Number(source.verifiedChapterCount)>0&&freshPacificMorning(source.checked_at,day)
    &&Array.isArray(snapshot?.items)&&snapshot.items.some((item:any)=>item.source===id);
}
function musicSnapshotFresh(snapshot:any,day:string){
  if(!freshPacificMorning(snapshot?.generated_at,day))return false;
  return ([['billboard_japan','weekly_chart'],['youtube_japan_recent','recent_chart']] as const).every(([id,key])=>{
    const source=snapshot?.sources?.[id],rows=snapshot?.[key];
    return Array.isArray(rows)&&rows.length>0&&source?.ok===true&&!source.fallback&&!source.degraded
      &&Number(source.fresh_count)>0
      &&freshPacificMorning(source.checked_at,day)
      &&freshPacificMorning(source.last_success_at,day);
  });
}
async function syncMorningGameSnapshot(env:Env,day:string){
  if(!insideScheduledWindow(new Date())||pacificRefreshTime(new Date()).day!==day)return;
  const cached=safeJson<{generated_at?:string}>(await env.PT_UNIVERSE_DATA.get('data/game-releases.json'),{});
  if(freshPacificMorning(cached.generated_at||'',day))return;
  await refreshGames(env);
}
async function scheduleTsugiRefresh(env:Env,due:Date,slot:NonNullable<ReturnType<typeof scheduledRefreshSlot>>){
  const started=new Date(),source:RefreshOrigin='scheduled:08:31';
  console.log('tsugi_schedule_received',{slot:slot.kind,due:due.toISOString(),started:started.toISOString()});
  if(!insideScheduledWindow(started)||pacificRefreshTime(started).day!==slot.day){
    console.warn('tsugi_schedule_outside_window',{slot:slot.kind,day:slot.day});
    return;
  }
  await env.DB.prepare("UPDATE refresh_runs SET status='failed',completed_at=?,error='Refresh session exceeded six minutes and was reclaimed' WHERE scope IN ('all','sites','music') AND status IN ('queued','running') AND (started_at IS NULL OR datetime(started_at)<datetime('now','-6 minutes'))").bind(now()).run();
  const [sites,music]=await Promise.all(['site-updates.json','music.json'].map(async name=>safeJson<any>(await env.PT_UNIVERSE_DATA.get('data/'+name),{})));
  const scopes:ScheduledRefreshScope[]=[];
  if(!['manhuagui','linovelib','copymanga'].every(id=>siteSourceFresh(sites,id,slot.day)))scopes.push('sites');
  if(!musicSnapshotFresh(music,slot.day))scopes.push('music');
  if(!scopes.length){console.log('tsugi_schedule_already_fresh',{slot:slot.kind,day:slot.day});return;}
  if(slot.kind==='recovery'&&(await refreshBudget(env)).remainingRefreshes<1){
    console.warn('tsugi_recovery_browser_budget',{day:slot.day,scopes});return;
  }
  const enqueued=await Promise.allSettled(scopes.map(async scope=>{
    const requestId=`tsugi-${slot.day}-${slot.kind}-${scope}`;
    const row=await env.DB.prepare(`INSERT OR IGNORE INTO refresh_runs(request_id,scope,source,status,started_at)
      SELECT ?,?,?, 'queued',? WHERE NOT EXISTS (
        SELECT 1 FROM refresh_runs WHERE scope IN ('all',?) AND status IN ('queued','running')
      )`).bind(requestId,scope,source,now(),scope).run();
    if(!row.meta.changes)return;
    try{await env.REFRESH_QUEUE.send({requestId,scope,source} satisfies RefreshMessage);}
    catch(e){
      await env.DB.prepare("UPDATE refresh_runs SET status='failed',completed_at=?,error=? WHERE request_id=? AND status='queued'")
        .bind(now(),String(e),requestId).run();
      throw e;
    }
  }));
  for(const [i,result] of enqueued.entries())if(result.status==='rejected'){
    console.error('tsugi_schedule_enqueue_failed',{scope:scopes[i],slot:slot.kind,error:String(result.reason)});
  }
  if(enqueued.some(result=>result.status==='rejected'))throw new Error('Tsugi scheduled enqueue failed');
}
function refreshQuality(result:Json){
  const issues:string[]=[];
  for(const group of ['sites','music']){
    if((result[group] as any)?.error)issues.push(group+': '+(result[group] as any).error);
    const sources=(result[group] as any)?.sources||{};
    for(const [id,state] of Object.entries<any>(sources))if(!state.ok||state.fallback||state.degraded)issues.push(`${id}: ${state.error||state.discovery_error||'部分章节待核实'}`);
  }
  const games=result.games as any;
  if(games?.error)issues.push('games: '+games.error);
  if(games?.remoteError)issues.push('games: '+games.remoteError);
  for(const [id,state] of Object.entries<any>(games?.sources||{}))if(!state.ok||state.fallback)issues.push(`${id}: ${state.error||'游戏来源抓取失败'}`);
  if(games?.generatedAt&&!samePacificDay(games.generatedAt))issues.push('games: 今日游戏快照尚未同步');
  return {ok:issues.length===0,issues};
}
async function status(env:Env){
  await env.DB.prepare("UPDATE refresh_runs SET status='failed',completed_at=?,error='Refresh session exceeded six minutes and was reclaimed' WHERE status='running' AND datetime(started_at) < datetime('now','-6 minutes')").bind(now()).run();
  const rows=await env.DB.prepare('SELECT request_id,scope,source,status,started_at,completed_at,duration_ms,error,result_json FROM refresh_runs ORDER BY rowid DESC LIMIT 20').all();
  const files:Json[]=[];for(const name of DATA_FILES){const entry=await env.PT_UNIVERSE_DATA.getWithMetadata<{updatedAt?:string}>(`data/${name}`),updatedAt=entry.metadata?.updatedAt||'',updatedMs=Date.parse(updatedAt),ageHours=Number.isFinite(updatedMs)?Math.round((Date.now()-updatedMs)/360_000)/10:null;files.push({name,available:entry.value!==null,metadata:entry.metadata,ageHours,browserBacked:BROWSER_DATA_FILES.has(name),fallbackDue:WATCHDOG_DATA_FILES.has(name)&&(ageHours===null||ageHours>20)})}
  return {service:'pt-universe-api',time:now(),files,runs:rows.results,refreshBudget:await refreshBudget(env)};
}

export default {
  async fetch(request:Request,env:Env,ctx?:ExecutionContext):Promise<Response>{
    const url=new URL(request.url);
    if(url.pathname==='/api/super-daily'||url.pathname==='/api/super-daily/refresh')return dailyRoute(request,env,verifyBackendSession);
    if(url.pathname.startsWith('/api/deal-radar/promo/'))return dealPromotionRoute(request,url,env);
    if(url.pathname.startsWith('/api/deal-radar/'))return dealRadarRoute(request,url,env);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(request)});
    const track=(kind:'sync'|'shared-ai'):typeof authenticate=>async(r,e,id)=>{
      const valid=await authenticate(r,e,id);
      if(valid)ctx?.waitUntil(recordUsageAccount(e.DB,id,kind).catch(()=>{}));
      return valid;
    };
    try{
      if(url.pathname==='/api/health')return reply(request,{ok:true,time:now(),storage:'KV + D1',rssOrbit:'external',refresh_revision:SITE_REFRESH_REVISION});
      if(url.pathname==='/api/usage/tool')return new Response(null,{status:await toolVisit(request,env),headers:{...cors(request),'cache-control':'no-store'}});
      if(url.pathname==='/api/usage/visit')return new Response(null,{status:await usageVisit(request,env),headers:{...cors(request),'cache-control':'no-store'}});
      const aiAuth=track('shared-ai');
      const checkAI=await checkAiRoute(request,env,aiAuth);if(checkAI)return reply(request,checkAI.body,checkAI.status);
      const hub=await contentHubRoute(request,env);if(hub)return reply(request,hub.body,hub.status||200);
      if(url.pathname==='/api/status')return reply(request,await status(env));
      if(url.pathname==='/api/refresh/browser-status')return reply(request,await browserPlatformStatus(env));
      if(url.pathname==='/api/refresh/budget'&&request.method==='GET')return reply(request,await refreshBudget(env));
      if(url.pathname==='/api/analytics'&&request.method==='POST'){
        const body=await request.json<{path?:string}>();const path=String(body.path||'').slice(0,180);
        if(!path.startsWith('/PT-Universe'))return error(request,'无效路径');
        const day=new Date().toISOString().slice(0,10);
        await env.DB.prepare('INSERT INTO analytics_daily(day,path,views) VALUES(?,?,1) ON CONFLICT(day,path) DO UPDATE SET views=views+1').bind(day,path).run();
        return new Response(null,{status:204,headers:cors(request)});
      }
      const dealLab=await dealLabRoute(request,env);if(dealLab){const headers=new Headers(dealLab.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(dealLab.body,{status:dealLab.status,headers})}
      if(url.pathname.startsWith('/api/phone/')){const result=await phoneRoute(request,env,url,(digest:string,overdue:boolean)=>{
        const task=(async()=>{
          if(overdue)await pollPhone(env,Date.now(),()=>readResourceBrowser(env.BROWSER));
          await repairPersonal(env,digest,Date.now());
        })().catch(()=>null);
        ctx?.waitUntil(task);
        return task;
      });const headers=new Headers(result.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(result.body,{status:result.status,headers})}
      const monitor=await monitorRoute(request,env);if(monitor){const headers=new Headers(monitor.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(monitor.body,{status:monitor.status,headers})}
      const resources=await resourcesRoute(request,env,undefined,()=>readResourceBrowser(env.BROWSER));if(resources){const headers=new Headers(resources.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(resources.body,{status:resources.status,headers})}
      const vps=await vpsRoute(request,env);if(vps){const headers=new Headers(vps.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(vps.body,{status:vps.status,headers})}
      const knowledge=await knowledgeRoute(request,env);if(knowledge){const headers=new Headers(knowledge.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(knowledge.body,{status:knowledge.status,headers})}
      const chat=await anythingLLMRoute(request,env,authenticate);if(chat){const headers=new Headers(chat.headers);for(const [key,value] of Object.entries(cors(request)))headers.set(key,value);return new Response(chat.body,{status:chat.status,headers})}
      const muse=await museRoute(request,env,authenticate);if(muse)return reply(request,muse.body,muse.status||200);
      const investment=await investmentRoute(request,env);if(investment)return reply(request,investment.body,investment.status||200);
      const decision=await decisionRoute(request,env,authenticate);if(decision)return reply(request,decision.body,decision.status||200);
      const media=await mediaRoute(request,env);if(media)return media instanceof Response?media:reply(request,media);
      const demand=await onDemandRoute(request,env);if(demand)return reply(request,demand.body,demand.status);
      const research=await researchRoute(request,env);if(research)return reply(request,research);
      const foodRecipes=await foodRecipesRoute(request,env,url.pathname.endsWith('/recognize-recipe')?aiAuth:authenticate);if(foodRecipes)return reply(request,foodRecipes.body,foodRecipes.status);
      const lifeAi=await lifeAiRoute(request,env,aiAuth);if(lifeAi)return reply(request,lifeAi.body,lifeAi.status);
      const gemini=await geminiProbeRoute(request,env);if(gemini)return reply(request,gemini.body,gemini.status);
      const ai=await researchAIRoute(request,env,authenticate);if(ai)return reply(request,ai.body,ai.status);
      const workbench=await workbenchRoute(request);if(workbench)return reply(request,workbench);
      const sync=await syncRoute(request,env,url,track('sync'));if(sync)return sync;
      const proxy=await proxyRoute(request,url);if(proxy)return proxy;
      const data=url.pathname.match(/^\/api\/data\/([^/]+\.json)$/);
      if(data&&DATA_FILES.includes(data[1]))return new Response(await getData(env,data[1]),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public,max-age=300,stale-while-revalidate=86400',...cors(request)}});
      const refresh=url.pathname.match(/^\/api\/refresh\/(all|sites|music|games)$/);
      if(refresh&&request.method==='POST'){
        const gameCommit=url.searchParams.get('commit');
        if(url.searchParams.has('commit')&&(refresh[1]!=='games'||!gameCommit||!/^[a-f0-9]{40}$/.test(gameCommit)))return error(request,'Invalid game commit',400);
        return enqueue(request,env,refresh[1] as RefreshScope,'manual',gameCommit||undefined);
      }
      const run=url.pathname.match(/^\/api\/refresh\/status\/([\w-]+)$/);
      if(run){const row=await env.DB.prepare('SELECT * FROM refresh_runs WHERE request_id=?').bind(run[1]).first();return row?reply(request,row):error(request,'刷新任务不存在',404)}
      return error(request,'Not found',404);
    }catch(e){console.error('request_failed',{path:url.pathname,error:String(e)});return error(request,e instanceof Error?e.message:String(e),500)}
  },
  async scheduled(_controller:ScheduledController,env:Env,ctx:ExecutionContext){
    if(_controller.cron===dailySchedule){
      ctx.waitUntil(dailyTick(env,_controller.scheduledTime,{
        orbit:()=>readDailyOrbit(env),deals:async()=>publicDealBoard(await readVpsDealBoard(env))
      }));
      return;
    }
    if(_controller.cron==='7,22,37,52 * * * *'){
      ctx.waitUntil(pollPhone(env,_controller.scheduledTime,()=>readResourceBrowser(env.BROWSER)));
      return;
    }
    if(_controller.cron==='*/15 * * * *'){ctx.waitUntil(decisionTick(env));ctx.waitUntil(hubTick(env));}
    const due=new Date(_controller.scheduledTime),slot=scheduledRefreshSlot(due,_controller.cron);
    if(!slot)return;
    if(slot.kind==='primary')ctx.waitUntil(pruneUsage(env.DB,due).catch(()=>{}));
    if(slot.kind==='recovery')ctx.waitUntil(syncMorningGameSnapshot(env,slot.day).catch(e=>console.warn('tsugi_game_sync_failed',{day:slot.day,error:String(e)})));
    ctx.waitUntil(scheduleTsugiRefresh(env,due,slot).catch(e=>{
      console.error('tsugi_schedule_failed',{slot:slot.kind,day:slot.day,error:String(e)});throw e;
    }));
  },
  async queue(batch:MessageBatch<RefreshMessage>,env:Env){
    for(const message of batch.messages){const {requestId,scope,limitKeys=[],gameCommit}=message.body,start=Date.now(),deadline=scope==='all'?225_000:scope==='games'?150_000:scope==='sites'?210_000:scope==='music'?75_000:60_000;try{
      if(message.body.source==='scheduled:08:31'&&!insideScheduledWindow(new Date(start))){
        await env.DB.prepare("UPDATE refresh_runs SET status=?,completed_at=?,result_json=? WHERE request_id=? AND status='queued'")
          .bind('skipped',now(),JSON.stringify({reason:'queue_outside_08_31_window'}),requestId).run();
        message.ack();continue;
      }
      const scheduled=message.body.source==='scheduled:08:31';
      const claim=await env.DB.prepare(`UPDATE refresh_runs SET status='running',started_at=? WHERE request_id=?${scheduled?" AND status='queued'":''}`).bind(now(),requestId).run();
      if(scheduled&&!claim.meta.changes){message.ack();continue;}
      const result=await withDeadline(runRefresh(env,scope,message.body.source,gameCommit),deadline,`${scope} 刷新`);await env.DB.prepare('UPDATE refresh_runs SET status=?,completed_at=?,duration_ms=?,result_json=? WHERE request_id=?').bind(refreshQuality(result).ok?'success':'partial',now(),Date.now()-start,JSON.stringify({...result,quality:refreshQuality(result)}),requestId).run();console.log('refresh_completed',{requestId,scope,quality:refreshQuality(result)});message.ack()}catch(e){console.error('refresh_failed',{requestId,scope,error:String(e)});await env.DB.prepare('UPDATE refresh_runs SET status=?,completed_at=?,duration_ms=?,error=? WHERE request_id=?').bind('failed',now(),Date.now()-start,String(e),requestId).run();for(const key of limitKeys)await env.DB.prepare('DELETE FROM refresh_limits WHERE limit_key=?').bind(key).run();message.ack()}}
  }
} satisfies ExportedHandler<Env,RefreshMessage>;
