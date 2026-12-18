// The phone producer has already measured these counters. Never use its on-demand claim endpoint here.
export const PUBLISHED_WINDOW=15*60*1000;
const RAW=new Set(['cf-requests','cf-kv-read','cf-kv-write','cf-kv-delete','cf-kv-list','cf-d1-read','cf-d1-write','cf-browser']);
const PERCENT=new Set(['gh-compute-usage','gh-cache']);
const HEALTH={
 cloudflare:['cloudflare',['cf-requests','cf-kv-read','cf-kv-write','cf-kv-delete','cf-kv-list','cf-d1-read','cf-d1-write'],'Workers、KV、D1 写入与读取计数；不含存储和所有其他数据集。'],
 billing:['github-billing',['gh-compute-usage'],'本月计算额度占比；账单和运行分钟保留原采样。'],
 storage:['github-storage',['gh-cache'],'单仓库最大缓存的采样占比；产物与逐仓库明细保留原采样。'],
 browser:['browser',['cf-browser'],'最近结束的 Browser 会话时长下限。']
};
const validAt=(t,now)=>Number.isSafeInteger(t)&&t>0&&t<=now+60000;
const validUsed=n=>Number.isFinite(n)&&n>=0;

export function parsePublishedStatus(packet,now=Date.now()){
 const live=packet?.live;if(!validAt(live?.at,now))return null;
 const lower=new Set(Array.isArray(live.lower)?live.lower:[]),rows={};
 for(const id of RAW){
  const r=live.usage?.[id],at=Date.parse(r?.at);
  if(validAt(at,now)&&validUsed(r.used))rows[id]={used:r.used,at,lowerBound:lower.has(id)};
 }
 for(const id of PERCENT){
  const n=live.values?.[id],at=live.times?.[id];
  if(validAt(at,now)&&validUsed(n)&&n<=100)rows[id]={percent:n,at,lowerBound:lower.has(id)||n===100};
 }
 const health={};
 for(const key of Object.keys(HEALTH)){
  const h=live.health?.[key];
  if(validAt(h?.at,now)&&['ok','partial','unavailable','needs_authorization','authorization_required','rate_limited','response_too_large'].includes(h.state))health[key]={at:h.at,state:h.state};
 }
 return {publishedAt:live.at,expiresAt:validUsed(packet.expires)?packet.expires:0,rows,health};
}

export function mergePublishedQuotas(quotas,snapshot,now=Date.now()){
 return quotas.map(q=>{
  if(!RAW.has(q.id)&&!PERCENT.has(q.id))return q;
  const r=snapshot?.rows?.[q.id],prior=Date.parse(q.observedAt);
  if(!validAt(r?.at,now)||(Number.isFinite(prior)&&prior>=r.at&&validUsed(q.used)))return q;
  const used=RAW.has(q.id)?r.used:Number.isFinite(q.limit)&&q.limit>0&&validUsed(r.percent)&&r.percent<=100?r.percent*q.limit/100:null;
  if(!validUsed(used))return q;
  return {...q,used,observedAt:new Date(r.at).toISOString(),lowerBound:r.lowerBound===true,coveragePartial:false,source:'已发布后台快照 · 不触发重新采样'};
 });
}

export function mergePublishedHealth(current,snapshot,now=Date.now()){
 const next={...current};
 for(const [key,[provider,ids,coverage]] of Object.entries(HEALTH)){
  const h=snapshot?.health?.[key],previous=next[provider],checked=Date.parse(previous?.checkedAt);
  if(!validAt(h?.at,now)||(Number.isFinite(checked)&&checked>=h.at))continue;
  const observed=ids.map(id=>snapshot.rows?.[id]?.at).filter(at=>validAt(at,now));
  const good=['ok','partial'].includes(h.state),needs=['needs_authorization','authorization_required'].includes(h.state);
  next[provider]={...previous,provider,coverage:'后台快照：'+coverage,
    state:needs?'needs_authorization':good&&observed.length?'partial':observed.length?'last_good':'unavailable',
    checkedAt:new Date(h.at).toISOString(),observedAt:observed.length?new Date(Math.min(...observed)).toISOString():previous?.observedAt};
 }
 return next;
}
