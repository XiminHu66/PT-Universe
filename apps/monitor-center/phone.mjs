import {connected,connect} from './connection.mjs'
import {resourceSession,connectResources,RESOURCE_API} from '../resource-center/auth.mjs?v=4'
const $=id=>document.getElementById(id),note=s=>$('notice').textContent=s
const mon=connected(),res=!!resourceSession()
$('sessions').textContent='监控中心 · '+(mon?'已登录':'未连接')+'　资源概览 · '+(res?'已登录':'未连接')
$('monitor').disabled=mon;$('resource').disabled=res;$('read').disabled=!res
$('monitor').onclick=()=>connect()
$('resource').onclick=()=>connectResources(true)
const guard=fn=>async e=>{e?.preventDefault();try{await fn()}catch(x){note(x.message||'连接失败')}}
async function api(op,body={}){
 const r=await fetch(RESOURCE_API.replace(/resources$/,'phone/')+op,{method:'POST',credentials:'omit',cache:'no-store',headers:{authorization:'Bearer '+sessionStorage.getItem('pt.monitor.session.v1'),'content-type':'application/json'},body:JSON.stringify(body)})
 const d=await r.json();if(!r.ok)throw Error(d.error||'请重新登录');return d
}
let seq=0
function clearCode(){$('code').hidden=true;$('code').value='';seq++}
$('copy').onclick=guard(async()=>{
 const r=await fetch('./PT-Monitor-4.txt',{cache:'no-store'})
 const s=await r.text();if(!r.ok||!s.startsWith('// Variables'))throw Error('脚本尚未发布')
 try{await navigator.clipboard.writeText(s);note('脚本已复制，请粘贴到 Scriptable')}catch{$('src').hidden=false;$('src').value=s;$('src').select();note('请全选并复制脚本')}
})
$('pair').onclick=guard(async()=>{
 clearCode();const {code}=await api('pair',{resource:resourceSession()})
 $('code').hidden=false;$('code').value=code;$('code').select()
 const current=seq;setTimeout(()=>{if(current===seq)clearCode()},300000)
 try{await navigator.clipboard.writeText(code);note('配对码已复制，5 分钟有效')}catch{note('请复制已选中的配对码')}
})
$('revoke').onclick=guard(async()=>{if(!confirm('撤销当前设备和待用配对码？'))return;await api('revoke');clearCode();$('device').textContent='未配对';note('设备已撤销')})
const fields=['route','price','month','date']
$('edit').onsubmit=guard(async()=>{await api('save',Object.fromEntries(fields.map(k=>[k,$(k).value.trim().toUpperCase()])));note('已保存。手机运行脚本可立即读取。')})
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
if(mon)guard(async()=>{
 const d=await api('settings');for(const k of fields)$(k).value=d.manual?.[k]||''
 $('device').textContent=d.expires>Date.now()?'授权至 '+new Date(d.expires).toLocaleString():'未配对'
 $('pair').disabled=!res;$('revoke').disabled=$('save').disabled=false
 note(res?'可以配对和编辑':'可以编辑，配对前还需连接资源概览')
})()
else note('请先登录监控中心')
