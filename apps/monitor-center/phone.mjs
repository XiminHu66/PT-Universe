import {usable,connect} from './connection.mjs'
import {resourceSession,connectResources,RESOURCE_API,clearResourceSession} from '../resource-center/auth.mjs?v=4'
const $=id=>document.getElementById(id),note=s=>$('notice').textContent=s
const mk='pt.monitor.session.v1',pref='pt.phone.preferences.v41'
const fields=['route','price','month','date']
let saved=null,watch=null
const showTime=at=>new Date(at).toLocaleString()
function record(){
 const v=Object.fromEntries(fields.map(k=>[k,$(k).value.trim().toUpperCase()]))
 v.route=v.route.replace(/\s*(?:→|–|—)\s*/,'-')
 return v
}
function preview(){
 const v=record()
 $('shoppingValue').textContent=watch?watch.shopping+' 件':'待同步'
 $('hotelValue').textContent=watch?'共 '+watch.hotel+' 单':'订后报价'
 $('offers').textContent=watch?(watch.due?'24h 内截止':watch.offers+' 条机会'):'待同步'
 $('routeValue').textContent=v.route.replace('-',' → ')||'航线'
 $('priceValue').textContent=v.price?'$'+v.price:'待设置'
 $('monthValue').textContent=v.month?v.month+' · EB-1 A':'EB-1 中国 · 表 A'
 $('dateValue').textContent=v.date||'待设置'
 $('previewState').textContent=dirty?'未保存':ready?'已读取':'未连接'
 $('undo').disabled=!ready||!dirty
 if(ready){
 $('sample').textContent=watch?'商品和酒店快照 · '+showTime(watch.at)+(Date.now()-watch.at>3600000?'（旧记录）':''):'暂无商品或酒店快照，请先运行已配对的手机脚本。'
 $('saveState').textContent=dirty?'仅预览，尚未保存。':saved?.at?'上次保存 · '+showTime(saved.at):'每行两项一起填写，清空后保存会删除对应记录。'
 }
}
function resetEdit(){
 for(const k of fields)$(k).value=saved?.[k]||''
 dirty=false;preview()
}
let seq=0,deadline=0,busy=false,ready=false,dirty=false,loading=null
function sessions(){
 const mon=usable(sessionStorage.getItem(mk)),res=!!resourceSession()
 $('sessions').textContent='监控中心 · '+(mon?'已登录':'未连接')+'　资源概览 · '+(res?'已登录':'未连接')
 $('monitor').textContent=mon?'重新登录监控中心':'登录监控中心'
 $('resource').textContent=res?'重新登录资源概览':'登录资源概览'
 $('read').disabled=!res
 $('save').disabled=$('revoke').disabled=!mon||!ready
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
 if(r.status===401){sessionStorage.removeItem(mk);ready=false;sessions();throw Error('监控中心会话失效，点配对区按钮重新登录')}
 if(r.status===403){clearResourceSession();sessions();throw Error('资源会话失效，请重新登录资源概览')}
 if(r.status>=500)throw Error('后台暂不可用（HTTP '+r.status+'），请点检查设备状态重试')
 const d=await r.json();if(!r.ok)throw Error(d.error||'请求失败');return d
 }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('网络连接失败或超时，请点检查设备状态重试');throw e}
 finally{clearTimeout(timer)}
}
function clearCode(){$('code').hidden=$('again').hidden=true;$('code').value='';deadline=0;seq++}
async function sync(){
 const {mon,res}=sessions()
 if(!mon){ready=false;note('管理个人记录需要登录监控中心。已配对的手机可独立同步。');return}
 if(loading)return loading
 loading=(async()=>{
 const d=await api('settings')
 saved=d.manual;watch=d.watch;if(!dirty)resetEdit()
 $('device').textContent=d.expires>Date.now()?'设备授权至 '+new Date(d.expires).toLocaleString():'未配对或已过期'
 ready=true;sessions();preview()
 if(!busy&&!deadline)note(res?'两项网页授权已就绪。已有配对无需更改。':'资源网页会话未连接。手机配对不受影响。')
 })()
 try{await loading}finally{loading=null}
}
$('check').onclick=guard(async()=>{clearCode();$('hint').textContent='';await sync()})
$('edit').oninput=()=>{dirty=true;preview()}
$('undo').onclick=resetEdit
$('reload').onclick=guard(sync)
for(const [id,keys] of [['clearFlight',['route','price']],['clearVisa',['month','date']]]){
 $(id).onclick=()=>{for(const k of keys)$(k).value='';dirty=true;preview()}
}
for(const [id,file,marker,label] of [
 ['copy','PT-Monitor-4.txt?v=454','// PT Monitor 4.5.4 •','中号 PT Monitor 4.5.4'],
 ['copyLarge','PT-Board-Large.txt?v=110','// PT Board 1.1 • large','大号 PT Board 1.1']
]){
 $(id).onclick=guard(async()=>{
  const src=$('src')
  src.hidden=true;src.value=''
  $('copy').disabled=$('copyLarge').disabled=true
  try{
   const code=fetch('./'+file,{cache:'no-store',credentials:'omit',redirect:'error'}).then(async r=>{
    const s=await r.text()
    if(!r.ok||!s.startsWith('// Variables')||!s.includes(marker)||!s.trim().endsWith('Script.complete()'))throw Error(label+' 暂未发布，请刷新后重试')
    return s
   })
   try{
    // Safari needs the clipboard call within the tap, before the fetch resolves.
    if(typeof ClipboardItem!=='undefined'&&navigator.clipboard?.write){
     await navigator.clipboard.write([new ClipboardItem({'text/plain':code.then(s=>new Blob([s],{type:'text/plain'}))})])
    }else await navigator.clipboard.writeText(await code)
    note(label+' 已复制，'+(id==='copyLarge'?'请新建 PT Board，保留中号脚本':'请粘贴到 PT Monitor'))
   }catch{
    src.value=await code;src.hidden=false;src.focus();src.select();src.setSelectionRange(0,src.value.length)
    note(label+' 已选中，请长按复制')
   }
  }finally{$('copy').disabled=$('copyLarge').disabled=false}
 })
}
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
$('edit').onsubmit=guard(async()=>{
 if(!ready||loading)return note('请先读取已存记录')
 const v=record()
 if((v.route||v.price)&&(!/^[A-Z]{3}-[A-Z]{3}$/.test(v.route)||!/^\d{1,5}(\.\d{1,2})?$/.test(v.price)))return note('请同时填写航线和美元总价，例如 SEA-DFW 和 299')
 if(!!v.month!==!!v.date)return note('请同时填写公告月份和日期，或将两项都清空')
 if(((saved?.route&&!v.route)||(saved?.month&&!v.month))&&!confirm('确认删除已清空的记录？'))return
 $('save').disabled=true
 try{
 await api('save',v)
 saved={...v,at:Date.now()};dirty=JSON.stringify(record())!==JSON.stringify(v);preview()
 note(dirty?'已保存上一版，当前更改待保存':'已保存。手机运行脚本并点「立即同步并检查用量」。')
 }finally{sessions()}
})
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
