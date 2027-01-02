import {receipt, calendar, decode, batch, diff, advance, restore, describe} from './model.mjs';

const $=id=>document.getElementById(id);
const today=()=>new Date().toISOString();
const zone='America/Los_Angeles';
const pt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const stamp=s=>!s?'—':s.length===10?s:pt.format(new Date(s));
const days=s=>Math.floor((Date.parse(stamp(today()).slice(0,10))-Date.parse(stamp(s).slice(0,10)))/86400000);
const mask=id=>id.slice(0,3)+' •••• '+id.slice(-4);
const text=(id,s)=>{$(id).textContent=s};
function el(tag,content='',cls=''){
  const n=document.createElement(tag);
  n.className=cls;
  n.textContent=content;
  return n;
}
function safe(fn){
  return async ev=>{
    try { await fn(ev); }
    catch(e){ alert(e instanceof Error?e.message:'操作未完成，请重试。'); }
  };
}
const click=(id,fn)=>$(id).addEventListener('click',safe(fn));
function message(s){ text('message',s); $('message').hidden=false; }
function listChanges(node,changes){
  for(const change of changes)node.append(el('div',change.text,'change'));
}
const latest=c=>c.history.at(-1)?.data||{};
const label=c=>(c.alias||latest(c).formType||'案件')+' · '+mask(c.id);
const sourceNames={details:'案件详情与事件',status:'状态与管辖地',location:'位置（可选）'};
const links={
  details:'https://my.uscis.gov/account/case-service/api/cases/',
  status:'https://my.uscis.gov/account/case-service/api/case_status/',
  location:'https://my.uscis.gov/secure-messaging/api/case-service/receipt_info/'
};
let db={cases:[],version:0}, selected='',tab='events',editing='',queue=[],plan=null;
const current=()=>db.cases.find(c=>c.id===selected);
async function read(){
  const {casesV1}=await chrome.storage.local.get('casesV1');
  return casesV1||{cases:[],version:0};
}
async function commit(cases,id){
  await navigator.locks.request('pt-cases-v1',async()=>{
    if(cases.length>100)throw Error('本机最多保存 100 个案件，请先备份并整理。');
    const fresh=await read();
    if(fresh.version!==db.version) throw Error('另一窗口已更新，请刷新看板后重试。');
    const next={cases,version:db.version+1};
    try { await chrome.storage.local.set({casesV1:next}); }
    catch { throw Error('未能写入 Chrome 本机存储。请先备份并检查可用空间。原数据未覆盖。'); }
    db=next;
  });
  selected=id;
  $('message').hidden=true;
  render();
}
function tile(parent,k,v,sub){
  const n=el('article');
  n.append(el('small',k),el('strong',v),el('small',sub));
  parent.append(n);
}
function line(parent,title,sub,detail){
  const n=el('div','','line');
  n.append(el('b',title),el('small',sub));
  if(detail)n.append(el('p',detail));
  parent.append(n);
  return n;
}
function logRow(parent,c,i){
  const h=c.history[i], prev=c.history[i-1];
  const changes=prev?diff(prev.data,h.data):[];
  const row=line(parent,!prev?'最早保留的快照':changes.length+' 个字段变化',stamp(h.at));
  listChanges(row,changes);
}
function timeline(c,d){
  const root=$('timeline');
  root.replaceChildren();
  for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  if(tab==='diff'){
    for(let i=c.history.length-1;i>=0;i--)logRow(root,c,i);
  } else if(tab==='events'){
    const created=e=>e.createdAtTimestamp||e.createdAt||e.eventTimestamp||e.eventDateTime;
    const rows=[...(d.events||[])].sort((a,b)=>(created(b)||'').localeCompare(created(a)||''));
    for(const e of rows){
      const when=e.eventTimestamp||e.eventDateTime;
      const added=e.createdAtTimestamp||e.createdAt;
      const later=added&&when&&stamp(added).slice(0,10)>stamp(when).slice(0,10);
      line(root,e.eventCode+(later?' · 后录入':''),'记录创建 '+stamp(added),'事件发生 '+stamp(when)+'　记录更新 '+stamp(e.updatedAtTimestamp||e.updatedAt));
    }
  } else {
    for(const n of d.notices||[])line(root,n.actionType||'通知',stamp(n.generationDate),n.appointmentDateTime?'预约时间 '+stamp(n.appointmentDateTime):'');
    for(const e of d.evidenceRequests||[])line(root,e.actionType||'补件记录',stamp(e.generationDate),'截止 '+stamp(e.expirationDate)+'　已回复 '+describe(e.isRespondedTo)+'　已关闭 '+describe(e.isClosed));
  }
  if(!root.childElementCount)root.append(el('p',c.seen.details?'本次保存的数据中没有此类记录。':'尚无相应数据，请先导入案件详情。'));
}
function render(){
  if(!current())selected=db.cases[0]?.id||'';
  const c=current();
  $('empty').hidden=!!c;
  $('active').hidden=!c;
  if(!c)return;
  $('cases').replaceChildren();
  for(const item of db.cases){
    const b=el('button',label(item));
    b.setAttribute('aria-pressed',String(c.id===item.id));
    b.onclick=()=>{selected=item.id;$('message').hidden=true;render()};
    $('cases').append(b);
  }
  const d=latest(c),u=d.updatedAtTimestamp||d.updatedAt;
  text('identity',[d.formType,mask(c.id),c.alias].filter(Boolean).join(' / '));
  text('state',d.statusTitle||(d.closed===true?'案件已关闭':c.checked?'尚未导入状态标题':'等待首次导入'));
  text('dates','递交日  '+(d.submissionDate||'—')+'　 ·　优先日  '+(c.pd||'—'));
  $('heroStats').replaceChildren();
  tile($('heroStats'),d.closed?'案件进度':'距递交',d.closed?'已关闭':d.submissionDate?days(d.submissionDate)+' 天':'—',d.currentActionCode||'状态代码未知');
  tile($('heroStats'),'管辖地',d.jurisdiction||'—',d.jurisdictionDescription||'暂无说明');
  tile($('heroStats'),'后台更新',u?stamp(u).slice(0,10):'—',u?stamp(u).slice(11)||'仅提供日期':'未获取');
  $('metrics').replaceChildren();
  tile($('metrics'),'FTA0 记录',d.events?.filter(e=>e.eventCode==='FTA0').length??'—','全部事件 '+(d.events?.length??'—'));
  tile($('metrics'),'补件记录',d.evidenceRequests?.length??'—','通知 '+(d.notices?.length??'—'));
  tile($('metrics'),'需要操作',describe(d.actionRequired),'已关闭 '+describe(d.closed));
  $('metrics').lastChild.classList.toggle('urgent',d.actionRequired===true);
  text('flags','位置 '+(d.location||'未知')+'　·　系统确认标记 '+describe(d.ackedByAdjudicatorAndCms));
  text('age',c.checked?days(c.checked)+' 天前':'暂无数据');
  text('checked','最近导入 '+stamp(c.checked));
  $('links').replaceChildren();
  for(const [key,url] of Object.entries(links)){
    const a=el('a',sourceNames[key]+' ↗');
    a.href=url+c.id;
    a.target='_blank';
    a.rel='noopener noreferrer';
    a.append(el('small',c.seen[key]?'导入于 '+stamp(c.seen[key]):'尚未导入'));
    $('links').append(a);
  }
  $('latest').replaceChildren();
  if(c.history.length)logRow($('latest'),c,c.history.length-1);
  else $('latest').append(el('p','还没有快照。'));
  timeline(c,d);
}
function edit(c){
  editing=c?.id||'';
  text('editorTitle',c?'编辑案件':'添加案件');
  $('number').value=editing;
  $('number').readOnly=!!c;
  $('alias').value=c?.alias||'';
  $('pd').value=c?.pd||'';
  $('remove').hidden=!c;
  $('editor').showModal();
}
click('add',()=>edit());
click('start',()=>edit());
click('edit',()=>edit(current()));
$('profile').onsubmit=safe(async ev=>{
  ev.preventDefault();
  const id=editing||receipt($('number').value);
  const old=db.cases.find(c=>c.id===id);
  if(old&&!editing)throw Error('该收据号已存在，请切换至相应案件。');
  const c={...(old||{id,history:[],seen:{}}),alias:$('alias').value.trim(),pd:$('pd').value?calendar($('pd').value):''};
  await commit(old?db.cases.map(x=>x.id===id?c:x):[...db.cases,c],id);
  $('editor').close();
});
click('remove',async()=>{
  if(!editing||!confirm('永久删除 '+mask(editing)+' 的本机案件和全部快照？'))return;
  await commit(db.cases.filter(c=>c.id!==editing),'');
  $('editor').close();
});
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();
for(const b of $('tabs').children)b.onclick=()=>{tab=b.dataset.tab;timeline(current(),latest(current()))};

