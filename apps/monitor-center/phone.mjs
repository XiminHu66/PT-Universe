import {usable,connect} from './connection.mjs'
import {WSDOTSite,VisaSite,validAt,pacific,weekendLabel,sourceURL,trafficDisplay,roadGlance,visaDate,tideEndpoint,decodeTides,nextTides} from './personal-view.mjs?v=45.1'
import {resourceSession,connectResources,RESOURCE_API,clearResourceSession} from '../resource-center/auth.mjs?v=4'
const $=id=>document.getElementById(id),note=s=>$('notice').textContent=s
const mk='pt.monitor.session.v1',pref='pt.phone.preferences.v41'
let personal=null,loaded=false,seq=0,deadline=0,busy=false,ready=false,loading=null
const showTime=at=>new Date(at).toLocaleString()
const formatPT=at=>pacific(at)+' 美西'
const el=(tag,content)=>Object.assign(document.createElement(tag),{textContent:content})
function badge(id,content,tone='muted'){const n=$(id);n.textContent=content;n.dataset.tone=tone}
function sourceStamp(row){
 return [validAt(row?.observedAt)?'数据读取 '+formatPT(row.observedAt):'尚无成功读取',validAt(row?.checkedAt)&&row.checkedAt!==row.observedAt?'最近检查 '+formatPT(row.checkedAt):''].filter(Boolean).join(' · ')
}
function renderRoadBrief(roads){
 const {rows,other}=roadGlance(roads)
 const list=$('roads-glance');list.replaceChildren()
 for(const r of rows){
  const li=el('li',''),head=el('div',''),id=el('b',r.road),direction=el('small',r.direction||'')
  li.className='road-brief';li.dataset.tone=r.tone;head.className='road-brief-head';head.append(id);if(r.direction)head.append(direction)
  li.append(head,el('strong',r.label))
  if(r.segment)li.append(el('span',r.segment))
  if(r.time)li.append(el('small',r.time))
  else if(['full','ramp','lane','construction','notices'].includes(r.kind))li.append(el('small','时间见原公告'))
  if(r.count)li.append(el('small','共 '+r.count+' 条'))
  list.append(li)
 }
 const m=$('roads-other')
 m.replaceChildren();m.hidden=!other
 if(other){
  m.append(el('b','其他重点 · '+other.road),el('span',[other.label,other.direction,other.segment,other.time||'时间见原公告'].filter(Boolean).join(' · ')))
 }
}
function renderPersonal(){
 const roads=trafficDisplay(personal?.traffic),visa=personal?.visaBulletin
 const window=weekendLabel(roads.windowStart,roads.windowEnd)
 $('roads-window').textContent=[window,'I‑5、I‑90、I‑405、SR‑520、SR‑522、SR‑99；不是全州路况。'].filter(Boolean).join(' · ')
 renderRoadBrief(roads)
 $('roads-source').href=sourceURL(roads.url,WSDOTSite)
 $('roads-time').textContent=loaded?sourceStamp(roads):''
 const count=Math.max(roads.events.length,Number.isSafeInteger(roads.total)&&roads.total>=0?roads.total:0)
 const roadLabel={ok:count?(roads.partial?'至少 ':'')+count+' 条相关公告':roads.partial?'仅部分覆盖':'未见匹配公告',stale:'旧记录',expired:'等待新周末',unavailable:'暂不可用',pending:loaded?'待首次检查':'待读取'}
 badge('roads-status',roadLabel[roads.state],roads.state==='ok'?(!count&&!roads.partial?'muted':'warn'):roads.state==='stale'||roads.state==='unavailable'?'warn':'muted')
 const list=$('roads-events')
 $('roads-list').hidden=!roads.events.length
 $('roads-summary').textContent='展开 '+roads.events.length+' 条公告'+(count>roads.events.length?' · 完整清单见 WSDOT':'')+' · 时间以原公告为准'
 list.replaceChildren()
 for(const event of roads.events){
  const row=el('li',''),kind=event.kind==='closure'?'封路':event.kind==='construction'?'施工':'公告'
  const link=el('a',kind+' · '+event.title),range=el('small',[
   event.road,event.timing==='verify'?'日期待看原公告':'',validAt(event.updatedAt)?'源站更新 '+formatPT(event.updatedAt):'',validAt(event.startAt)?'开始 '+formatPT(event.startAt):'',validAt(event.endAt)?'结束 '+formatPT(event.endAt):''
  ].filter(Boolean).join(' · '))
  link.href=sourceURL(event.url,WSDOTSite);link.target='_blank';link.rel='noopener noreferrer'
  row.append(link);if(range.textContent)row.append(range);list.append(row)
 }
 const visaValid=!!visa&&/^\d{4}-\d{2}$/.test(visa.month)&&validAt(visa.observedAt)
 const visaFresh=visaValid&&visa.status==='ok'
 badge('visa-status',visaValid?visa.month+(visaFresh?' 刊':' · 旧记录'):visa?.status==='unavailable'?'暂不可用':loaded?'待首次检查':'待读取',visaFresh?'ok':visa?'warn':'muted')
 $('visa-a').textContent=visaValid?visaDate(visa.finalAction):'—'
 $('visa-b').textContent=visaValid?visaDate(visa.datesForFiling):'—'
 $('visa-source').href=sourceURL(visa?.url,VisaSite)
 $('visa-time').textContent=loaded?sourceStamp(visa):''
 $('sample').textContent=loaded?'这里只读已保存的记录，不触发 WSDOT 或排期采集。':'连接监控中心后可以加载已保存的道路和排期记录。'
}
const tideKey='pt.monitor.tides.edmonds.v1'
let tide=null
try{tide=JSON.parse(sessionStorage.getItem(tideKey)||'null')}catch{}
function renderTide(){
 const rows=nextTides(tide),list=$('tide-values')
 list.replaceChildren();list.hidden=!rows.length
 badge('tide-status',rows.length?'潮位预报':'按需查询',rows.length?'ok':'muted')
 for(const row of rows){
  const pair=el('div',''),name=el('dt',row.type==='H'?'下次高潮':'下次低潮'),value=el('dd',pacific(row.at)),height=el('small',row.height.toFixed(2)+' ft · MLLW')
  value.append(height);pair.append(name,value);list.append(pair)
 }
 $('tide-time').textContent=rows.length?'NOAA 预报读取 '+formatPT(tide.checkedAt)+' · 时间为美西。潮位预报不是海况或安全预警。':'只在点击查询时访问 NOAA。不后台刷新。潮位预报不是海况或安全预警。'
}
$('tide-read').onclick=async()=>{
 const button=$('tide-read')
 if(button.disabled)return
 if(nextTides(tide).length===2){renderTide();return}
 button.disabled=true;$('tide-time').textContent='正在查询 NOAA…'
 try{
  const r=await fetch(tideEndpoint(),{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)})
  if(!r.ok)throw Error('NOAA 读取失败')
  tide=decodeTides(await r.json())
  try{sessionStorage.setItem(tideKey,JSON.stringify(tide))}catch{}
  renderTide()
 }catch{
  renderTide();$('tide-time').textContent='暂时读不到 NOAA 预报，可打开 NOAA 官方站点查看。'
 }finally{button.disabled=false}
}
renderTide();renderPersonal()
function sessions(){
 const mon=usable(sessionStorage.getItem(mk)),res=!!resourceSession()
 $('sessions').textContent='监控中心 · '+(mon?'已登录':'未连接')+'　资源概览 · '+(res?'已登录':'未连接')
 $('monitor').textContent=mon?'重新登录监控中心':'登录监控中心'
 $('resource').textContent=res?'重新登录资源概览':'登录资源概览'
 $('read').disabled=!res
 $('reload').disabled=!mon||!!loading
 $('revoke').disabled=!mon||!ready
 $('pair').textContent=busy?'正在生成…':!mon?'先登录监控中心':!res?'继续登录资源概览':'生成配对码'
 $('pair').disabled=busy
 return {mon,res}
}
const guard=fn=>async e=>{e?.preventDefault();try{await fn()}catch(x){note(x.message||'连接失败');$('hint').textContent=x.message||'连接失败'}}
function prefs(){
 const days=Number($('days').value),minutes=Number($('minutes').value)
 sessionStorage.setItem(pref,JSON.stringify({days,minutes}))
 return {days,minutes}
}
function login(kind){
 prefs()
 sessionStorage.setItem('pt.phone.return.v41',JSON.stringify({kind,until:Date.now()+600000}))
 note('正在跳转，请在当前标签页继续…')
 if(kind==='monitor')connect();else connectResources(true)
}
$('monitor').onclick=guard(()=>login('monitor'))
$('resource').onclick=guard(()=>login('resource'))
async function api(op,body={}){
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),15000)
 try{
 const r=await fetch(RESOURCE_API.replace(/resources$/,'phone/')+op,{method:'POST',credentials:'omit',cache:'no-store',headers:{authorization:'Bearer '+sessionStorage.getItem(mk),'content-type':'application/json'},body:JSON.stringify(body),signal:c.signal})
 if(r.status===401){sessionStorage.removeItem(mk);ready=false;loaded=false;personal=null;renderPersonal();sessions();throw Error('监控中心会话失效，点配对区按钮重新登录')}
 if(r.status===403){clearResourceSession();sessions();throw Error('资源会话失效，请重新登录资源概览')}
 if(r.status>=500)throw Error('后台暂不可用（HTTP '+r.status+'），请点检查设备状态重试')
 const d=await r.json();if(!r.ok)throw Error(d.error||'请求失败');return d
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('网络连接失败或超时，请点检查设备状态重试');throw e}
 finally{clearTimeout(timer)}
}
function clearCode(){$('code').hidden=$('again').hidden=true;$('code').value='';deadline=0;seq++}
async function sync(){
 const {mon,res}=sessions()
 if(!mon){ready=false;loaded=false;personal=null;renderPersonal();note('管理个人记录需要登录监控中心。已配对的手机可独立同步。');return}
 if(loading)return loading
 loading=(async()=>{
 const d=await api('settings')
 personal=d.personal;loaded=true
 $('device').textContent=d.expires>Date.now()?'设备授权至 '+new Date(d.expires).toLocaleString():'未配对或已过期'
 ready=true;sessions();renderPersonal()
 if(!busy&&!deadline)note(res?'两项网页授权已就绪。已有配对无需更改。':'资源网页会话未连接。手机配对不受影响。')
 })()
 try{await loading}finally{loading=null;sessions()}
}
$('check').onclick=guard(async()=>{clearCode();$('hint').textContent='';await sync()})
$('reload').onclick=guard(sync)
$('copy').onclick=guard(async()=>{
 const r=await fetch('./PT-Monitor-4.txt?v=45.1',{cache:'no-store'})
 const s=await r.text();if(!r.ok||!s.startsWith('// Variables'))throw Error('脚本尚未发布')
 try{await navigator.clipboard.writeText(s);note('脚本已复制，请粘贴到 Scriptable')}catch{$('src').hidden=false;$('src').value=s;$('src').select();note('请全选并复制脚本')}
})
async function copyCode(){
 if(!deadline||Date.now()>=deadline){clearCode();throw Error('配对码已到期，请重新生成')}
 const code=$('code');code.select()
 try{await navigator.clipboard.writeText(code.value);note('配对码已复制，请在 Scriptable 中选择配对')}catch{code.focus();code.select();note('请长按配对码，全选并复制')}
}
$('again').onclick=guard(copyCode)
$('pair').onclick=guard(async()=>{
 if(busy)return
 const {mon,res}=sessions()
 if(!mon||!res)return login(mon?'resource':'monitor')
 for(const k of ['days','minutes'])if(!$(k).reportValidity())return
 clearCode();busy=true;sessions()
 try{
 const chosen=prefs()
 $('hint').textContent='正在生成一次性配对码…'
 const d=await api('pair',{...chosen,resource:resourceSession()})
 if(!/^[a-f0-9]{64}$/.test(d.code)||!d.deadline)throw Error('服务版本未同步，请稍后刷新')
 $('code').hidden=$('again').hidden=false;$('code').value=d.code;deadline=d.deadline
 $('hint').textContent='配对码到期 '+new Date(deadline).toLocaleTimeString()+' · 兑换后授权 '+d.days+' 天'
 const current=seq;setTimeout(()=>{if(current===seq){clearCode();$('hint').textContent='配对码已到期，如未兑换请重新生成'}},Math.max(0,deadline-Date.now()))
 await copyCode()
 }finally{busy=false;sessions()}
})
$('revoke').onclick=guard(async()=>{if(!confirm('撤销当前设备和待用配对码？'))return;await api('revoke');clearCode();$('hint').textContent='';$('device').textContent='未配对';note('设备已撤销')})
let report=''
$('read').onclick=guard(async()=>{
 $('read').disabled=true;$('report').disabled=true;note('读取官方用量中…');$('usage').replaceChildren()
 try{
 const r=await fetch(RESOURCE_API+'/auto?provider=cloudflare',{headers:{authorization:'Bearer '+resourceSession()},cache:'no-store'})
 if(!r.ok)throw Error('读取失败，请重新连接资源概览')
 const data=await r.json(),day=new Date().toISOString().slice(0,10)
 const rows=[['requests','Workers',100000],['kv-read','KV 读',100000],['kv-write','KV 写',1000],['kv-delete','KV 删',1000],['kv-list','KV 列举',1000],['d1-read','D1 读',5000000],['d1-write','D1 写',100000]]
 report=day+' UTC\n'
 for(const [id,name,limit] of rows){
 const q=data.quotas?.find(x=>x.id==='cf-'+id&&x.observedAt?.startsWith(day)&&Number.isFinite(x.used))
 const row=document.createElement('div'),title=document.createElement('span'),n=document.createElement('b')
 title.textContent=name
 const ratio=q?q.used*100/limit:null
 n.textContent=q?q.used.toLocaleString()+' / '+limit.toLocaleString()+' · '+ratio.toFixed(1)+'%':'待核实'
 n.style.color=!q?'#707888':ratio>=85?'#c23824':ratio>=70?'#985800':'#154490'
 row.append(title,n);$('usage').append(row);report+=name+' '+n.textContent+' '+(q?.observedAt||'')+'\n'
 }
 const time=document.createElement('small');time.textContent='最近检查 '+(data.status?.checkedAt||'未知')+' · '+(data.status?.state||'未知');$('usage').append(time);$('report').disabled=false;note('已读取。缺失项目请到 Cloudflare 核实。')
 }finally{$('read').disabled=false}
})
$('report').onclick=guard(async()=>{await navigator.clipboard.writeText(report);note('已复制用量与采样时间，不含账号和令牌')})
function restore(){
 if(deadline&&Date.now()>=deadline)clearCode()
 const {mon,res}=sessions()
 if(!mon||!res){clearCode();$('hint').textContent='请在当前标签页完成两项登录'}
 if(!ready&&mon)guard(sync)()
 renderPersonal();renderTide()
}
window.addEventListener('pageshow',e=>{if(e.persisted)restore()})
document.addEventListener('visibilitychange',()=>{if(!document.hidden)restore()})
guard(async()=>{
 const x=JSON.parse(sessionStorage.getItem(pref)||'null')
 if(x)for(const k of ['days','minutes'])if(x[k])$(k).value=x[k]
 await sync()
})()

