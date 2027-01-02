import {sections,rank,curate,pacific,safe,plain,day,inWindow} from './horizon.mjs?v=4'
const $=s=>document.querySelector(s),api='https://pt-universe-api.summer07-nanjolno.workers.dev/api/',root=api+'super-daily'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const read=(key,fallback,storage=localStorage)=>{try{return JSON.parse(storage.getItem(key))??fallback}catch{return fallback}}
const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
const stamp=t=>t&&Number.isFinite(+t)?pacific(+t).slice(5):'—'
const num=i=>String(i+1).padStart(2,'0')
let data=null,view,mode='normal',active=-1,stars=false,rev=0,ids=[]
let favorites=read('sd.stars.v1',[])
const $stories=$('#stories'),dialog=$('#dialog')
const link=(url,label)=>safe(url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(safe(url))+'">'+esc(label)+'</a>':''
const jump=(url,label)=>link(new URL(url,location.href).href,label+' ↗')
async function json(url){
 const r=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(18000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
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
const norm=s=>String(s||'').normalize('NFKC').toLowerCase()
function order(p){
  return (p?.order||Array.from({length:10},(_,i)=>i)).filter(i=>!p?.hidden.includes(i))
}
function filterParts(parts,now,p){
  if(!p)return parts
  const include=p.include.map(norm), exclude=p.exclude.map(norm), muted=p.muted.map(norm)
  return parts.filter(part=>!p.disabled.includes(part.id)).map(part=>({...part,items:(part.items||[]).filter(x=>{
    if(p.hidden.includes(x.section)||muted.includes(norm(x.source)))return false
    if(p.hours&&now-x.time>p.hours*3600000)return false
    const score=rank(x,now)
    if(p.score&&(!Number.isFinite(score)||score<p.score))return false
    const hay=norm([x.title,x.source,x.summary,x.ai?.summary].join(' '))
    return (!include.length||include.some(k=>hay.includes(k)))&&!exclude.some(k=>hay.includes(k))
  })}))
}
// Apply publisher choices only to the two selected sections. User feeds
// are independently enabled and are never hidden by a built-in list.
function scope(parts,now,p){
  const rss=new Set(p?.rssPick||[]), world=new Set(p?.worldPick||[])
  if(!rss.size&&!world.size)return parts
  const shelves=new Map(), picked=new Set()
  const enabled=parts.map(group=>{
    const custom=group.id?.startsWith('feed-')
    const items=group.items.filter(x=>{
      if(custom)return true
      if(x.section===1&&rss.size&&!rss.has(x.source))return false
      if(x.section===2&&world.size&&!world.has(x.source)&&!rss.has(x.source))return false
      return true
    })
    // Use a small set of existing entries from overlapping news, games
    // and finance groups. Do not request these URLs a second time.
    if(!custom&&rss.size&&!p.hidden.includes(1))for(const x of items){
      if(!rss.has(x.source)||![1,2,3,4].includes(x.section)||!inWindow(x,now))continue
      if(!shelves.has(x.source))shelves.set(x.source,new Map())
      const bag=shelves.get(x.source)
      if(!bag.has(x.url)||x.section===1)bag.set(x.url,x)
    }
    return {...group,items}
  })
  for(const bag of shelves.values()){
    const sorted=[...bag.values()].sort((a,b)=>(b.section===1)-(a.section===1)||rank(b,now)-rank(a,now)||b.time-a.time)
    const n=sorted.some(x=>x.section===1)?4:Math.min(3,Math.ceil(sorted.length/2))
    for(const x of sorted.slice(0,n))picked.add(x.url)
  }
  return enabled.map(g=>g.id?.startsWith('feed-')?g:{...g,items:g.items.flatMap(x=>{
    if(picked.has(x.url)&&rss.has(x.source)&&[1,2,3,4].includes(x.section))return [{...x,section:1}]
    if(x.section===2&&world.size&&!world.has(x.source))return []
    return [x]
  })})
}
function choose(parts,now,p){
  const scoped=scope(filterParts(parts,now,p),now,p)
  const result=curate(scoped,now,p?.limits,!!p?.worldPick?.length)
  if(p){
    if(p.hidden.includes(0))result.groups[0]=[]
    result.tags=result.tags.map(tag=>tag.filter(x=>result.groups[x.section].includes(x)))
  }
  return result
}

// Match the six-section EPUB when rebuilding an edition from a public snapshot.
const columns=['最先看','全球新闻、金融与半导体','美日 X 热榜','GitHub 精选','今日 Deal','RSS Orbit 常用']
const shortNav=['最先看','全球新闻、金融与半导体','美日 X 热榜','GitHub 精选','今日 Deal','RSS Orbit 常用']
const hints=['','市场标签依据原报道，时间为归档所列时间。','第三方趋势快照，保留原榜排名与关键词。点击查看 X 搜索，热度原因未独立核实。','','价格及会员条件以归档快照为准，购买前请核对。','按常用来源排列。已在前五栏展开的文章只列索引。']
const stockProfile={rssPick:['T客邦','华尔街见闻','巴哈姆特','少数派','联合早报'],worldPick:['BBC World','BBC 中文'],hidden:[],disabled:[],limits:[5,15,8,10,8,20,12,8,3,39],include:[],exclude:[],muted:[],order:Array.from({length:10},(_,i)=>i)}
const chips=/半导体|半導體|晶片|芯片|晶圓|晶圆|記憶體|存储芯|台積電|台积电|英伟达|輝達|封装|封裝|GPU|Intel\b|AMD\b|Micron|TSMC|HBM|NVIDIA|DRAM|chipmaker/i,finance=/汇率|金银|黄金|美股|股债|基金|财报|债券|关税|债市|美联储|央行|利率|美元|板块|对冲|标普|并购|原油|纳指|消费税|投资(?!人)|指数|股价|出口|通胀|年报|市场|融资|IPO|markets?|inflation|stocks?|bonds?|earnings/i,han=/[\u3400-\u9fff]/
const ghTerms=[["what runs on your hardware","根据本机硬件筛选能跑的模型，方便部署前先判断配置是否够用。"],["run and train LLMs and diffusion models locally","在本机运行和训练大语言模型、扩散模型。"],["UEFI pre-driver NVIDIA GPU unlocker","面向 NVIDIA 显卡的 UEFI 工具，在驱动加载前运行。"],["build voice agents with open-source models","用开源模型搭建语音助手。"],["truly independent web browser","使用独立浏览器引擎的开源浏览器。"],["vulnerability scanner written in go","用 Go 编写的依赖漏洞扫描工具。"]]
const shopTerms=[["Costco Members:","Costco 会员限定"],[" + Free S/H for Prime Members"," · Prime 包邮"],[" + Free S&H on "," · 包邮门槛 "],[" + Free S&H"," · 包邮"],[" (Email Delivery)","（电子发货）"],[" or Uber eGift Cards"," / Uber 电子礼卡"],[" (Black or White)","（黑白可选）"],["Foldable USB-C Wall Charger","折叠 USB-C 充电器"],["Leather Bands Compatible for Apple Watch (Various)","Apple Watch 皮革表带"],["Band w/ Case (Matte Black)","表带及保护壳（黑色）"],["Apple CarPlay 2-in-1 for Android Auto Adapter (Gunmetal)","CarPlay / Android Auto 二合一转接器"]]
const tidy=s=>plain(s,12000).replace(/https?:\/\/\S+/g,'').replace(/^\s*(?:[（(][^()（）]{2,22}(?:电|讯|综合|報導|报道)[）)]|(?:据|據)[^，,。]{1,14}(?:报道|報導)[，,]?)\s*/,'').replace(/\s+/g,' ').trim()
const normalized=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function cut(s,n){
 s=tidy(s).replaceAll('…...','…')
 if(s.length<=n){
   const k=Math.max(...[...'。！？'].map(c=>s.lastIndexOf(c)))
   return k>=18&&/[，、；,：…]$/.test(s)?s.slice(0,k+1):s
 }
 const at=[...s.slice(0,n).matchAll(/[。！？](?![」”])|[.!?](?=\s)/g)].at(-1)?.index
 if(at!=null&&at+1>=n*.36)return s.slice(0,at+1)
 const a=s.slice(0,n-1)
 for(const sep of ['。！？!?；','，、,;：',' ']){
   const pos=Math.max(...[...sep].map(c=>a.lastIndexOf(c)))
   if(pos>=n*.48)return sep[0]==='。'?a.slice(0,pos+1):a.slice(0,pos).trimEnd()+'…'
 }
 return a+'…'
}
function snippet(x,n,raw=false){
 const t=tidy(x.title)
 let s=tidy(raw&&x.summary||x.ai?.summary||x.summary)
 if(/^(本文来自华尔街见闻，欢迎下载|Article URL:|原导出未提供摘要)/.test(s))return ''
 if(s.startsWith(t))s=s.slice(t.length).replace(/^[ \-：丨|｜]+/,'')
 if(!s||normalized(t).includes(normalized(s)))return ''
 s=s.replace(/(\d) (?=[。%；，])/g,'$1').replace(/[\s.]*\.{3}.*/,'…')
 if(raw){
   s=s.replace('☕️TL;DR','').trim()
   if(s.length>n&&!/[。！？]/.test(s.slice(0,n))&&x.ai?.summary&&x.ai.summary!==x.summary)s=tidy(x.ai.summary)
 }
 return cut(s,n)
}
function news(x,lead=false){
 const t=tidy(x.title)
 let d=snippet(x,lead?114:93),why=tidy(x.ai?.why)
 if(han.test(t)&&d.length>=30&&/[，、：,]$/.test(d))d=cut(d,d.length-1)
 if(!han.test(t)&&han.test(d))return [d,'']
 if(/新闻重要性|新聞重要性|參考價值|实用价值|具有一定|信息量|报道价值/.test(why))why=''
 if(han.test(d)&&t.length>=35&&(lead||chips.test(t)))return [d,lead&&why&&!/新闻价值|关注|感染力|瞩目|^(反映|具有|具備|体现)/.test(why)?'关注点　'+cut(why,50):'']
 if(lead&&why&&!normalized(t+d).includes(normalized(why))&&!/新闻价值|备受瞩目|引人关注|信息量|感染力/.test(why))d+=' 关注点　'+cut(why,55)
 return [cut(t,72),d.trim()]
}
function sector(t){
 const s=[[/GPU|Intel|NVIDIA|英伟达|輝達/i,'数据中心 GPU'],[/記憶體|存储|DRAM|HBM/i,'存储器'],[chips,'半导体'],[/精炼铜|伦铜/,'铜价'],[/黄金|白银|金银/,'贵金属'],[/美联储|通胀|利率/,'货币政策'],[/主权基金/,'跨境资金'],[/对冲基金/,'对冲基金'],[/标普|美股/,'美股'],[/原油/,'能源'],[/关税/,'贸易'],[/美元/,'外汇']].find(([re])=>re.test(t))?.[1]||'市场'
 if(['货币政策','市场'].includes(s)||/预计|或将|有望|可能|预测|展望|预期|擬|拟|未必|能否/.test(t))return s
 if(/暴跌|承压|转亏|下调|重挫|最差|下降|衰退/.test(t))return s+'承压'
 if(t.includes('出口')&&t.includes('翻倍'))return s+'出口增长'
 return /翻倍|创纪录|增长|上调|走强|反弹|大涨/.test(t)&&!/或|预测|预计|预期|拟|傳/.test(t)?s+'走强':s
}
function canonical(url){
 const u=new URL(url);u.hash=''
 for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k)
 return u.href.replace(/\/$/,'')
}
const textFor=x=>x.title+' '+(x.ai?.summary||x.summary||'').slice(0,100)
function sameEvent(a,b){
 const tags=s=>new Set((s.toLowerCase().match(/[a-z]{4,}/g)||[]).filter(t=>!('said says after from with year over more this will have they when what than their first that'.split(' ').includes(t))))
 const l=tags(a),r=tags(b),hits=[...l].filter(w=>r.has(w)).length
 return hits>=3&&hits>=.35*Math.min(l.size,r.size)||[/swiss.*fire|瑞士.{0,25}火災|瑞士.{0,25}火灾/i,/new year.*celebration|rings in new year|煙火|煙花/i,/rose parade|tornado hits la/i].some(re=>re.test(a)&&re.test(b))
}

function makeEdition(data,view,p){
 const limits=p.limits, g=view.groups
 const want=p.rssPick||[],world=p.worldPick||[]
 const rows=[],hits=new Map(),titles=new Set(),more=[],rss=[]
 for(const part of filterParts(data.parts,data.asOf,p))for(const x of part.items){
   if(!x.title||!safe(x.url)||!inWindow(x,data.asOf))continue
   const custom=part.id?.startsWith('feed-')
   if(!p.hidden.includes(1)&&[1,2,3,4].includes(x.section)&&(custom?x.section===1:want.length?want.includes(x.source):x.section===1))rss.push(x)
   if([2,3,7,8].includes(x.section)&&(custom||x.section!==2||!world.length||world.includes(x.source)))more.push(x)
 }
 const value=x=>rank(x,data.asOf)+(han.test(snippet(x,100))?1:snippet(x,100)?0.25:0)
 const priority=x=>100*Number(han.test(textFor(x)))+20*Number(!!snippet(x,60))+value(x)
 const cmp=(a,b)=>priority(b)-priority(a)||stamp(b.time).localeCompare(stamp(a.time))
 function unique(list){
   const m=new Map()
   for(const x of list){
     const k=canonical(x.url)
     if(!m.has(k)||value(x)>value(m.get(k)))m.set(k,x)
   }
   return [...m.values()]
 }
 const fav=unique(rss),pool=i=>unique([...g[i],...more.filter(x=>x.section===i)])
 const ok=x=>!hits.has(canonical(x.url))&&!titles.has(normalized(x.title))&&!/年终礼遇|欢迎下载APP查看更多|招商合作|赞助推广/.test(textFor(x))
 function add(i,x,group,[title,detail],badge=''){
   if(!title)return
   if(i!==5){hits.set(canonical(x.url),i+1);const t=normalized(x.title);if(t.length>=6)titles.add(t)}
   rows.push({i,x,group,title,detail,badge})
 }
 for(const x of g[0].slice(0,5))if(ok(x))add(0,x,'',news(x,true))
 const count=new Map()
 let n=0
 for(const x of pool(2).sort(cmp)){
   if(n>=Math.min(8,limits[2]))break
   if(!ok(x)||!snippet(x,93)||/煙火與希望|跨年烟花|煙火秀|rings in new year|in pictures:/i.test(x.title))continue
   if(rows.some(r=>sameEvent(textFor(r.x),textFor(x)))||!han.test(textFor(x))&&n>=3||(count.get(x.source)||0)>=4)continue
   add(1,x,'全球新闻',news(x));n++;count.set(x.source,(count.get(x.source)||0)+1)
 }
 const money=pool(3),silicon=p.hidden.includes(3)?[]:unique([...money,...fav].filter(x=>chips.test(x.title)))
 const market=money.filter(x=>finance.test(x.title)&&!chips.test(x.title)),cap=Math.min(10,limits[3])
 n=0
 for(const [group,list,quota] of [['金融与市场',market,cap-Math.min(3,Math.floor(cap/2),silicon.filter(ok).length)],['半导体',silicon,cap]]){
   for(const x of list.sort(cmp)){
     if(n>=quota)break
     if(ok(x)){add(1,x,group,news(x),sector(x.title));n++}
   }
 }
 for(const region of ['美国','日本']){
   for(const x of g[5].filter(r=>r.region===region).sort((a,b)=>a.rank-b.rank).slice(0,8)){
     let s=snippet(x,48)
     if(/原因待核实|原因暂缺|第三方榜单|待核實|背景未知/.test(s)){
       const trans=s.match(/出现了(.+?)（/)?.[1]
       s=trans&&normalized(trans)!==normalized(x.title)?trans:''
     }
     add(2,x,region,[(x.rank?String(x.rank).padStart(2,'0')+'　':'')+x.title,s])
   }
 }
 n=0
 for(const x of pool(8)){
   if(n>=Math.min(5,limits[8]))break
   if(!ok(x)||!snippet(x,90))continue
   const s=snippet(x,104),zh=ghTerms.find(([pat])=>s.toLowerCase().includes(pat.toLowerCase()))?.[1]
   add(3,x,'',[cut(x.title,60),zh||s],n?'':'头条');n++
 }
 n=0
 for(const x of pool(7)){
   if(n>=Math.min(8,limits[7]))break
   if(!ok(x)||!/[$¥￥€£]\s*\d|\d+\s*(折|元|% off)|免费|限免|\bfree\b/i.test(x.title))continue
   add(4,x,'',[shopTerms.reduce((s,[a,b])=>s.replaceAll(a,b),tidy(x.title)),'']);n++
 }
 for(const pub of new Set([...want,...fav.map(x=>x.source)])){
   for(const x of fav.filter(x=>x.source===pub).sort((a,b)=>pacific(b.time).localeCompare(pacific(a.time)))){
     const ref=hits.get(canonical(x.url))
     add(5,x,pub,[cut(x.title,ref?36:64),ref?'':snippet(x,128,true)],ref?'见第'+ref+'栏':'')
   }
 }
 function build(i,limit){
   const list=rows.filter(r=>r.i===i),hint=list.length?hints[i]:'本期没有符合条件的条目。'
   const width=s=>Array.from(s).reduce((a,c)=>a+(c.charCodeAt(0)<128 ? .56 : 1),0)
   let last='',size=width(num(i)+'　'+columns[i])+10+width(hint)
   const cards=list.map(({x,group,title,detail,badge})=>{
     let kicker=''
     if(group&&group!==last){
       kicker=group+'　·　'+list.filter(r=>r.group===group).length+' 条'
       if(i===2)kicker+='　'+x.source.split(' · ')[0]+'　'+stamp(x.time)
       size+=width(kicker)+5
     }
     last=group
     if(i===3&&badge)title=badge+'　'+title
     if(i===5&&limit<30)title=cut(title,42)
     const keep=i===0||i===3?Math.max(65,limit):limit
     detail=keep>=22?cut(detail,keep):''
     const when=i===2?'':[i===3?'':badge,stamp(x.time)].filter(Boolean).join(' · ')
     const label=i===2?'X':i===5?'原文':x.source||new URL(x.url).hostname
     size+=width(title+detail+when+label)+5
     return {title,detail,when,kicker,links:[[label,safe(x.url)]]}
   })
   return {size,cards,hint}
 }
 function fit(which,budget){
   let pages,size
   for(const limit of [180,128,108,92,78,65,54,42,30,22,0]){
     pages=which.map(i=>build(i,limit))
     size=pages.reduce((a,p)=>a+p.size,0)
     if(size<=budget)break
   }
   return [pages,Math.max(1,Math.ceil(size/300))]
 }
 const [a,m]=fit([0,1,2,3,4],3000),[b,z]=fit([5],4500)
 return {six:true,pages:a.concat(b),info:'前五栏约 '+m+' 分钟　·　RSS '+b[0].cards.length+' 条，约 '+z+' 分钟　·　美西时间'}
}

let digest,editionChoice='latest'
const isDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)
const latestDay=now=>day(+pacific(now).slice(11,13)<9?now-12*3600000:now)
async function getArchive(d){
 const v=await json(root+(d?'?date='+d:''))
 if(v.version!==1||!Array.isArray(v.parts)||!Number.isFinite(v.asOf)||(d&&day(v.asOf)!==d))throw Error('Invalid edition')
 return v
}
async function load(){
 const id=++rev,choice=$('#edition').value,now=Date.now(),auto=choice==='latest'
 let d=auto?latestDay(now):choice,result,msg='',printed=null
 $('#refresh').disabled=true;$('#audit').disabled=true
 $('#status').textContent=d?'正在读取日报…':'正在读取实时预览…'
 try{
   
   if(!result){
     try{result=await getArchive(d)}
     catch(err){
       if(!auto)throw err
       result=await getArchive('')
       const recent=(result.history||[]).filter(isDate).sort().reverse().find(s=>s<=d&&s!==d)
       if(recent){
         try{result=await getArchive(recent);d=recent;msg='最新可用归档 '+recent}
         catch{d=''}
       }else d=''
       if(!d)msg='最新归档尚不可用，暂显示实时预览'
     }
   }
   if(id===rev&&result.parts.some(v=>v.items?.length))save('sd.last.v1',result)
 }catch{
   if(id!==rev)return
   if(data){
     $('#edition').value=editionChoice;$('#status').textContent='读取失败，保留上一份内容。'
     $('#refresh').disabled=false;$('#audit').disabled=false;return
   }
   const old=read('sd.last.v1',null);if(old?.parts&&old.asOf&&(auto||!d||day(old.asOf)===d)){result=old;msg='离线缓存 · '+stamp(old.asOf)+' PT';d=day(old.asOf)}
   if(!result){$('#status').textContent='暂时无法载入，请稍后刷新。';$('#refresh').disabled=false
     $stories.innerHTML='<div class="empty">日报暂不可用，请点顶部刷新重试。</div>';return}
 }
 if(id!==rev)return
 const profile=stockProfile
 const selected=choose(result.parts,result.asOf,profile)
 digest=printed||makeEdition(result,selected,profile)
 data={...result,edition:d}
 view=selected
 editionChoice=choice
 const history=[...new Set([d,...(result.history||[])].filter(isDate))].sort().reverse()
 $('#edition').innerHTML='<option value="latest">最新日报</option><option value="">实时预览</option>'+history.map(s=>'<option value="'+s+'">'+s+' 日报</option>').join('')
 $('#edition').value=choice
 $('#date').textContent=calendar.format(new Date(data.asOf))+'　·　美西时间　·　'+(printed?'已出刊':d?'09:00 归档':'实时预览')
 $('#status').textContent=msg||[printed?'与已发布 EPUB 同步':d?'归档日报':'实时预览',stamp(data.asOf)+' PT',digest.notes||''].filter(Boolean).join(' · ')
 $('#refresh').disabled=false;$('#audit').disabled=!!data.offline
 render()
}
function health(){
 const counts=data.parts.map(x=>x.count||0).reduce((a,b)=>a+b,0)
 return '<p class="dim">来源原始条数 '+counts+' · Gemini 近 24 小时 '+(data.used??'—')+'/12 次 · Treg 今日 '+(data.calls??'—')+' 次（UTC） · '+jump('../resource-center/','资源中心')+'</p><div class="health">'+Object.entries(data.names).map(([id,name])=>{
  const p=data.parts.find(x=>x.id===id),state=p?.state||'等待首轮',count=p?.items.filter(x=>inWindow(x,data.asOf)).length||0
  return '<div class="source">'+(!data.edition?'<button data-run="'+esc(id)+'">重采</button>':'')+'<b>'+esc(name)+'</b><p><strong class="'+(state==='正常'&&count?'ok':'')+'">'+esc(state)+'</strong> · '+count+' 条可读</p><div class="dim">检查 '+stamp(p?.checked)+' · 成功 '+stamp(p?.good)+'<br>'+esc(p?.ai||'—')+'</div></div>'
 }).join('')+'</div>'
}

function cards(page,i){
 let group='',kicker=''
 return page.cards.map(c=>{
   if(c.kicker){kicker=c.kicker;group=kicker.split('　·')[0]}
   const [name,url]=c.links[0]
   return {title:c.title,summary:c.detail,url,source:i===5?group:i===2?kicker.split('　').at(-2)||name:name,
     when:c.when,group,kicker,column:i}
 })
}
function story(x){
 const i=ids.push(x)-1,marked=favorites.some(y=>y.url===x.url),k=x.column
 const time=x.when??stamp(x.time),label=[k===2||k===5?'':x.source,time].filter(Boolean).join('　·　')
 const summary=x.summary||x.ai?.summary||''
 const cls=k===2?' trend':k===4?' price':k===5?' orbit':''
 return '<article class="story row'+cls+'">'+
  '<h3>'+link(x.url,x.title)+'</h3>'+
  '<button type="button" class="star" aria-label="'+(marked?'取消收藏':'收藏')+'" aria-pressed="'+marked+'" data-star="'+i+'">'+bookmark+'</button>'+
  (mode!=='brief'&&summary?'<p>'+esc(summary)+'</p>':'')+
  (label?'<div class="meta">'+esc(label)+'</div>':'')+
  (mode==='all'?'<div class="original">'+link(x.url,'打开原文 ↗')+'</div>':'')+'</article>'
}
function render(){
 if(!data)return
 ids=[]
 const q=$('#query').value.trim().toLowerCase(),match=x=>!q||[x.title,x.summary,x.group,x.source,x.when,x.ai?.summary].join(' ').toLowerCase().includes(q)
 const groups=digest.pages.map((p,i)=>cards(p,i).filter(match))
 $('#saved').classList.toggle('on',stars)
 $('#saved').setAttribute('aria-pressed',String(stars))
 document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)))
 $('#menu').innerHTML=['全部栏目',...shortNav].map((s,i)=>'<button data-nav="'+(i-1)+'" class="'+(!stars&&active===i-1?'on':'')+'" title="'+(columns[i-1]||s)+'">'+symbol(navPaths[[0,1,3,6,9,8,2][i]])+s+'<em>'+(i?groups[i-1].length:'')+'</em></button>').join('')
 const nav=$('#menu'),selected=$('#menu .on')
 if(selected)selected.setAttribute('aria-current','true')
 if(selected&&nav.scrollWidth>nav.clientWidth)nav.scrollLeft+=selected.getBoundingClientRect().left-nav.getBoundingClientRect().left+(selected.offsetWidth-nav.clientWidth)/2
 const saved=favorites.filter(match),total=active<0?groups.flat().length:groups[active].length
 $('#stats').textContent=stars?saved.length+' 条收藏':q?total+' 条匹配':active<0?digest.info.split('　·　美西')[0]:columns[active]+' · '+total+' 条'
 if(stars){$stories.innerHTML='<h2>本机收藏</h2><div class="list">'+(saved.map(story).join('')||'<div class="empty">还没有匹配的收藏。</div>')+'</div>';return}
 const list=active<0?columns.map((s,i)=>i):[active]
 $stories.innerHTML=list.map(i=>{
   const p=digest.pages[i],items=groups[i]
   if(q&&!items.length&&active<0)return ''
   const head='<div class="head"><b>'+num(i)+'</b><h2>'+columns[i]+'</h2><span>'+items.length+' 条</span></div>'
   const bins=new Map()
   for(const x of items){
     if(!bins.has(x.kicker))bins.set(x.kicker,[])
     bins.get(x.kicker).push(x)
   }
   const body=[...bins].map(([title,entries])=>'<div class="cluster">'+(title?'<div class="group-title">'+esc(q?entries[0].group+'　·　'+entries.length+' 条':title)+'</div>':'')+entries.map(story).join('')+'</div>').join('')
   const hint=p.hint&&items.length?'<p class="hint">'+esc(p.hint)+'</p>':''
   return '<section class="block digest col'+i+(i===0?' lead':'')+'">'+head+hint+
    (items.length?'<div class="list">'+body+'</div>':'<div class="empty">'+(q?'此栏没有匹配内容。':'本期没有符合条件的条目。')+'</div>')+'</section>'
 }).join('')||'<div class="empty">没有匹配的内容，请试试其他关键词。</div>'
}
function audit(){
 if(!data||data.offline)return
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
 if(a.nav!=null){active=+a.nav;stars=false;render();revealFeed();return}
 if(a.mode){mode=a.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b))}
 else if(a.star!=null){
  const x=ids[+a.star],has=favorites.some(y=>y.url===x.url)
  favorites=has?favorites.filter(y=>y.url!==x.url):[x,...favorites].slice(0,250)
  if(!save('sd.stars.v1',favorites))$('#status').textContent='存储不足，收藏仅在当前页面有效'
  if(!stars&&!ids.some(y=>y!==x&&y.url===x.url)){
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
