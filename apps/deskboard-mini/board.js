'use strict';
const $=id=>document.getElementById(id), dialog=document.querySelector('dialog');
const api='https://pt-universe-api.summer07-nanjolno.workers.dev/api/';
function read(k,f){try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}}
function save(k,v){localStorage.setItem(k,JSON.stringify(v))}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const pt='America/Los_Angeles',et='America/New_York';
const day=(d=new Date(),timeZone=pt)=>new Date(d).toLocaleDateString('sv-SE',{timeZone});
const hm=(d=Date.now(),timeZone=pt)=>new Date(d).toLocaleTimeString('en-GB',{timeZone,hour:'2-digit',minute:'2-digit'});
const stamp=d=>d?(day(d)===day()?'':day(d).slice(5)+' ')+hm(d):'—';
const themes={
'雾白':['#edf1f7','#ffffff','#192b45','#5b6d86','#305dba'],
'暖杏':['#f1eadd','#fffcf6','#3c302a','#806d5b','#a25430'],
'松绿':['#dceae2','#f6fcf7','#18372e','#506f62','#216e53'],
'晴蓝':['#dfebfe','#f9fbff','#142d55','#526b8e','#305cb4'],
'石墨':['#181a20','#252931','#f6f7fd','#aeb7c9','#79b4ff'],
'深海':['#091528','#122139','#edf4ff','#a2b7d2','#63d8c4']};
const paths={market:'M3 19h18M4 15l5-6 4 4 7-9m-6 0h6v6',bell:'M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0',code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',feed:'M5 5h16v13q0 3-3 3H5q-3 0-3-3V9h3v9M9 9h8m-8 4h8m-8 4h5',refresh:'M20 10A8 8 0 1 0 20 15M20 4v6h-6',sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',gear:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',edit:'M3 17l13-13 4 4-13 13H3zM13 7l4 4'};
const glyph={market:'📈',bell:'🔔',code:'💻',feed:'🗞️',gear:'⚙️',edit:'✎',refresh:'↻',sun:'☀️'};
let pref=read('mini.pref',{}),tasks=read('mini.tasks',[]),wallet=read('mini.quota',null),snapshot=read('mini.balance',null);
function apply(){
 const selected=themeNow();
 const t=themes[selected]||themes.雾白,dark=['石墨','深海'].includes(selected);
 document.body.dataset.theme=selected;
 document.body.dataset.space=pref.space||'舒适';
 document.body.classList.toggle('plain',pref.plain===true);
 document.body.classList.toggle('focus',pref.focus===true);
 document.body.classList.toggle('nospark',pref.nospark===true);
 document.body.classList.toggle('serif',pref.serif===true);
 document.body.classList.toggle('dense',pref.dense===true);
 const [up,down]=dark?['#52dfb0','#ff8993']:['#008467','#cb3949'];
 const ratio=Number(pref.split)||46;
 for(const [k,v] of Object.entries({bg:t[0],card:t[1],ink:t[2],muted:t[3],a:pref.color||t[4],up:pref.red?down:up,down:pref.red?up:down,size:(pref.size||16)+'px',ratio:ratio+'fr',other:100-ratio+'fr'}))document.body.style.setProperty('--'+k,v);
 document.querySelector('meta[name=theme-color]').content=t[0];
 document.querySelectorAll('i[data-icon]').forEach(i=>{
 const k=i.dataset.icon;
 i.innerHTML=pref.icons==='简洁'&&['market','bell','code','feed'].includes(k)?'':pref.icons==='彩色'?glyph[k]:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
 });
 styleBoard();save('mini.pref',pref);
}
function modal(title,html){dialog.className='';$('title').textContent=title;$('panel').innerHTML=html;if(!dialog.open)dialog.showModal()}
$('close').onclick=()=>dialog.close();
let toastTimer;
function toast(s){const x=document.querySelector('output');x.textContent=s;x.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.hidden=true,3000)}
function themeNow(){return pref.night&&(hm()>='20:00'||hm()<'07:00')?'深海':pref.theme||'雾白'}
function settings(){
 const options=(k,title,list,value)=>'<label>'+title+'<select id="'+k+'">'+list.map(v=>'<option '+(v==value?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
 const check=(k,t)=>'<label>'+t+'<input id="'+k+'" type="checkbox" '+(pref[k]?'checked':'')+'></label>';
 modal('看板设置','<div class="tune"><div><h4>外观</h4><div class="swatches">'+Object.entries(themes).map(([k,t])=>'<button data-theme="'+k+'" class="'+(k===(pref.theme||'雾白')?'chosen':'')+'" style="--sw:'+t[0]+';--tone:'+t[4]+'">'+k+'</button>').join('')+'</div>'+
 '<label>强调色<input type="color" id="color" value="'+(pref.color||themes[pref.theme||'雾白'][4])+'"></label>'+options('icons','图标风格',['线条','彩色','简洁'],pref.icons)+check('night','夜间深色 · 20:00–07:00 PT')+check('plain','隐藏时钟插画')+check('serif','新闻使用宋体')+'</div><div><h4>信息密度</h4>'+
 options('size','行情与新闻字号',[15,16,17,18],pref.size||16)+options('split','行情宽度 %',[42,46,50],pref.split||46)+options('space','日程区高度',['紧凑','舒适','加大'],pref.space||'舒适')+check('focus','隐藏额度，扩大便签')+check('dense','新闻仅显示一行')+check('red','红涨绿跌')+check('nospark','隐藏日线图')+'</div></div>'+
 '<div class="actions"><button id="studio" class="primary">个性化与布局</button><button id="devices">设备同步</button><button id="sync">自选股</button><button id="pair">Codex</button><button id="restore">重置外观</button></div><small>设置自动保存。点击太阳图标保持本机常亮。</small><a href="../../">返回 PT Universe</a>');
 dialog.className='wide';
 const keys=['icons','size','split','space','red','color','night','plain','focus','serif','dense','nospark'];
 for(const k of keys)$(k).onchange=e=>{pref[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;apply();updateSetting(k,pref[k])};
 document.querySelectorAll('button[data-theme]').forEach(b=>b.onclick=()=>{pref.theme=b.dataset.theme;delete pref.color;apply();updateSetting('theme',pref.theme);updateSetting('color',null);settings()});
 $('restore').onclick=()=>{pref={awake:pref.awake,layouts:pref.layouts,wallpaper:'无'};apply();for(const k of [...keys,'theme',...styleKeys,'autoMode','rules'])updateSetting(k,pref[k]??null);settings()};
 $('studio').onclick=()=>studio();$('devices').onclick=devices;$('sync').onclick=edit;$('pair').onclick=pair;
}
$('config').onclick=settings;
function daily(){
 return [...read('dn_subscriptions',[]).map(t=>({text:t.name,date:t.nextDate})),...read('dn_maintenance',[]).map(t=>({text:t.name,date:t.due})),...read('dn_tasks',[]).filter(t=>!t.done).map(t=>({text:t.text,date:day()}))].map(t=>({...t,source:true}));
}
function list(d){return [...tasks,...daily()].filter(t=>t.date===d||(!t.date&&!t.source)).sort((a,b)=>Number(!!a.done)-Number(!!b.done)||Number(!!b.star)-Number(!!a.star)||(a.time||'99').localeCompare(b.time||'99'))}
let month=day().slice(0,7);
function calendar(){
 const today=day(),[y,m]=month.split('-').map(Number),first=new Date(y,m-1,1).getDay(),n=new Date(y,m,0).getDate();
 const dates=new Set([...tasks,...daily()].filter(t=>!t.done).map(t=>t.date));
 $('month').innerHTML='<b><button id="back">‹</button><button id="home">'+y+' 年 '+m+' 月</button><button id="next">›</button></b><div class="days">'+Array.from('日一二三四五六',c=>'<span>'+c+'</span>').join('')+'<span></span>'.repeat(first)+Array.from({length:n},(_,i)=>{
 const d=month+'-'+String(i+1).padStart(2,'0');return '<button data-d="'+d+'" class="'+(today===d?'today ':'')+(dates.has(d)?'dot':'')+'">'+(i+1)+'</button>'}).join('')+'</div>';
 $('home').onclick=()=>{month=today.slice(0,7);calendar()};
 for(const [id,delta] of [['back',-1],['next',1]])$(id).onclick=()=>{month=new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,7);calendar()};
 document.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>manage(b.dataset.d));
 const rows=list(today).filter(t=>!t.done);
 $('items').innerHTML=rows.map((t,i)=>'<button '+noteStyle(t)+' data-row="'+i+'" class="'+(t.star?'star':'')+'"><time>'+esc(t.star?'★':t.time||(t.date?'今日':'便签'))+'</time><span>'+esc(t.text)+'</span></button>').join('')||'<button id="emptyNote">＋ 写一条便签，或安排今天的行程</button>';
 $('items').querySelectorAll('button').forEach(b=>b.onclick=()=>{const t=rows[b.dataset.row];manage(today,t?.source?null:t)});
}
function manage(d=day(),target=null,mode='当日'){
 const rows=mode==='当日'?list(d):tasks.filter(t=>!t.done).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.time).localeCompare(String(b.time)));
 const selected=target?.id,original=target?.rev;
 modal('日程与便签','<div class="planner"><div><div class="switch"><button id="single" class="'+(mode==='当日'?'on':'')+'">'+d.slice(5).replace('-',' / ')+'</button><button id="future" class="'+(mode==='全部'?'on':'')+'">全部待办</button><button id="newNote">＋ 新建</button></div><div class="entries">'+rows.map((t,i)=>'<div '+noteStyle(t)+' class="entry '+(selected&&t.id===selected?'picked':'')+'">'+(t.source?'<small>Nexus</small>':'<input aria-label="完成" type="checkbox" data-ok="'+i+'" '+(t.done?'checked':'')+'>')+'<button data-item="'+i+'" '+(t.source?'disabled':'')+'><small>'+esc([t.star?'★':'',t.date||'常驻便签',t.time].filter(Boolean).join(' · '))+'</small><div '+(t.done?'style="text-decoration:line-through"':'')+'>'+esc(t.text)+'</div></button></div>').join('')+(rows.length?'':'<small>暂无安排</small>')+'</div></div><div class="compose"><h4>'+(target?'编辑内容':'新建')+'</h4>'+colorChoice(target)+'<textarea id="task"  rows="6" maxlength="1800" placeholder="行程、地点、备忘… 支持多行">'+esc(target?.text)+'</textarea><div class="entry"><label>常驻便签<input type="checkbox" id="pin" '+(target&&!target.date?'checked':'')+'></label><label>置顶<input type="checkbox" id="star" '+(target?.star?'checked':'')+'></label></div><div id="schedule"><input aria-label="日期" type="date" id="when" value="'+esc(target?.date||d)+'"><input aria-label="时间" id="at" type="time" value="'+esc(target?.time)+'"></div><div class="actions"><button class="primary" id="create">'+(target?'保存修改':'添加')+'</button>'+(target?'<button id="remove">删除</button>':'')+'</div><small id="hint">以美西时间显示 · Ctrl / ⌘ + Enter 保存</small></div></div>');
 dialog.className='wide';
 bindNoteColors();
 $('pin').onchange=()=>{$('schedule').hidden=$('pin').checked};$('pin').onchange();
 $('single').onclick=()=>manage(d);$('future').onclick=()=>manage(d,null,'全部');$('newNote').onclick=()=>manage(d,null,mode);
 const fresh=()=>!selected||tasks.find(t=>t.id===selected)?.rev===original;
 function commit(t,remove=false){
  if(t.id&&tasks.find(x=>x.id===t.id)?.rev!==t.rev){$('hint').textContent='其他设备已修改。请复制草稿后重新打开。';return}
  writeNote(t,remove);calendar();manage(t.date||d,null,mode)
 }
 $('create').onclick=()=>{
  const text=$('task').value.trim(),pin=$('pin').checked;
  if(!text||(!pin&&!$('when').value)){$('hint').textContent='请填写内容和日期，或选择常驻便签';return}
  if(!fresh()){$('hint').textContent='其他设备已修改。请复制草稿后重新打开。';return}
  commit({...target,text,tag:$('tag').value,tone:$('tone').value,date:pin?'':$('when').value,time:pin?'':$('at').value,star:$('star').checked})
 };
 $('task').onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter')$('create').click()};
 if(target)$('remove').onclick=()=>{if(confirm('删除这条记录？'))commit(target,true)};
 document.querySelectorAll('[data-ok]').forEach(b=>b.onchange=()=>commit({...rows[b.dataset.ok],done:b.checked}));
 document.querySelectorAll('[data-item]').forEach(b=>b.onclick=()=>manage(d,rows[b.dataset.item],mode));
}
$('add').onclick=()=>manage();
async function request(path,opts={}){
 const r=await fetch(api+path,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000),...opts});if(!r.ok)throw Error(String(r.status));return r.json()
}
const enc=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const dec=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
async function pull(code,scope){
 const [id,token,key]=code.split('.');
 if(!/^[a-f0-9-]{36}$/i.test(id)||!token||dec(key).length!==32)throw Error();
 const r=await request('sync/'+id+'/'+scope,{headers:{Authorization:'Bearer '+token}});
 return [JSON.parse(r.ciphertext),dec(key),id];
}
function meter(){
 const stale=snapshot&&Date.now()-snapshot.checkedAt>2400000;
 $('meters').innerHTML=['5 小时','每周'].map((name,i)=>{
 const row=snapshot?.rows[i],expired=row?.resetAt&&row.resetAt*1000<=Date.now(),v=expired?null:row?.remaining;
 return '<section style="box-shadow:none;border-radius:0"><div>'+name+'<strong>'+(Number.isFinite(v)?Math.round(v)+'%':'—')+'</strong></div><progress max="100" value="'+(v||0)+'" style="--bar:'+(v==null?'transparent':v<=5?'var(--down)':v<=20?'#d69a21':'var(--a)')+'"></progress></section>'
 }).join('')+'<small>'+(snapshot?(stale?'旧快照 · ':'更新于 ')+stamp(snapshot.checkedAt):wallet?'等待首次同步':'点此配对 Scriptable')+'</small>';
}
async function balance(){
 if(!wallet)return;
 const current=wallet,[blob,key]=await pull(wallet,'mini-codex-v1');if(!blob||current!==wallet)return;
 const raw=nacl.secretbox.open(dec(blob.body),dec(blob.nonce),key);if(!raw)throw Error();
 const s=JSON.parse(new TextDecoder().decode(raw));if(!Number.isFinite(s.checkedAt)||s.checkedAt>Date.now()+60000||!Array.isArray(s.rows)||s.rows.length!==2)return;
 if(!snapshot||s.checkedAt>snapshot.checkedAt){snapshot=s;save('mini.balance',s);meter()}
}
function pair(){
 modal('Codex · 剩余额度',(snapshot?snapshot.rows.map((r,i)=>'<div>'+(i?'每周':'5 小时')+' · '+(r.resetAt?stamp(r.resetAt*1000)+' 重置':'重置时间未知')+'</div>').join(''):'')+
 '<small>先在这里创建专用配对码。在 iPhone 的 Scriptable 中运行配套脚本，粘贴配对码。只同步加密的剩余比例、重置时间和采样时间。勿分享配对码。</small>'+
 (wallet?'<button id="copy">复制配对码</button><button id="check">检查更新</button><button id="unlink">断开本机</button>':'<button id="link" class="primary">创建配对码</button>'));
 if(!wallet){$('link').onclick=async e=>{
 const btn=e.currentTarget;btn.disabled=true;
 try{const id=crypto.randomUUID(),token=enc(crypto.getRandomValues(new Uint8Array(32)));
 await request('sync/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,token})});
 wallet=[id,token,enc(crypto.getRandomValues(new Uint8Array(32)))].join('.');save('mini.quota',wallet);pair()
 }catch{btn.disabled=false;btn.textContent='注册失败，重试'}};return}
 $('copy').onclick=async()=>{try{await navigator.clipboard.writeText(wallet);$('copy').textContent='已复制'}catch{prompt('复制配对码',wallet)}};
 $('check').onclick=async e=>{const btn=e.currentTarget;try{await balance();btn.textContent=snapshot?'最近采样 '+stamp(snapshot.checkedAt):'等待手机上传'}catch{btn.textContent='同步失败，请稍后重试'}};
 $('unlink').onclick=()=>{if(confirm('移除本机配对和快照？请同时停用手机端的同步脚本。')){wallet=snapshot=null;save('mini.quota',null);save('mini.balance',null);meter();dialog.close()}};
}
$('quota').onclick=pair;

const symbols=a=>[...new Set(a.map(x=>String(x.symbol||x).toUpperCase().split(':').pop()).filter(x=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(x)))].slice(0,10);
const defaults='NVDA MU AMD AVGO SNDK META GOOGL AAPL QQQ SPY'.split(' ');
let stocks=symbols(read('mini.stocks',null)||read('deskboard_stocks_v3',defaults)),quotes=read('mini.quotes',{}),syncCode=read('mini.watch',null),cycle=0;
if(!stocks.length)stocks=defaults;
function replace(a,code){
 if(!a.length)throw Error();
 stocks=a;syncCode=code;save('mini.watch',code);save('mini.stocks',a);renderQuotes();prices()
}
async function syncWatch(code=syncCode,manual=false){
 if(!code)return;
 const [blob,raw,id]=await pull(code,'watchlist-widget-v1'),key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:dec(blob.iv),additionalData:new TextEncoder().encode(id+'/watchlist-widget-v1')},key,dec(blob.body));
 const a=symbols(JSON.parse(new TextDecoder().decode(data)).stocks);
 if(manual||code===syncCode&&a.join()!=stocks.join())replace(a,code);
}
function edit(){
 modal('自选行情','<small>最多 10 支美股，按输入顺序展示。独立保存后停止跟随同步列表。</small><input id="tickers" value="'+esc(stocks.join(' '))+'"><button id="set" class="primary">保存独立列表</button><input type="password" autocomplete="off" id="watch" placeholder="Daily Nexus 自选小组件配对码"><button id="follow">'+(syncCode?'更新同步配对':'跟随云端自选')+'</button><small>复用 DesktopFeed 的延迟报价，涨跌幅相对昨收。细线为近 20 个交易日收盘走势。点股票查看成交时间。</small>');
 $('set').onclick=()=>{try{replace(symbols($('tickers').value.split(/[\s,，]+/)),null);updateSetting('symbols',stocks);dialog.close()}catch{$('set').textContent='输入有效代码'}};
 $('follow').onclick=async()=>{try{if(!$('watch').value)throw Error();await syncWatch($('watch').value.trim(),true);dialog.close()}catch{if($('follow'))$('follow').textContent='同步失败，检查配对码'}};
}
$('edit').onclick=edit;
function spark(a,color){
 if(a.length<2)return '';
 const lo=Math.min(...a),hi=Math.max(...a),pts=a.map((v,i)=>[i*74/(a.length-1),hi===lo?13:24-22*(v-lo)/(hi-lo)].join(',')).join(' ');
 return '<svg viewBox="0 0 74 27" style="color:'+color+'"><polygon points="0,27 '+pts+' 74,27" fill="currentColor" opacity=".07"/><polyline points="'+pts+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
}
const money=v=>Number.isFinite(v)?v.toFixed(2):'—';
let failedSymbols=new Set();let quoteState='延迟 · 检查中';
const priceText=n=>n>=10000?n.toFixed(0):money(n);
function renderQuotes(){
 const root=$('quotes');root.style.setProperty('--rows',Math.max(8,stocks.length));
 const times=stocks.map(s=>quotes[s]?.at).filter(Boolean);
 $('stamp').textContent=quoteState+(times.length?' · '+stamp(Math.max(...times)):'');
 root.innerHTML=stocks.map(s=>{
 const q=quotes[s],pct=q?.prev?(q.price/q.prev-1)*100:null;
 const color=!pct?'var(--muted)':pct>0?'var(--up)':'var(--down)';
 return '<button class="grid" data-symbol="'+s+'"><strong class="symbol '+(s.length>=6?'long':'')+'">'+badge(s)+(failedSymbols.has(s)?'· ':'')+s+'</strong><span>'+spark(q?.line||[],color)+'</span><span class="muted">'+priceText(q?.open)+'</span><strong>'+priceText(q?.price)+'</strong><em style="color:'+color+'">'+(pct==null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%')+'</em></button>'
 }).join('');
 root.querySelectorAll('button').forEach(b=>b.onclick=()=>{
 const s=b.dataset.symbol,q=quotes[s];
 modal(s,(failedSymbols.has(s)?'刷新失败 · ':'')+(q?'最近成交 · '+stamp(q.at)+' PT<br>现价 '+money(q.price)+' · 昨收 '+money(q.prev)+'<br>开盘 '+money(q.open):'暂无有效行情')+'<small>Yahoo Finance 延迟行情 · 最近 20 个交易日</small><a target="_blank" rel="noopener" href="https://finance.yahoo.com/quote/'+s+'/">查看详情 ↗</a>')});
}
async function prices(){
 const gen=++cycle,queue=stocks.slice();let failed=0;const bad=new Set();
 async function work(){
 while(queue.length&&gen===cycle&&!document.hidden){
 const s=queue.shift();
 try{
 const ticker=s.replace(/^(BTC|ETH|SOL|DOGE|XRP)USD$/,'$1-USD');
 const {quote:q}=await request('investment/quote?symbol='+ticker);
 if(gen!==cycle)return;
 const at=Date.parse(q.lastTradeAt);
 if(!at||q.symbol!==ticker||!Number.isFinite(q.price)||at<(quotes[s]?.at||0))throw Error();
 const date=day(at,ticker.endsWith("-USD")?"UTC":et),history=q.history.filter(r=>r.d<=date),open=history.find(r=>r.d===date)?.o,prev=history.filter(r=>r.d<date).at(-1)?.c;
 quotes[s]={at,price:q.price,open,prev,line:history.slice(-20).map(r=>r.c)};
 save('mini.quotes',quotes);renderQuotes()
 }catch{failed++;bad.add(s)}
 }}
 await Promise.all([work(),work(),work()]);
 if(gen===cycle){failedSymbols=bad;quoteState=failed?'延迟 · '+failed+' 项异常':'延迟 · 最新成交';renderQuotes()}
}
let feed=read('mini.news',[]),important=read('mini.important',true);
function renderNews(){
 Array.from($('tabs').children).forEach((b,i)=>{b.classList.toggle('on',important===(i===0));b.onclick=()=>{important=i===0;save('mini.important',important);updateSetting('important',important);renderNews()}});
 const a=feed.filter(n=>!important||n.score>=2),root=$('news');
 $('pending').hidden=true;root.scrollTop=0;
 root.innerHTML=a.map(n=>'<button><time>'+stamp(n.t)+'</time><span class="'+(n.score>=3?'hot':'')+'">'+esc(n.title)+'</span></button>').join('')||'<div class="empty">'+(feed.length?'近期没有要闻，切换到全部查看。':'等待华尔街见闻数据…')+'</div>';
 root.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{const n=a[i];modal('华尔街见闻 · '+stamp(n.t),'<div>'+esc(n.title)+'</div><a target="_blank" rel="noopener" href="https://wallstreetcn.com/livenews/'+encodeURIComponent(n.id)+'">阅读原文 ↗</a>')})
}
$('pending').onclick=renderNews;
async function headlines(direct=false){
 let j;
 if(!direct)j=await request('live/wallstreet',{signal:AbortSignal.timeout(35000)});
 else{
 const resp=await fetch('https://api-one-wscn.awtmt.com/apiv1/content/lives?channel=global-channel&client=pc&limit=30&first_page=true',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});
 if(!resp.ok)throw Error();
 j=await resp.json();
 }
 const fresh=j.data.items.map(x=>({t:Number(x.display_time)*1000,id:String(x.id),score:Number(x.score),title:String(x.content_text||x.content||x.title||'').replace(/<[^>]*>/g,'').trim()})).filter(n=>n.title&&n.t>0&&/^\d+$/.test(n.id));
 if(!fresh.length)throw Error();
 return fresh;
}
async function live(){
 let timer;
 const backup=new Promise((resolve,reject)=>{timer=setTimeout(()=>headlines(true).then(resolve,reject),6000)});
 let fresh;
 try{fresh=await Promise.any([headlines(),backup])}finally{clearTimeout(timer)}
 const old=feed[0]?.t||0,latest=Math.max(...fresh.map(n=>n.t));
 if(latest>=old){
 const merged=new Map(feed.map(n=>[n.id,n]));fresh.forEach(n=>merged.set(n.id,n));
 feed=[...merged.values()].sort((a,b)=>b.t-a.t).slice(0,200);save('mini.news',feed);
 if($('news').scrollTop<8)renderNews();else if(latest>old){$('pending').hidden=false;$('pending').textContent='↑ 查看新消息'}
 }
 $('checked').textContent=(latest<old?'旧源':Date.now()-latest>1800000?'暂无更新':'检查')+' · '+hm()
}
let weather=read('mini.weather',null);
function showWeather(fail=false){
 paintSky();
 if(!weather){if(fail)$('weather').textContent='Kirkland · 天气暂不可用';return}
 const {c,temp,rain}=weather;
 $('weather').textContent=(c===0?'☀':c<4?'☁':c<=48?'雾':c>=71&&c<80?'雪':'☂')+' '+temp+'°C · Kirkland'+(fail?' · 缓存':rain!=null?' · 雨 '+rain+'%':'');
}
async function forecast(){
 const j=await request('weather?lat=47.6769&lon=-122.206&unit=celsius');
 if(!Number.isFinite(j.current.temperature_2m))throw Error();
 weather={sunrise:j.daily?.sunrise?.[0],sunset:j.daily?.sunset?.[0],temp:Math.round(j.current.temperature_2m),c:j.current.weather_code,rain:j.daily?.precipitation_probability_max?.[0]};save('mini.weather',weather);showWeather()
}
const jobs=[[live,30,()=>{$('checked').textContent=feed.length?'缓存 · '+stamp(feed[0].t):'连接失败';if(!feed.length)$('news').innerHTML='<div class="empty">快讯暂不可用，将自动重试。<br><a href="https://wallstreetcn.com/live/global" target="_blank" rel="noopener">打开华尔街见闻 ↗</a></div>'}],[prices,300],[forecast,900,()=>showWeather(true)],[balance,300],[syncWatch,300]];
function refresh(force=false){
 if(document.hidden)return;
 for(const job of jobs){
 if(job.busy||!force&&Date.now()<job.next)continue;
 job.busy=true;job[0]().then(()=>job.next=Date.now()+(job[0]===prices && ([0,6].includes(new Date(day(Date.now(),et)+'T12:00:00Z').getUTCDay())||hm(Date.now(),et)<'09:30'||hm(Date.now(),et)>'16:10')?1800:job[1])*1000).catch(()=>{job[2]?.();job.next=Date.now()+60000}).finally(()=>job.busy=false)
 }}
