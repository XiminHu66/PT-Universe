import {H,plain,safe,day,inWindow,classify} from '../../../apps/super-daily/horizon.mjs'
const BASE='https://ximinhu66.github.io/PT-Universe/apps/'
const userAgent='PTUniverse-SuperDaily/1.0 (+https://github.com/XiminHu66/PT-Universe)'
export const names={
 orbit:'RSS Orbit · TrendRadar',deals:'Deal Radar',world:'BBC World / NPR',finance:'CNBC / Federal Reserve',games:'巴哈姆特 / 4Gamers',us:'X 趋势 · 美国',jp:'X 趋势 · 日本',
 github:'GitHub 新项目',tools:'HN 新工具',nas:'HN 自部署',gear:'硬件与外设',reviews:'消费口碑',papers:'arXiv / Hugging Face',trends:'Google Trends',bili:'Bilibili',events:'Weekend Atlas',ideas:'产品痛点',jobs:'AI 职位',youtube:'YouTube 评论',community:'社区讨论',posts:'X 关键词',media:'少数派 / T客邦',cn:'联合早报 / 国际',wall:'华尔街见闻',ghtrend:'GitHub Trending'
}
const link=(url,base)=>{try{return url?safe(new URL(url,base).href):''}catch{return ''}}
function stamp(s){
 if(typeof s==='number')return s<1e11?s*1000:s
 return Date.parse(s)
}
const row=(section,source,title,url,date,summary='',extra={})=>({section,source:plain(source,65),title:plain(title,180),url:safe(url),time:stamp(date),summary:plain(summary,340),...extra})
export async function request(url,{json=false,timeout=14000,body,headers={},max=900000,redirect='follow'}={}){
 const r=await fetch(url,{signal:AbortSignal.timeout(timeout),headers:{'User-Agent':userAgent,...headers},redirect,method:body?'POST':'GET',body})
 if(!r.ok){await r.body?.cancel();throw Error('HTTP '+r.status)}
 if(Number(r.headers.get('content-length'))>max){await r.body?.cancel();throw Error('响应超限')}
 const reader=r.body.getReader(),decoder=new TextDecoder()
 let size=0,s=''
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length
  if(size>max){await reader.cancel();throw Error('响应超限')}
  s+=decoder.decode(value,{stream:true})
 }
 s+=decoder.decode()
 return json?JSON.parse(s):s
}
const getJSON=url=>request(url,{json:true})
export function parseRSS(s,section,source,topic){
 const entries=s.match(/<(?:item|entry)\b[^>]*>[\s\S]*?<\/(?:item|entry)>/gi)||[]
 return entries.slice(0,45).map(x=>{
  const attr=t=>(x.match(new RegExp('<'+t+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+t+'>','i'))?.[1]||'').trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1')
  const u=attr('link')||x.match(/<link\b[^>]*\bhref=["']([^"']+)/i)?.[1]||''
  const title=plain(attr('title'))
  return row(section,source,title,u.replaceAll('&amp;','&'),attr('pubDate')||attr('published')||attr('dc:date'),attr('description')||attr('summary'),{topic})
 })
}
const feeds={
 world:[2,['BBC World','https://feeds.bbci.co.uk/news/world/rss.xml'],['NPR World','https://feeds.npr.org/1004/rss.xml']],
 cn:[2,['联合早报','https://plink.anyfeeder.com/zaobao/realtime/world'],['BBC 中文','https://rss-orbit-proxy.summer07-nanjolno.workers.dev/feed/bbc-zh']],
 finance:[3,['CNBC','https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664'],['Federal Reserve','https://www.federalreserve.gov/feeds/press_all.xml']],
 games:[4,['巴哈姆特','https://gnn.gamer.com.tw/rss.xml'],['4Gamers','https://www.4gamers.com.tw/rss/latest-news']],
 gear:[9,['The Verge','https://www.theverge.com/rss/gadgets/index.xml'],["Tom’s Hardware",'https://www.tomshardware.com/feeds/all']],
 media:[1,['少数派','https://rss-orbit-proxy.summer07-nanjolno.workers.dev/feed/sspai'],['T客邦','https://rss-orbit-proxy.summer07-nanjolno.workers.dev/feed/techbang']],
 wall:[3,['华尔街见闻','https://rss-orbit-proxy.summer07-nanjolno.workers.dev/feed/wallstreetcn']],
 trends:[9,['Google Trends · US','https://trends.google.com/trending/rss?geo=US'],['Google Trends · JP','https://trends.google.com/trending/rss?geo=JP']]
}
export function orbitRows(data,now){
 if(!data?.items?.length)throw Error('无快照')
 const map=new Map(),out=[],sources=new Map((data.sources||[]).map(x=>[x.id,x]))
 for(const x of data.items){
  const meta=sources.get(x.source_id)
  if((meta?.kind||x.kind)!=='rss'||!x.published_at||meta?.status==='error')continue
  const n=map.get(x.source_id)||0
  if(n>=4)continue
  const y=row(classify(x.title),meta?.name||x.source,x.title,x.url,x.published_at,x.summary)
  if(!inWindow(y,now))continue
  out.push(y);map.set(x.source_id,n+1)
  if(out.length>=44)break
 }
 return out
}
export function trendRows(html,region,now){
 const chart=html.match(/<h3\b[^>]*data-timestamp=["'](\d{10,13}(?:\.\d+)?)["'][^>]*>[^<]*<\/h3>\s*<ol\b[^>]*>([\s\S]*?)<\/ol>/i)
 const time=chart?stamp(Number(chart[1])):Date.parse(html.match(/<time[^>]+datetime=["']([^"']+)/i)?.[1])
 const list=chart?.[2]||html.match(/<ol\b[^>]*>([\s\S]*?)<\/ol>/i)?.[1]||''
 if(!Number.isFinite(time)||now-time>6*H||time>now+60000)throw Error('榜单时间未核实')
 return (list.match(/<li\b[\s\S]*?<\/li>/gi)||[]).slice(0,10).flatMap((li,i)=>{
  const title=plain(li.match(/<a\b[^>]*>([\s\S]*?)<\/a>/i)?.[1])
  return title?[row(5,'Trends24 · '+region,title,'https://x.com/search?q='+encodeURIComponent(title),time,'第三方趋势快照，排名按来源顺序。',{region,rank:i+1,snapshot:true})]:[]
 })
}
// Alternative chart publishes ordering, not exact tweet timestamps.
// Only the capture time is known. Never report this as a tweet or its cause.
export function publicChart(html,region,now){
 const table=html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i)?.[1]||''
 const country=region==='美国'?'united-states':'japan'
 const items=[]
 for(const line of table.match(/<tr\b[\s\S]*?<\/tr>/gi)||[]){
  const rank=Number(line.match(/<th\b[^>]*class="pos"[^>]*>(\d+)<\/th>/)?.[1])
  const a=line.match(/<td\b[^>]*class="main"[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/i)
  if(!a||!a[1].startsWith('/'+country+'/trend/')||rank!==items.length+1)break
  const title=plain(a[2])
  if(!title)break
  items.push(row(5,'GetDayTrends · '+region,title,'https://x.com/search?q='+encodeURIComponent(title),now,'第三方榜单，时间为抓取时间。来源未标注原始发布时间，热度原因待核实。',{region,rank,snapshot:true,discussion:'https://getdaytrends.com'+a[1]}))
  if(items.length===10)break
 }
 return items
}
const terms=['OpenAI Codex','Agent RAG','NVIDIA HBM','self hosted NAS','Steam Deck','新作 アニメ','AI 开源','Claude Code']
export const freeTools=new Set(['treg.x.search.posts:free','treg.reddit.search.posts:free','treg.bilibili.search.videos:free','treg.youtube.video.comments:free','treg.amazon.product.reviews:free','harvestapi.linkedin.search.jobs:free'])
async function treg(env,id,data,now){
 if(!env.TREG_TOKEN)throw Error('未配置 Treg')
 if(!freeTools.has(id))throw Error('非免费接口')
 const d=new Date(now).toISOString().slice(0,10)
 const key='treg:'+id+':'+Math.floor(now/300000)
 const claim=await env.DB.prepare("INSERT OR IGNORE INTO sd_calls(k,d,t,kind) SELECT ?,?,?,'treg' WHERE (SELECT count(*) FROM sd_calls WHERE d=? AND kind='treg')<72 AND (SELECT count(*) FROM sd_calls WHERE kind='treg' AND t>?)<20 AND (SELECT count(*) FROM sd_calls WHERE d=? AND k LIKE ?)<24").bind(key,d,now,d,now-H,d,'treg:'+id+':%').run()
 if(!claim.meta.changes)throw Error('免费调用保护')
 const query=id.startsWith('harvestapi.')?'?'+new URLSearchParams(data):''
 const j=await request('https://treg.to/call/'+id+query,{body:query?undefined:JSON.stringify(data),json:true,redirect:'manual',headers:{'X-Treg-Token':env.TREG_TOKEN,'Content-Type':'application/json'}})
 return j.data||j
}
const q={tools:'Show HN AI',nas:'self hosted',ideas:'Ask HN frustrating',reviews:'hardware review',community:'agents',jobs:'hiring AI'}
async function hackers(id,topic,now){
 const search=id==='ideas'?'Ask HN':q[id]
 const j=await getJSON('https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=22&query='+encodeURIComponent(search)+'&numericFilters=created_at_i%3E'+Math.floor((now-72*H)/1000))
 return j.hits.filter(x=>id!=='jobs'||/hiring|jobs?|engineer/i.test(x.title)).map(x=>row(9,'Hacker News',x.title,x.url||'https://news.ycombinator.com/item?id='+x.objectID,x.created_at,x.story_text,{topic,likes:x.points,discussion:'https://news.ycombinator.com/item?id='+x.objectID}))
}
export async function source(id,env,now,io){
 const topic=['github','tools','nas','gear','reviews','papers','trends','bili','events','ideas','jobs','youtube','community'].indexOf(id)
 if(id==='orbit')return orbitRows(await io.orbit(),now)
 if(id==='deals')return (await io.deals()).deals.map(x=>row(7,x.sourceName,x.title,x.url,x.publishedAt,'',{end:x.expiresAt||null}))
 if(feeds[id]){
  const [sec,...sources]=feeds[id]
  const results=await Promise.allSettled(sources.map(async ([s,u])=>{
   // Same-zone workers.dev subrequests can return 404 even for healthy Orbit feeds.
   const upstream={'少数派':'https://sspai.com/feed','T客邦':'https://feeds.feedburner.com/techbang','华尔街见闻':'https://dedicated.wallstreetcn.com/rss.xml','BBC 中文':'https://feeds.bbci.co.uk/zhongwen/simp/rss.xml'}
   let xml
   try{xml=await request(u)}catch(e){
    if(e.message!=='HTTP 404'||!Object.hasOwn(upstream,s))throw e
    xml=await request(upstream[s])
   }
   return parseRSS(xml,sec,s,topic<0?undefined:topic)
  }))
  const rows=results.flatMap(x=>x.status==='fulfilled'?x.value:[])
  if(!rows.length&&results[0].status==='rejected')throw results[0].reason
  return rows
 }
 if(id==='us'||id==='jp'){
  const country=id==='us'?'united-states':'japan',region=id==='us'?'美国':'日本'
  try{
   const items=publicChart(await request('https://getdaytrends.com/'+country+'/'),region,now)
   if(items.length)return items
  }catch{}
  return trendRows(await request('https://trends24.in/'+country+'/'),region,now)
 }
 if(id==='github'){
  const j=await getJSON('https://api.github.com/search/repositories?q=created:%3E'+day(now-72*H)+'+stars:%3E5&sort=stars&order=desc&per_page=18')
  return j.items.map(x=>row(8,'GitHub',x.full_name,x.html_url,x.created_at,x.description,{topic:0,likes:x.stargazers_count}))
 }
 if(id==='ghtrend'){
  const raw=await request('https://github.com/trending?since=daily')
  return (raw.match(/<article\b[\s\S]*?<\/article>/gi)||[]).slice(0,12).flatMap(a=>{
   const slug=a.match(/<h2\b[\s\S]*?href="\/([\w.-]+\/[\w.-]+)"/i)?.[1]
   return slug?[row(8,'GitHub Trending',slug,'https://github.com/'+slug,now,a.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1],{topic:0,snapshot:true})]:[]
  })
 }
 if(id==='papers'){
  try{const j=await getJSON('https://huggingface.co/api/daily_papers?limit=18')
   if(j.length)return j.map(x=>row(9,'Hugging Face Papers',x.title||x.paper.title,'https://arxiv.org/abs/'+x.paper.id,x.publishedAt||x.paper.publishedAt,x.summary||x.paper.summary,{topic,likes:x.paper.upvotes}))
  }catch{}
  return parseRSS(await request('https://export.arxiv.org/api/query?search_query=cat:cs.CL&sortBy=submittedDate&sortOrder=descending&max_results=14'),9,'arXiv',topic)
 }
 if(id==='events'){
  const j=await getJSON(BASE+'eastside-weekend/data/events.json')
  return j.events.filter(x=>x.start>=day(now)&&x.start<=day(now+7*24*H)).map(x=>row(9,x.city,x.title,x.url,j.updatedAt,[x.venue,x.cost,x.description].filter(Boolean).join(' · '),{topic,event:x.start}))
 }
 if(id==='posts'){
  const term=terms[Math.floor(now/(2*H))%terms.length]
  const j=await treg(env,'treg.x.search.posts:free',{q:term},now)
  return (j.posts||[]).map(x=>row(6,'X · '+term,x.text||x.full_text,x.url||x.link||(x.id?'https://x.com/i/status/'+x.id:''),x.created_at||x.createdAt,'',{likes:Number(x.likes||x.like_count||x.favorite_count||0)}))
 }
 if(id==='bili'){
  const url='https://api.bilibili.com/x/web-interface/search/type?search_type=video&order=pubdate&keyword='+encodeURIComponent('NAS 自部署')
  let arr=[]
  try{arr=(await getJSON(url)).data?.result||[]}catch{}
  if(!arr.length)arr=(await treg(env,'treg.bilibili.search.videos:free',{q:'NAS 自部署 AI'},now)).videos||[]
  return arr.map(x=>row(9,'Bilibili',x.title,x.bvid?'https://www.bilibili.com/video/'+x.bvid:x.url,x.pubdate||x.created_at,x.description,{topic}))
 }
 if(id==='youtube'){
  if(!env.TREG_TOKEN)throw Error('未配置 Treg')
  // Public Google Developers channel. Discover a real video ID; never invent comments.
  const s=await request('https://www.youtube.com/feeds/videos.xml?channel_id=UC_x5XG1OV2P6uZZ5FSM9Ttw')
  const video_id=s.match(/<yt:videoId>([\w-]{11})</)?.[1]
  if(!video_id)throw Error('无视频 ID')
  const j=await treg(env,'treg.youtube.video.comments:free',{video_id},now)
  return (j.comments||[]).map(x=>row(9,'YouTube',x.text||x.content,'https://www.youtube.com/watch?v='+video_id+'&lc='+encodeURIComponent(x.id||x.comment_id||''),x.created_at||x.published_at,'',{topic,likes:Number(x.likes||0)}))
 }
 if(id==='jobs'){
  try{
   const j=await getJSON('https://remoteok.com/api?tag=ai')
   const jobs=j.filter(x=>x.position&&/AI\b|ML\b|LLM|Data Scien|Machine Learning/i.test(x.position))
   if(jobs.length)return jobs.map(x=>row(9,'Remote OK',x.position+' · '+x.company,x.url,x.date,x.location,{topic}))
  }catch{}
 }
 if(id==='reviews'||id==='ideas'||id==='community'){
  if(id==='reviews'&&env.TREG_TOKEN&&/^[A-Z0-9]{10}$/.test(env.SD_ASIN||'')){
   const j=await treg(env,'treg.amazon.product.reviews:free',{asin:env.SD_ASIN},now)
   if(j.reviews?.length)return j.reviews.map(x=>row(9,'Amazon',x.title||x.text,'https://www.amazon.com/product-reviews/'+env.SD_ASIN+'?review='+encodeURIComponent(x.id||x.review_id||''),x.date||x.created_at,x.text||x.body,{topic}))
  }
  const sub={reviews:'hardware',ideas:'SaaS',community:'LocalLLaMA'}[id]
  try{
   const j=env.TREG_TOKEN?await treg(env,'treg.reddit.search.posts:free',{q:{reviews:'NAS SSD review',ideas:'frustrated with software',community:'LLM agent evaluation'}[id]},now):await getJSON('https://www.reddit.com/r/'+sub+'/hot.json?limit=20')
   const a=j.posts||j.data.children.map(y=>y.data)
   if(a.length)return a.filter(x=>!x.stickied&&!x.over_18).map(x=>row(9,'Reddit',x.title,link(x.permalink||x.url,'https://www.reddit.com'),x.created_utc||x.created_at,x.selftext||x.body,{topic,likes:x.score||0}))
  }catch{}
 }
 return hackers(id,topic,now)
}
