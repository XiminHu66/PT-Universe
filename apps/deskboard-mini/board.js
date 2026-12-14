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
'雾白':['#eef2f6','#fff','#18283d','#637489','#10776e'],
'暖杏':['#f1eadd','#fffcf6','#3c302a','#806d5b','#a25430'],
'松绿':['#dceae2','#f6fcf7','#18372e','#506f62','#216e53'],
'晴蓝':['#dfebfe','#f9fbff','#142d55','#526b8e','#305cb4'],
'石墨':['#181a20','#252931','#f6f7fd','#aeb7c9','#79b4ff'],
'深海':['#091528','#122139','#edf4ff','#a2b7d2','#63d8c4']};
const paths={market:'M3 19h18M4 15l5-6 4 4 7-9m-6 0h6v6',bell:'M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0',code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',feed:'M5 5h16v13q0 3-3 3H5q-3 0-3-3V9h3v9M9 9h8m-8 4h8m-8 4h5',refresh:'M20 10A8 8 0 1 0 20 15M20 4v6h-6',sun:'M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',gear:'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',edit:'M3 17l13-13 4 4-13 13H3zM13 7l4 4'};
const glyph={market:'📈',bell:'🔔',code:'💻',feed:'🗞️',gear:'⚙️',edit:'✎',refresh:'↻',sun:'☀️'};
let pref=read('mini.pref',{}),tasks=read('mini.tasks',[]),wallet=read('mini.quota',null),snapshot=read('mini.balance',null);
function apply(){
 const t=themes[pref.theme]||themes.雾白,dark=['石墨','深海'].includes(pref.theme);
 const [up,down]=dark?['#52dfb0','#ff8993']:['#008467','#cb3949'];
 const ratio=Number(pref.split)||46;
 for(const [k,v] of Object.entries({bg:t[0],card:t[1],ink:t[2],muted:t[3],a:pref.color||t[4],up:pref.red?down:up,down:pref.red?up:down,size:(pref.size||16)+'px',ratio:ratio+'fr',other:100-ratio+'fr'}))document.body.style.setProperty('--'+k,v);
 document.querySelector('meta[name=theme-color]').content=t[0];
 document.querySelectorAll('i[data-icon]').forEach(i=>{
 const k=i.dataset.icon;
 i.innerHTML=pref.icons==='简洁'&&['market','bell','code','feed'].includes(k)?'':pref.icons==='彩色'?glyph[k]:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
 });
 save('mini.pref',pref);
}
function modal(title,html){$('title').textContent=title;$('panel').innerHTML=html;if(!dialog.open)dialog.showModal()}
$('close').onclick=()=>dialog.close();
let toastTimer;
function toast(s){const x=document.querySelector('output');x.textContent=s;x.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.hidden=true,3000)}
function settings(){
 const options=(k,title,list,value)=>'<label>'+title+'<select id="'+k+'">'+list.map(v=>'<option '+(v==value?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
 modal('看板设置',options('theme','主题',Object.keys(themes),pref.theme)+options('icons','图标风格',['线条','彩色','简洁'],pref.icons)+
 options('size','行情与新闻字号',[15,16,17,18],pref.size||16)+options('split','行情宽度 %',[42,46,50],pref.split||46)+
 '<label>强调色<input type="color" id="color" value="'+(pref.color||themes[pref.theme||'雾白'][4])+'"></label><label>红涨绿跌<input type="checkbox" id="red" '+(pref.red?'checked':'')+'></label><button id="restore">恢复默认外观</button><button id="sync">自选与同步</button><button id="pair">Codex 配对</button><small>美西时间 · Kirkland · 行情美东工作日 09:30–16:10 每 5 分钟检查，其余每 30 分钟，快讯每 30 秒检查，天气每 15 分钟检查。点击太阳保持常亮。</small><a href="../../">返回 PT Universe</a>');
 for(const k of ['theme','icons','size','split','red','color'])$(k).onchange=e=>{pref[k]=k==='red'?e.target.checked:e.target.value;if(k==='theme'){delete pref.color;$('color').value=themes[pref.theme][4]}apply()};
 $('restore').onclick=()=>{pref={};apply();settings()};$('sync').onclick=edit;$('pair').onclick=pair;
}
$('config').onclick=settings;
function daily(){
 return [...read('dn_subscriptions',[]).map(t=>({text:t.name,date:t.nextDate})),...read('dn_maintenance',[]).map(t=>({text:t.name,date:t.due})),...read('dn_tasks',[]).filter(t=>!t.done).map(t=>({text:t.text,date:day()}))].map(t=>({...t,source:true}));
}
function list(d){return [...tasks,...daily()].filter(t=>t.date===d||(!t.date&&!t.source)).sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'))}
let month=day().slice(0,7);
function calendar(){
 const today=day(),[y,m]=month.split('-').map(Number),first=new Date(y,m-1,1).getDay(),n=new Date(y,m,0).getDate();
 const dates=new Set([...tasks,...daily()].filter(t=>!t.done).map(t=>t.date));
 $('month').innerHTML='<b><button id="back">‹</button><button id="home">'+y+' 年 '+m+' 月</button><button id="next">›</button></b><div class="days">'+Array.from('日一二三四五六',c=>'<span>'+c+'</span>').join('')+'<span></span>'.repeat(first)+Array.from({length:n},(_,i)=>{
 const d=month+'-'+String(i+1).padStart(2,'0');return '<button data-d="'+d+'" class="'+(today===d?'today ':'')+(dates.has(d)?'dot':'')+'">'+(i+1)+'</button>'}).join('')+'</div>';
 $('home').onclick=()=>{month=today.slice(0,7);calendar()};
 for(const [id,delta] of [['back',-1],['next',1]])$(id).onclick=()=>{month=day(new Date(y,m-1+delta,1,12)).slice(0,7);calendar()};
 document.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>manage(b.dataset.d));
 $('items').innerHTML=list(today).filter(t=>!t.done).slice(0,3).map(t=>'<button><time>'+esc(t.time||(t.date?'今日':'便签'))+'</time><span>'+esc(t.text)+'</span></button>').join('')||'<button class="muted">添加提醒或常驻便签</button>';
}
function manage(d=day()){
 const rows=list(d);
 modal('提醒 · '+d,'<div class="entry"><input type="date" id="when" value="'+d+'"><input id="at" type="time"></div><input placeholder="写下提醒…" maxlength="80" id="task"><label>常驻便签<input type="checkbox" id="pin"></label><button class="primary" id="create">添加</button>'+rows.map((t,i)=>'<div class="entry">'+(t.source?'Nexus':'<input type="checkbox" data-ok="'+i+'" '+(t.done?'checked':'')+'>')+'<span>'+esc(t.time)+' '+esc(t.text)+'</span>'+(t.source?'':'<button data-del="'+i+'">移除</button>')+'</div>').join('')+'<small>保存在本机。同步显示同一浏览器中的 Daily Nexus 待办、到期订阅和维护事项。</small>');
 const commit=()=>{save('mini.tasks',tasks);calendar();manage(d)};
 $('create').onclick=()=>{const v=$('task').value.trim();if(!v)return;d=$('when').value||d;tasks.push({date:$('pin').checked?'':d,time:$('at').value,text:v});commit()};
 document.querySelectorAll('[data-ok]').forEach(b=>b.onchange=()=>{rows[b.dataset.ok].done=b.checked;commit()});
 document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{tasks=tasks.filter(t=>t!==rows[b.dataset.del]);commit()});
}
$('items').onclick=$('add').onclick=()=>manage();
async function request(path,opts={}){
 const r=await fetch(api+path,{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000),...opts});if(!r.ok)throw Error(r.status);return r.json()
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
 $('set').onclick=()=>{try{replace(symbols($('tickers').value.split(/[\s,，]+/)),null);dialog.close()}catch{$('set').textContent='输入有效代码'}};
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
 return '<button class="grid" data-symbol="'+s+'"><strong class="symbol">'+(failedSymbols.has(s)?'· ':'')+s+'</strong><span>'+spark(q?.line||[],color)+'</span><span class="muted">'+priceText(q?.open)+'</span><strong>'+priceText(q?.price)+'</strong><em style="color:'+color+'">'+(pct==null?'—':(pct>0?'+':'')+pct.toFixed(2)+'%')+'</em></button>'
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
 Array.from($('tabs').children).forEach((b,i)=>{b.classList.toggle('on',important===(i===0));b.onclick=()=>{important=i===0;save('mini.important',important);renderNews()}});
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
 if(!weather){if(fail)$('weather').textContent='Kirkland · 天气暂不可用';return}
 const {c,temp,rain}=weather;
 $('weather').textContent=(c===0?'☀':c<4?'☁':c<=48?'雾':c>=71&&c<80?'雪':'☂')+' '+temp+'°C · Kirkland'+(fail?' · 缓存':rain!=null?' · 雨 '+rain+'%':'');
}
async function forecast(){
 const j=await request('weather?lat=47.6769&lon=-122.206&unit=celsius');
 if(!Number.isFinite(j.current.temperature_2m))throw Error();
 weather={temp:Math.round(j.current.temperature_2m),c:j.current.weather_code,rain:j.daily?.precipitation_probability_max?.[0]};save('mini.weather',weather);showWeather()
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
$('refresh').onclick=()=>{refresh(true);toast('正在检查数据')};
let lastDay;
function tick(){
 $('now').textContent=hm();$('date').textContent=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long',timeZone:pt})+' · PT';
 if(lastDay!==day()){lastDay=day();month=lastDay.slice(0,7);calendar()}
 meter();refresh()
}
function resume(){if(!document.hidden){wake();calendar();refresh(true);tick()}}
document.addEventListener('visibilitychange',resume);window.addEventListener('online',resume);window.addEventListener('storage',calendar);
apply();showWeather(true);renderNews();renderQuotes();tick();wake();setInterval(tick,5000);