function invalidate(){
  plan=null;
  $('save').disabled=true;
  $('preview').replaceChildren();
  text('pending','已暂存 '+queue.length+' 条。预览时会一并读取输入框内的结果。');
}
function showImport(){
  if(!$('importer').open){invalidate();$('importer').showModal();}
  $('raw').focus();
}
function enqueue(rows){
  if(queue.length+rows.length>50)throw Error('最多暂存 50 条结果。');
  rows.forEach(raw=>batchCheck(raw));
  queue.push(...rows);
  invalidate();
}
function batchCheck(raw){
  if(raw?.data!==null)batch([raw]);
}
$('importer').onclose=()=>{queue=[];$('raw').value='';invalidate()};
$('raw').oninput=invalidate;
click('import',showImport);
click('quick',showImport);
click('append',()=>{enqueue(decode($('raw').value));$('raw').value='';$('raw').focus()});
click('clear',()=>{queue=[];$('raw').value='';invalidate();$('raw').focus()});
click('choose',()=>$('files').click());
async function addFiles(files){
  if(!files.length)return;
  if(files.length>50||files.reduce((n,f)=>n+f.size,0)>4000000)throw Error('请一次选择不超过 50 个文件，共 4 MB 以内。');
  const rows=(await Promise.all(files.map(async f=>decode(await f.text())))).flat();
  if(!$('importer').open)return;
  enqueue(rows);
}
$('files').onchange=safe(async ev=>{
  const files=[...ev.target.files];ev.target.value='';await addFiles(files);
});
document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
document.addEventListener('drop',safe(async e=>{
  if(!e.dataTransfer.files.length)return;
  e.preventDefault();
  if($('editor').open||$('vault').open)return;
  showImport();await addFiles([...e.dataTransfer.files]);
}));
click('review',()=>{
  invalidate();
  const str=$('raw').value.trim();
  const {items,skipped}=batch([...queue,...(str?decode(str):[])]);
  const now=today();
  const results=items.map(item=>advance(db.cases.find(c=>c.id===item.id),item,now));
  for(const [i,result] of results.entries()){
    const n=line($('preview'),label(result.record),items[i].sources.map(k=>sourceNames[k]).join(' · '),
      result.first?'建立基线':result.changes.length?'发现变化':'无变化，仅更新检查时间');
    if(result.first)n.append(el('p',latest(result.record).statusTitle||latest(result.record).formType||'新案件'));
    else listChanges(n,result.changes);
  }
  if(skipped)$('preview').append(el('p','已忽略 '+skipped+' 个空响应，不覆盖历史。'));
  plan=results;
  $('save').disabled=false;
});
click('save',async()=>{
  if(!plan)return;
  const results=plan;
  $('save').disabled=true;
  plan=null;
  const cases=new Map(db.cases.map(c=>[c.id,c]));
  for(const r of results)cases.set(r.record.id,r.record);
  const changed=results.filter(r=>!r.first&&r.changes.length);
  const first=results.filter(r=>r.first).length;
  const focus=changed[0]||results.find(r=>r.record.id===selected)||results[0];
  await commit([...cases.values()],focus.record.id);
  $('importer').close();
  message('已保存 '+results.length+' 个案件 · 首次建档 '+first+' · 有变化 '+changed.length+' · 无变化 '+(results.length-changed.length-first));
  if(changed.length)await notify(changed.length).catch(()=>message('变更已保存，本机通知发送失败。请查看变更历史。'));
});

