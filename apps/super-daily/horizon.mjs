// Profile selection and group caps adapted from Thysrael/Horizon v2.1.0.
// See HORIZON-LICENSE.txt. No model, credentials or network code in this module.
export const sections=['今日必读','RSS 精选','全球重大新闻','金融与半导体','游戏与 ACG','美日 X 热榜','热门推文','今日 Deal','GitHub 精选','每日发现','数据源健康']
export const topics=['开源项目','AI 新工具','NAS 与自部署','极客硬件','商品口碑','AI 论文','搜索趋势','B 站技术','西雅图周边','开发灵感','AI 招聘','YouTube 评论','社区讨论']
export const zone='America/Los_Angeles'
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
export const pacific=t=>clock.format(new Date(t))
export const day=t=>pacific(t).slice(0,10)
export const H=3600000
export function safe(s){
 try{const u=new URL(s);if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password)return u.href}catch{}
 return ''
}
export const plain=(x,n=240)=>String(x??'').replace(/&(?:amp;)?lt;/gi,'<').replace(/&(?:amp;)?gt;/gi,'>').replace(/<[^>]{0,1024}>/g,' ').replace(/<[a-z/][^>]*$/i,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#(?:39|x27);/gi,"'").replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim().slice(0,n)
const dateOf=v=>typeof v==='number'?v:Date.parse(v)
export function inWindow(x,now){
 if(x.end&&dateOf(x.end)<now)return false
 if(x.event)return x.event>=day(now)&&x.event<=day(now+7*24*H)
 const age=now-dateOf(x.time)
 return age>=0&&age<=(x.snapshot?6:x.section===8||x.section===9?72:24)*H
}
export function classify(title){
 if(/任天堂|游戏|遊戲|动漫|動畫|steam\b|xbox|playstation|nintendo|游戏机|DLC|\bgame(s|play)?\b/i.test(title))return 4
 if(/美联储|股价|存储|半导体|台积电|英伟达|营收|财报|市场|央行|利率|原油|期货|HBM|GPU|Nvidia|AMD\b|TSMC|Micron|\bstocks?\b|nasdaq|\bfed\b|chip(s|maker)?\b|earnings|bonds?/i.test(title))return 3
 return 1
}
const key=t=>t.normalize('NFKC').toLowerCase().replace(/^[【\[][^】\]]{1,12}[】\]]/,'').replace(/[^\p{L}\p{N}]/gu,'')
export function rank(x,now){
 const age=Math.max(0,(now-x.time)/H)
 const interest=/LLM|Agent|AI\b|开源|模型|半导体|NVIDIA|英伟达|AMD\b|HBM|Apple|GPU|Codex|NAS\b|Docker|Steam|GitHub|发布|重大|降息|监管|宣布/i.test(x.title)
 const hot=Math.min(1.6,Math.log10(1+Math.max(0,x.likes||0))*.42)
 return Math.min(10,Math.round((x.ai?.score??(4.6+Math.max(0,1.9-age*.08)+(interest?1.4:0)+(x.verified ? 0.8 : 0)+hot))*10)/10)
}
export function curate(parts,now=Date.now(),limits=[5,15,8,10,8,20,12,8,3,39]){
 const rows=[],excluded=[],groups=Array.from({length:11},()=>[]),tags=topics.map(()=>[])
 for(const part of parts)for(const x of part.items||[]){
  const u=safe(x.url)
  if(!u||!x.title||!Number.isInteger(x.section)||x.section<1||x.section>9)continue
  const y={...x,url:u,score:rank(x,now),copies:[],feed:part.id}
  if(!inWindow(y,now)){excluded.push({...y,reason:'超出时间窗或已过期'});continue}
  rows.push(y)
 }
 const known=new Map(),titles=new Map(),counts=new Map()
 const preferred=x=>x.section===8?4:x.section===7?3:x.section===9?0:x.section===1?1:2
 for(const x of rows.sort((a,b)=>preferred(b)-preferred(a)||b.score-a.score||b.time-a.time)){
  const title=key(x.title),canonical=x.url.split('#')[0].replace(/[?&]utm_[^&]+/g,'').replace(/\/$/,'')
  const id=x.section===5?x.region+title:canonical
  const old=known.get(id)||(title.length>=12&&x.section!==5&&titles.get(title))
  if(old){
   if(!old.copies.some(c=>c.url===x.url)&&old.url!==x.url)old.copies.push({source:x.source,url:x.url})
   if(x.topic!=null&&!tags[x.topic].includes(old))tags[x.topic].push(old)
   excluded.push({...x,reason:'同标题或链接合并'});continue
  }
  known.set(id,x);titles.set(title,x)
  if(x.topic!=null)tags[x.topic].push(x)
  const group=groups[x.section],k=x.section+'-'+(x.section===5?x.region:x.topic??x.source)
  const cap=x.section===5?10:x.section===9?3:x.section===1?4:limits[x.section]
  if(group.length>=limits[x.section]||(counts.get(k)||0)>=cap){excluded.push({...x,reason:'栏目配额或来源均衡'});continue}
  group.push(x);counts.set(k,(counts.get(k)||0)+1)
 }
 groups[5].sort((a,b)=>a.region.localeCompare(b.region)||a.rank-b.rank)
 const pool=groups.slice(1,5).flat().concat(groups[8]).filter(x=>!x.snapshot).sort((a,b)=>b.score-a.score||b.time-a.time)
 for(const cap of [2,5])for(const x of pool){
  if(groups[0].length>=limits[0])break
  if(!groups[0].includes(x)&&groups[0].filter(y=>y.section===x.section).length<cap)groups[0].push(x)
 }
 return {groups,tags,excluded,rows}
}
