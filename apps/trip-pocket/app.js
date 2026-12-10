'use strict';
const $=s=>document.querySelector(s);
const fields=['title','type','time','zone','code','address','parking','note'];
let db,rows=[],editing=null,editingVersion=0,day='';
const status=text=>$('#message').textContent=text;
const handle=fn=>async(...args)=>{try{await fn(...args)}catch(e){status(e.message);if($('#editor').open)alert(e.message)}};
function el(tag,text){const node=document.createElement(tag);node.textContent=text;return node}
function button(text,fn){const b=el('button',text);b.onclick=handle(fn);return b}
function localTime(zone){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute}
function validate(r){
 if(!r||typeof r.id!=='string'||!Number.isFinite(r.updated))throw Error('行程格式无效');
 if(r.deleted)return;
 if(r.end&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.end)||r.end<r.time))throw Error('结束时间应晚于开始时间');
 if(fields.some(k=>typeof r[k]!=='string')||!r.title.trim()||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(r.time))throw Error('请检查行程时间和地点');
 localTime(r.zone);
 if(r.ticket&&(!/^data:(application\/pdf|image\/(jpeg|png));base64,[A-Za-z0-9+/=]+$/.test(r.ticket)||r.ticket.length>14_000_000))throw Error('不支持的票券或附件过大');
}
function transact(mode,action){return new Promise((resolve,reject)=>{const tx=db.transaction('cards',mode);let value;action(tx.objectStore('cards'),v=>value=v,tx);tx.oncomplete=()=>resolve(value);tx.onerror=tx.onabort=()=>reject(tx.error||Error('保存失败，记录可能已在其他页面修改'))})}
async function refresh(){rows=await transact('readonly',(s,set)=>{const r=s.getAll();r.onsuccess=()=>set(r.result)});render()}
async function putMany(items,expected){items.forEach(validate);await transact('readwrite',(store,set,tx)=>{for(const item of items){const q=store.get(item.id);q.onsuccess=()=>{if(expected!==undefined&&(q.result?.updated||0)!==expected){tx.abort();return}if(!q.result||item.updated>q.result.updated)store.put(item)}}});await refresh()}
function render(){
 const all=rows.filter(r=>!r.deleted).sort((a,b)=>a.time.localeCompare(b.time));
 const current=all.filter(r=>r.time<=localTime(r.zone)&&r.end>=localTime(r.zone));
 const dates=[...new Set([...all.map(r=>r.time.slice(0,10)),...current.map(r=>localTime(r.zone).slice(0,10))])].sort();
 const next=all.find(r=>r.pinned)||all.find(r=>r.time>=localTime(r.zone));
 if(!dates.includes(day))day=current.length&&!next?.pinned?localTime(current[0].zone).slice(0,10):(next||all.at(-1))?.time.slice(0,10)||'';
 $('#days').replaceChildren(...dates.map(d=>{const b=button(d,()=>{day=d;render()});b.setAttribute('aria-pressed',String(d===day));return b}));
 const cards=$('#cards');cards.replaceChildren();
 if(!all.length){cards.append(el('p','还没有行程。先添加取车、入住或活动，确认号和票券会保存在这台设备。'));return}
 for(const r of all.filter(x=>x.time.startsWith(day)||(x.time.slice(0,10)<=day&&x.end?.slice(0,10)>=day)).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))){
  const a=el('article','');if(r===next)a.className='next';
  a.append(el('small',(r.pinned?'置顶 · ':r===next?'下一站 · ':'')+r.type+' · '+r.time.slice(11)+' · '+r.zone),el('h2',r.title));
  for(const [key,label] of [['address','地址'],['parking','停车入口'],['note','备注']])if(r[key])a.append(el('p',label+' · '+r[key]));
  const controls=el('div','');controls.className='actions';
  if(r.code)controls.append(button('出示确认号',()=>{$('#passName').textContent=r.title;$('#passCode').textContent=r.code;$('#pass').showModal()}));
  if(r.address||r.parking){const link=el('a','导航 ↗');link.className='action';link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(r.parking||r.address);link.target='_blank';link.rel='noopener';controls.append(link)}
  if(r.ticket){const link=el('a','打开票券');link.className='action';const [meta,data]=r.ticket.split(',');const blob=new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:meta.slice(5,-7)});link.onclick=e=>{e.preventDefault();const url=URL.createObjectURL(blob);window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),120000)};link.href='#ticket';controls.append(link)}
  controls.append(button('编辑',()=>edit(r)),button('删除',async()=>{if(confirm('删除这张行程卡？'))await putMany([{id:r.id,updated:Date.now(),deleted:true}],r.updated)}));
  a.append(controls);cards.append(a)
 }
}
function edit(r){editing=r?.id||null;editingVersion=r?.updated||0;const f=$('#form');f.reset();for(const k of fields)if(r)f.elements[k].value=r[k];f.elements.end.value=r?.end||'';f.elements.pinned.checked=!!r?.pinned;if(!r)f.elements.time.value=localTime(f.elements.zone.value);$('#editor').showModal()}
$('#add').onclick=()=>edit(null);$('#cancel').onclick=()=>$('#editor').close();$('#closePass').onclick=()=>$('#pass').close();
$('#form').onsubmit=handle(async e=>{e.preventDefault();const f=e.target;const card={id:editing||crypto.randomUUID(),updated:Date.now(),end:f.elements.end.value,pinned:f.elements.pinned.checked,ticket:f.elements.removeTicket.checked?'':rows.find(r=>r.id===editing)?.ticket||''};for(const k of fields)card[k]=f.elements[k].value.trim();
 const file=f.elements.ticket.files[0];if(file){if(file.size>10*1024**2)throw Error('票券超过 10 MB');card.ticket=await new Promise((ok,no)=>{const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=no;reader.readAsDataURL(file)})}
 await putMany([card],editingVersion);day=card.time.slice(0,10);render();$('#editor').close();status('已保存到本机')});
$('#backup').onclick=handle(async()=>{await refresh();const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,cards:rows})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='出行随身卡.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)});
$('#restore').onchange=handle(async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;const data=JSON.parse(await file.text());if(data.version!==1||!Array.isArray(data.cards))throw Error('请选择行程备份文件');await putMany(data.cards);status('行程与票券已合并')});
$('#clear').onclick=handle(async()=>{if(confirm('清除这台设备的所有行程和票券？')){await transact('readwrite',s=>s.clear());await refresh()}});
addEventListener('pageshow',()=>{if(db)refresh().catch(e=>status(e.message))});
(async()=>{db=await new Promise((ok,no)=>{const q=indexedDB.open('pt-trip-pocket',1);q.onupgradeneeded=()=>q.result.createObjectStore('cards',{keyPath:'id'});q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});await refresh();
 await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;$('#offline').textContent='本机可离线打开 · 行程时间按目的地显示';
})().catch(e=>{$('#offline').textContent='离线准备未完成 · '+e.message});
