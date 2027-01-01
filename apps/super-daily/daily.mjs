import {sections,topics,curate,pacific,safe,plain,day,classify,inWindow} from './horizon.mjs?v=4'
const $=s=>document.querySelector(s),api='https://pt-universe-api.summer07-nanjolno.workers.dev/api/',root=api+'super-daily'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const read=(key,fallback,storage=localStorage)=>{try{return JSON.parse(storage.getItem(key))??fallback}catch{return fallback}}
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
const stamp=t=>t&&Number.isFinite(+t)?pacific(+t).slice(5):'—'
const num=i=>String(i+1).padStart(2,'0')
let data=null,view,mode='normal',active=-1,topic=-1,stars=false,rev=0,ids=[],expanded=new Set()
let favorites=read('sd.stars.v1',[])
const $stories=$('#stories'),dialog=$('#dialog')
const link=(url,label)=>safe(url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(safe(url))+'">'+esc(label)+'</a>':''
const topicSources=['github','tools','nas','gear','reviews','papers','trends','bili','events','ideas','jobs','youtube','community']
const links=['https://github.com/trending','https://news.ycombinator.com/show','https://www.reddit.com/r/selfhosted/','../3c-scout/','../deal-lab/','../research-workbench/','https://trends.google.com/trending?geo=US','https://search.bilibili.com/all?keyword=NAS','../eastside-weekend/','https://news.ycombinator.com/ask','https://remoteok.com/remote-ai-jobs','https://www.youtube.com/@GoogleDevelopers','https://www.reddit.com/r/LocalLLaMA/']
const tools=['../reading-desk/','../rss-dashboard/','https://www.bbc.com/news/world','../investment-desk/','../tsugi-checker/','https://trends24.in/united-states/','https://x.com/search?q=OpenAI','../deal-radar/','https://github.com/trending','../research-workbench/','../resource-center/']
const jump=(url,label)=>link(new URL(url,location.href).href,label+' ↗')
async function json(url){
 const r=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
const epoch=t=>typeof t==='number'?(t<1e11?t*1000:t):Date.parse(t)
async function fallback(now,existing){
 const parts=[]
 await Promise.allSettled([
  ['orbit','RSS Orbit','https://rss-orbit-proxy.summer07-nanjolno.workers.dev/hot-topics',j=>j.items.filter(x=>x.kind==='rss').map(x=>({title:x.title,source:x.source,section:classify(x.title),summary:x.summary,time:Date.parse(x.published_at),url:x.url}))],
  ['deals','Deal Radar',api+'deal-radar/latest',j=>j.deals.map(x=>({title:x.title,section:7,source:x.sourceName,time:epoch(x.publishedAt),end:x.expiresAt?epoch(x.expiresAt):null,url:x.url}))],
  ['events','Weekend Atlas','../eastside-weekend/data/events.json',j=>j.events.map(x=>({title:x.title,source:x.city,url:x.url,summary:plain(x.description),time:Date.parse(j.updatedAt),event:x.start,section:9,topic:8}))]
 ].filter(([id])=>!existing.some(p=>p.id===id)).map(async ([id,name,url,map])=>{
  try{
   const j=await json(url),items=map(j).filter(x=>safe(x.url)&&inWindow(x,now)).slice(0,40)
   parts.push({id,name,good:epoch(j.generated_at||j.lastUpdatedAt||j.updatedAt),checked:now,ai:'浏览器读取公开快照',items,state:items.length?'正常':'无当期条目',count:items.length})
  }catch{parts.push({id,name,checked:now,items:[],state:'来源不可用'})}
 }))
 return parts
}

const navPaths=["M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z","M4 16A8 8 0 0 1 20 16M2 16H22M6 20H18M12 3V5M3 7L5 9M21 7L19 9","M4 4A16 16 0 0 1 20 20M4 10A10 10 0 0 1 14 20M7 18A1.5 1.5 0 1 1 4 18A1.5 1.5 0 1 1 7 18","M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M3 12H21M12 3Q4 12 12 21Q20 12 12 3","M3 18L10 11L14 15L21 6M14 6H21V13","M6 7Q2 7 2 18Q2 22 7 17H17Q22 22 22 18Q22 7 18 7ZM6 12H10M8 10V14M15 13H15.1M18 11H18.1","M13 2Q15 9 8 12L7 7Q-2 21 12 22Q26 20 13 2ZM12 22Q7 20 13 15Q17 20 12 22","M4 4H20V16H11L5 21V16H4ZM8 9H16M8 12H13","M3 4H12L22 14L14 22L3 12ZM8 8H8.2","M8 20L8 16Q2 15 3 9Q3 7 4 6V3L8 4Q12 3 16 4L20 3V6Q24 14 16 16V21M8 19Q4 20 3 17","M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M16 8L13 14L8 16L10 10Z","M2 13H7L10 5L14 19L17 13H22"]
const symbol=d=>'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"><path d="'+d+'"/></svg>'
const bookmark=symbol('M6 4Q6 3 7 3H17Q18 3 18 4V21L12 17L6 21Z')
const calendar=new Intl.DateTimeFormat('zh-CN',{timeZone:'America/Los_Angeles',year:'numeric',month:'long',day:'numeric',weekday:'long'})
const lessMotion=matchMedia('(prefers-reduced-motion: reduce)')
function appear(el){
 if(!lessMotion.matches&&el?.animate)el.animate([{opacity:.35,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:215,easing:'cubic-bezier(.22,1,.36,1)'})
}
new MutationObserver(()=>appear($('#book-page'))).observe($('#book-heading'),{childList:true})
document.addEventListener('keydown',event=>{
 if(event.key!=='/'||event.altKey||event.metaKey||event.ctrlKey||document.querySelector('dialog[open]')||event.target.closest('input,textarea,select,[contenteditable]'))return
 event.preventDefault();$('#query').focus()
})
function revealFeed(){
 if(matchMedia('(max-width:870px)').matches)document.querySelector('main').scrollIntoView({block:'start'})
 else window.scrollTo(0,0)
 appear($stories)
}
async function load(){
 const id=++rev,d=$('#edition').value,now=Date.now()
 $('#refresh').disabled=true;$('#audit').disabled=true
 $('#status').textContent='正在检查'+(d?'历史归档…':'最新采集结果…')
 let msg='',result
 try{
  result=await json(root+(d?'?date='+d:''))
  if(result.version!==1||!Array.isArray(result.parts))throw Error()
  if(!d&&result.parts.some(x=>x.items.length))save('sd.last.v1',result)
 }catch{
  if(id!==rev)return
  if(d){$('#status').textContent='该日归档读取失败，当前内容未切换。';$('#refresh').disabled=false;$('#audit').disabled=false;$('#edition').value=data?.edition||'';return}
  result=read('sd.last.v1',null)
  if(result){msg='后台未连接 · 本机缓存 '+stamp(result.asOf)+' PT';result.asOf=now}
  else result={asOf:now,parts:[],history:[],names:{}}
 }
 if(!d){
  const existing=result.parts.some(x=>x.items.length)?result.parts:[]
  const parts=await fallback(now,existing)
  if(parts.length){
   result.parts=parts.concat(result.parts.filter(x=>!parts.some(p=>p.id===x.id)))
   for(const p of parts)result.names[p.id]=p.name
   const extra=parts.filter(p=>p.items.length).map(p=>p.name)
   msg=[msg||(!existing.length?'备用视图':'滚动版'),extra.length?'补充快照 '+extra.join(' / '):'等待其他来源更新'].join(' · ')
  }
 }
 if(id!==rev)return
 data={...result,edition:d}
 view=curate(data.parts,data.asOf)
 $('#edition').innerHTML='<option value="">实时预览</option>'+data.history.map(d=>'<option value="'+esc(d)+'">'+esc(d)+' 日报</option>').join('')
 $('#edition').value=d
 const ready=data.parts.filter(x=>x.state==='正常'&&x.items.some(i=>inWindow(i,data.asOf)))
 const last=Math.max(0,...ready.map(p=>p.good||0))
 $('#status').textContent=msg||[(last?'最近更新 '+stamp(last)+' PT':'等待更新'),ready.length+' / '+Object.keys(data.names).length+' 组来源有当期内容'].join('　·　')
 $('#date').textContent=calendar.format(new Date(data.asOf))+'　·　美西时间'
 $('#refresh').disabled=false;$('#audit').disabled=false
 expanded.clear();render()
}
function story(x){
 const i=ids.push(x)-1,marked=favorites.some(y=>y.url===x.url)
 const score=x.ai?'AI '+x.score.toFixed(1):'规则 '+x.score.toFixed(1)
 const badge=x.rank?'#'+x.rank+(x.delta?' '+(x.delta>0?'↑':'↓')+Math.abs(x.delta):''):score
 const timing=x.event?'活动 '+x.event:(x.snapshot?'采集 ':'')+stamp(x.time)+' PT'
 const original=/^Article URL:\s*https?:/i.test(x.summary||'')?'':plain(x.summary,340)
 const note=x.ai?.summary||((mode==='normal'&&original.length>155)?original.slice(0,152)+'…':original)
 const more=[x.ai?.why,(x.ai||note!==original)&&original,x.verified?'已核对原文发布时间':x.snapshot?'榜单快照，未核实触发原因':x.event?'未来七天活动，请以主办方信息为准':'时间来自信息源，未独立核验原文'].filter(Boolean)
 return '<article class="story"><div class="meta"><span class="tag">'+esc(badge)+'</span><span>'+esc(x.source)+'</span><time>'+esc(timing)+'</time>'+(x.likes?' · '+esc(x.likes)+' '+(x.section===8?'Stars':'互动'):'')+'</div><h3>'+link(x.url,x.title+' ↗')+'</h3>'+
 '<button class="star" aria-label="'+(marked?'取消收藏':'收藏')+'" aria-pressed="'+marked+'" data-star="'+i+'">'+bookmark+'</button>'+
 (note&&mode!=='brief'?'<p>'+esc(note)+'</p>':'')+
 '<details><summary>依据与来源'+(x.copies?.length?' · 另有 '+x.copies.length+' 条':'')+'</summary><p>'+more.map(esc).join(' · ')+'</p>'+link(x.url,'原文')+' '+link(x.discussion,x.section===5?'趋势原榜':'讨论')+(x.copies||[]).map(c=>link(c.url,c.source)).join('')+'</details></article>'
}
function health(){
 const counts=data.parts.map(x=>x.count||0).reduce((a,b)=>a+b,0)
 return '<p class="dim">来源原始条数 '+counts+' · Gemini 近 24 小时 '+(data.used??'—')+'/12 次 · Treg 今日 '+(data.calls??'—')+' 次（UTC） · '+jump('../resource-center/','资源中心')+'</p><div class="health">'+Object.entries(data.names).map(([id,name])=>{
  const p=data.parts.find(x=>x.id===id),state=p?.state||'等待首轮',count=p?.items.filter(x=>inWindow(x,data.asOf)).length||0
  return '<div class="source">'+(!data.edition?'<button data-run="'+esc(id)+'">重采</button>':'')+'<b>'+esc(name)+'</b><p><strong class="'+(state==='正常'&&count?'ok':'')+'">'+esc(state)+'</strong> · '+count+' 条可读</p><div class="dim">检查 '+stamp(p?.checked)+' · 成功 '+stamp(p?.good)+'<br>'+esc(p?.ai||'—')+'</div></div>'
 }).join('')+'</div>'
}
function render(){
 if(!data)return
 ids=[]
 const q=$('#query').value.trim().toLowerCase(),match=x=>!q||[x.title,x.summary,x.source,x.ai?.summary].join(' ').toLowerCase().includes(q)
 const groups=view.groups.map(a=>a.filter(match))
 $('#saved').classList.toggle('on',stars)
 $('#saved').setAttribute('aria-pressed',String(stars))
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
 $('#menu').innerHTML=['全部栏目',...sections].map((s,i)=>'<button data-nav="'+(i-1)+'" class="'+(!stars&&active===i-1?'on':'')+'">'+symbol(navPaths[i])+''+s+'<em>'+(i&&i<11?groups[i-1].length:'')+'</em></button>').join('')
 const nav=$('#menu'),selected=$('#menu .on')
 if(selected)selected.setAttribute('aria-current','true')
 if(selected&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft+=selected.getBoundingClientRect().left-nav.getBoundingClientRect().left+(selected.offsetWidth-nav.clientWidth)/2
 const total=stars?favorites.filter(match).length:active===10?data.parts.length:active===9&&topic>=0?view.tags[topic].filter(match).length:active>=0?groups[active].length:view.rows.filter(match).length
 $('#stats').textContent=total+(stars?' 条收藏':active===10?' 组来源':q?' 条匹配':active<0?' 条候选':' 篇')
 if(stars){$stories.innerHTML='<h2>本机收藏</h2><div class="list">'+(favorites.filter(match).map(story).join('')||'<div class="empty">还没有匹配的收藏。</div>')+'</div>';return}
 const list=active<0?sections.map((s,i)=>i):[active]
 $stories.innerHTML=list.map(i=>{
  const head='<div class="head"><b>'+num(i)+'</b><h2>'+sections[i]+'</h2><span>'+jump(tools[i],'相关')+'</span></div>'
  if(i===10)return '<section class="block">'+head+(active===10?health():'<details><summary>展开检查采集状态与免费用量</summary>'+health()+'</details>')+'</section>'
  let items=i===9&&topic>=0?view.tags[topic].filter(match):groups[i]
  if(i&&active<0)items=items.filter(x=>!groups[0].includes(x))
  let intro=''
  if(i===9){
   intro='<div class="chips">'+['全部',...topics].map((t,j)=>'<button class="chip '+(topic===j-1?'on':'')+'" data-topic="'+(j-1)+'">'+t+(j?' '+view.tags[j-1].length:'')+'</button>').join('')+'</div>'
   if(topic>=0)intro+='<p class="dim">'+jump(links[topic],'打开相关来源')+' · '+esc(data.parts.find(x=>x.id===topicSources[topic])?.state||'等待采集')+'</p>'
  }
  if(i===5)intro='<p class="dim">第三方榜单 · '+link('https://getdaytrends.com/united-states/','美国')+' / '+link('https://getdaytrends.com/japan/','日本')+' · 原始关键词及本轮排名</p>'
  if(i===6)intro='<div class="chips">'+['Codex','RAG','NVIDIA','NAS','Steam Deck','アニメ'].map(t=>link('https://x.com/search?q='+encodeURIComponent(t),t+' ↗')).join('')+'</div>'
  const n=mode==='all'||expanded.has(i)||active===i?items.length:i===0?5:mode==='brief'?1:3
  const visible=i===5&&n<items.length?['美国','日本'].flatMap(r=>items.filter(x=>x.region===r).slice(0,n)):items.slice(0,n)
  const empty=q?'无匹配内容':i===6&&!data.treg?'X 搜索需要 Treg 免费凭据。可先通过上方关键词打开 X。':groups[i].length&&i!==9?'已在今日必读展示，进入该栏目查看。':'暂无符合时间和来源要求的内容。'
  return '<section class="block '+(i===0?'lead':'')+'">'+head+intro+(visible.length?'<div class="list">'+visible.map(story).join('')+'</div>':'<div class="empty">'+empty+'</div>')+(items.length>visible.length?'<button class="more" data-more="'+i+'">展开其余 '+(items.length-visible.length)+' 条 ↓</button>':'')+'</section>'
 }).join('')
}
function audit(){
 if(!data)return
 $('#caption').textContent='验收与运行记录'
 $('#detail').innerHTML='<p class="dim">'+esc([data.treg?'Treg 免费通道已配置':'Treg 未配置',data.model||'模型状态未知'].join(' · '))+'</p><div class="act"><button data-export="md">导出 Markdown</button><button data-export="json">导出 JSON</button>'+(!data.edition?'<button data-run="all">重采全部</button>':'')+'</div><p class="dim">只使用已配置的免费 Gemini。重采需要当前标签页的 PT Chat 后台授权，按 5 分钟一组排队，同组每小时最多一次。普通刷新仅读缓存。</p><p role="status" id="runStatus"></p>'+health()+
 [['候选池',view.rows],['重复、过期与配额过滤',view.excluded]].map(([label,a])=>'<details><summary>'+label+' · '+a.length+'</summary>'+a.map(x=>'<p>'+esc(x.reason||x.score)+' · '+link(x.url,x.title)+'</p>').join('')+'</details>').join('')
 dialog.showModal()
}
async function run(id){
 if(!dialog.open)audit()
 const el=$('#runStatus')
 const token=read('anythingllm.backend.session',{},sessionStorage)?.token
 if(!token){el.innerHTML='请在<a href="../anythingllm/">本标签页连接 PT Chat 后台</a>，然后返回日报。';return}
 el.textContent='正在提交…'
 try{
  const res=await fetch(root+'/refresh?source='+encodeURIComponent(id),{method:'POST',headers:{authorization:'Bearer '+token},redirect:'error'})
  const j=await res.json();el.textContent=res.ok?'已排队 '+j.queued+' 组，重复或超额任务已跳过。':j.error
 }catch{el.textContent='提交失败，稍后重试。'}
}
function download(ext){
 const md=sections.map((s,i)=>'## '+s+'\n\n'+(i===10?data.parts.map(p=>data.names[p.id]+' · '+p.state).join('\n\n'):view.groups[i].map(x=>'- '+x.title.replace(/[\[\]<>*]/g,'')+' <'+x.url+'> · '+stamp(x.time)+' PT\n  '+plain(x.ai?.summary||x.summary)).join('\n'))).join('\n\n')
 const a=document.createElement('a');a.download='Super-Daily-'+day(data.asOf)+'.'+ext
 a.href=URL.createObjectURL(new Blob([ext==='json'?JSON.stringify(data,null,2):'# 超级日报 '+day(data.asOf)+'\n\n'+md],{type:'text/plain;charset=utf-8'}))
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 const a=b.dataset
 if(a.run)return void run(a.run)
 if(a.export)return download(a.export)
 if(a.nav!=null){active=+a.nav;stars=false;topic=-1;render();revealFeed();return}
 if(a.mode){mode=a.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b))}
 else if(a.topic!=null)topic=+a.topic
 else if(a.more)expanded.add(+a.more)
 else if(a.star!=null){
  const x=ids[+a.star],has=favorites.some(y=>y.url===x.url)
  favorites=has?favorites.filter(y=>y.url!==x.url):[x,...favorites].slice(0,250)
  if(!save('sd.stars.v1',favorites))$('#status').textContent='存储不足，收藏仅在当前页面有效'
  if(!stars){
   b.setAttribute('aria-pressed',String(!has));b.setAttribute('aria-label',has?'收藏':'取消收藏')
   b.classList.toggle('pop',!has);return
  }
 }else return
 render()
 if(a.mode)appear($stories)
})
$('#saved').onclick=()=>{stars=!stars;render();revealFeed()}
$('#audit').onclick=audit;$('#close').onclick=()=>dialog.close()
$('#refresh').onclick=load;$('#edition').onchange=load;$('#query').oninput=render
load()