const probe=guard(async()=>{
 const key=resourceSession()
 if(!key)return login('resource')
 $('probe').disabled=true
 try{
  $('sources').replaceChildren()
  $('pollStatus').textContent='正在读取后台记录…'
  const r=await fetch(RESOURCE_API.replace(/resources$/,'phone/status'),{credentials:'omit',cache:'no-store',headers:{authorization:'Bearer '+key},signal:AbortSignal.timeout(15000)})
  if(r.status===401){clearResourceSession();sessions();$('pollStatus').textContent='请重新登录资源概览，手机设备授权不受影响。';return}
  if(!r.ok)throw Error()
  const {live,expires,attemptAt}=await r.json(),status={ok:'正常',partial:'部分覆盖或下限',authorization_required:'上游权限不足或凭据已过期',needs_authorization:'缺少后台凭据',missing_limit:'缺少套餐基准',inventory_unavailable:'账单可读，但缺少仓库可见性清单',unavailable:'接口暂时不可用',rate_limited:'上游限流',response_too_large:'响应超限'}
  const now=Date.now(),incomplete=attemptAt>(live?.at||0)
  $('pollStatus').textContent=expires<=now?'没有有效的手机授权。请先配对。':incomplete
   ?(now-attemptAt<=180000?'后台正在采样 · ':'后台采样未完成 · ')+showTime(attemptAt)+(live?'；上次完成 '+showTime(live.at):'')
   :!live?'已授权，等待首次计划采样。':(now-live.at>2100000?'计划采样延迟 · ':'最近采样完成 · ')+showTime(live.at)
  if(!live)return
  for(const [id,name,metrics] of [['cloudflare','Cloudflare',{'cf-requests':'请求','cf-kv-write':'KV 写','cf-d1-read':'D1 读'}],['billing','GitHub Actions',{'gh-compute-usage':'月度用量'}],['storage','GitHub 存储',{'gh-artifacts':'产物','gh-cache':'缓存'}],['browser','Browser',{'cf-browser':'会话用量'}]]){
   const box=document.createElement('div'),b=document.createElement('b'),v=document.createElement('span'),health=live.health?.[id]
   b.textContent=name;v.textContent=status[health?.state]||'待采样'
   if(health?.state!=='ok')v.className='warn'
   box.append(b,v)
   for(const [k,title] of Object.entries(metrics)){
    const detail=document.createElement('small'),at=live.times?.[k],n=live.values?.[k]
    detail.textContent=title+' · '+(at&&Number.isFinite(n)?(n>=100||live.lower?.includes(k)?'≥':'')+n.toFixed(1)+'% · '+showTime(at):'尚无读数')
    box.append(detail)
   }
   $('sources').append(box)
  }
 }catch{$('pollStatus').textContent='暂时无法读取后台记录，请稍后重试。'}finally{$('probe').disabled=false}
})
$('probe').onclick=probe
if(resourceSession())probe()