click('backup',()=>$('vault').showModal());
click('export',()=>{
  if(!db.cases.length)throw Error('暂无可备份的案件。');
  const blob=new Blob([JSON.stringify({format:'pt-uscis/1',cases:db.cases})],{type:'application/json'});
  const a=el('a');
  a.href=URL.createObjectURL(blob);
  a.download='pt-cases-'+stamp(today()).slice(0,10)+'.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
});
click('restore',()=>$('restoreFile').click());
$('restoreFile').onchange=safe(async ev=>{
  const file=ev.target.files[0];ev.target.value='';
  if(!file)return;
  if(file.size>12000000)throw Error('备份过大。');
  let backup;
  try { backup=JSON.parse(await file.text()); }
  catch { throw Error('不能解析，请检查备份文件格式。'); }
  const rows=restore(backup);
  const map=new Map(db.cases.map(c=>[c.id,c]));
  const count=rows.filter(r=>map.has(r.id)).length;
  if(!rows.length||!confirm('恢复 '+rows.length+' 个案件，其中 '+count+' 个同号案件将被覆盖。继续？'))return;
  rows.forEach(c=>map.set(c.id,c));
  await commit([...map.values()],rows[0].id);
  $('vault').close();
  message('已恢复 '+rows.length+' 个案件。');
});
const permission={permissions:['notifications']};
let enabled=false;
async function syncToggle(){
  enabled=await chrome.permissions.contains(permission);
  text('notify',enabled?'关闭本机通知':'开启本机通知');
}
click('notify',async()=>{
  if(enabled)await chrome.permissions.remove(permission);
  else await chrome.permissions.request(permission);
  await syncToggle();
  message(enabled?'已启用。仅在手动保存变更时发送本机通知。':'本机通知未启用。');
});
async function notify(n){
  if(!await chrome.permissions.contains(permission))return;
  const canvas=el('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#00685e';ctx.fillRect(0,0,128,128);
  ctx.fillStyle='white';ctx.font='bold 68px sans-serif';ctx.fillText('PT',21,87);
  await chrome.notifications.create({type:'basic',iconUrl:canvas.toDataURL(),title:'PT · 案件看板',message:n+' 个案件的本地快照有变化，请在看板核对。'});
}
safe(async()=>{
  if(location.protocol!=='chrome-extension:')throw Error('请从 Chrome 扩展图标打开看板。');
  document.body.hidden=false;
  db=await read();render();await syncToggle();
})();