let lock;
async function wake(){
 if(!pref.awake||document.hidden||lock)return;
 try{lock=await navigator.wakeLock.request('screen');$('awake').classList.add('on');lock.onrelease=()=>{lock=null;$('awake').classList.remove('on')}}catch{toast('常亮不可用，请检查系统自动锁定设置')}
}
$('awake').onclick=async()=>{pref.awake=!lock;save('mini.pref',pref);if(lock)await lock.release();else await wake()};
$('refresh').onclick=()=>{syncBoard();refresh(true);toast('正在检查数据')};
let lastDay;
function tick(){
 autoLayout();paintSky();if(themeNow()!==document.body.dataset.theme)apply();
 $('now').textContent=hm();$('date').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:pt})+' · PT';
 if(lastDay!==day()){lastDay=day();month=lastDay.slice(0,7);calendar()}
 meter();refresh()
}
function resume(){if(!document.hidden){syncBoard();wake();calendar();refresh(true);tick()}}
document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);window.addEventListener('storage',e=>{if(e.key==='mini.book')book=read(e.key,book);if(e.key==='mini.boardCode')deviceCode=read(e.key,'');if(e.key==='mini.tasks')tasks=read(e.key,[]);if(e.key==='mini.pref'){pref=read(e.key,{});apply()}calendar()});
Object.assign(images,read('mini.art',{}));initBoard();apply();showWeather(true);renderNews();renderQuotes();tick();wake();setInterval(tick,5000);
