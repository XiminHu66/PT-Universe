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
let pref=read('mini.pref',{}),tasks=read('mini.tasks',[]);
function apply(){
 const selected=themeNow();
 const t=themes[selected]||themes.雾白,dark=['石墨','深海'].includes(selected);
 document.body.dataset.theme=selected;
 document.body.dataset.space=pref.space||'舒适';
 document.body.classList.toggle('plain',pref.plain===true);

 document.body.classList.toggle('nospark',pref.nospark===true);
 document.body.classList.toggle('serif',pref.serif===true);
 document.body.classList.toggle('dense',pref.dense===true);
 const [up,down]=dark?['#52dfb0','#ff8993']:['#008467','#cb3949'];
 const ratio=Number(pref.split)||54;
 for(const [k,v] of Object.entries({bg:t[0],card:t[1],ink:t[2],muted:t[3],a:pref.color||t[4],up:pref.red?down:up,down:pref.red?up:down,size:(+pref.size>=19?+pref.size:24)+'px',ratio:ratio+'fr',other:100-ratio+'fr'}))document.body.style.setProperty('--'+k,v);
 document.querySelector('meta[name=theme-color]').content=t[0];
 document.querySelectorAll('i[data-icon]').forEach(i=>{
 const k=i.dataset.icon;
 i.innerHTML=pref.icons==='简洁'&&['market','bell','code','feed'].includes(k)?'':pref.icons==='彩色'?glyph[k]:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[k]+'"/></svg>';
 });
 styleBoard();paintProfile();renderQuotes();save('mini.pref',pref);
}
function modal(title,html){dialog.className='';$('title').textContent=title;$('panel').innerHTML=html;if(!dialog.open)dialog.showModal()}
$('close').onclick=()=>dialog.close();
let toastTimer;
function toast(s){const x=document.querySelector('output');x.textContent=s;x.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.hidden=true,3000)}
function themeNow(){return pref.night&&(hm()>='20:00'||hm()<'07:00')?'深海':pref.theme||'雾白'}
function settings(){
 const options=(k,title,list,value)=>'<label>'+title+'<select id="'+k+'">'+list.map(v=>'<option '+(v==value?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
 const check=(k,t)=>'<label>'+t+'<input id="'+k+'" type="checkbox" '+((pref[k])?'checked':'')+'></label>';
 modal('看板设置','<div class="actions"><button id="myProfile">头像与图标</button><button id="install">全屏与常亮</button></div><div class="tune"><div><h4>外观</h4><div class="swatches">'+Object.entries(themes).map(([k,t])=>'<button data-theme="'+k+'" class="'+(k===(pref.theme||'雾白')?'chosen':'')+'" style="--sw:'+t[0]+';--tone:'+t[4]+'">'+k+'</button>').join('')+'</div>'+
 '<label>强调色<input type="color" id="color" value="'+(pref.color||themes[pref.theme||'雾白'][4])+'"></label>'+options('icons','图标风格',['线条','彩色','简洁'],pref.icons)+check('night','夜间深色 · 20:00–07:00 PT')+check('serif','新闻使用宋体')+'</div><div><h4>信息密度</h4>'+
 options('size','正文字号',[19,20,21,22,23,24,25,26,28],+pref.size>=19?pref.size:24)+options('split','行情宽度 %',[40,42,44,46,48,49,50,52,54,56],pref.split||54)+options('space','便签区高度',['紧凑','舒适','加大'],pref.space||'舒适')+check('dense','新闻仅显示一行')+check('nospark','隐藏下方走势图')+'</div></div>'+
 '<div class="actions"><button id="studio" class="primary">个性化与布局</button><button id="devices">设备同步</button><button id="sync">自选股</button><button id="restore">重置外观</button></div><small>设置自动保存。点击太阳图标保持本机常亮。</small><a href="../../">返回 PT Universe</a>');
 dialog.className='wide';
 const keys=['icons','size','split','space','color','night','serif','dense','nospark'];
 for(const k of keys)$(k).onchange=e=>{pref[k]=e.target.type==='checkbox'?e.target.checked:e.target.value;apply();updateSetting(k,pref[k])};
 document.querySelectorAll('button[data-theme]').forEach(b=>b.onclick=()=>{pref.theme=b.dataset.theme;delete pref.color;apply();updateSetting('theme',pref.theme);updateSetting('color',null);settings()});
 $('restore').onclick=()=>{pref={profile:pref.profile,awake:pref.awake,layouts:pref.layouts,wallpaper:'无'};apply();for(const k of [...keys,'theme',...styleKeys,'autoMode','rules'])updateSetting(k,pref[k]??null);settings()};
 $('myProfile').onclick=profileUI;$('install').onclick=screenUI;$('studio').onclick=()=>studio();$('devices').onclick=devices;$('sync').onclick=edit;
}
$('config').onclick=settings;
// A stable id keeps the one shared note separate from all older records.
const stickyId='b3c92da1-6bd3-43e0-a153-8dba8f62d9d2';
function sticky(){
 return tasks.find(t=>t.id===stickyId)||tasks.find(t=>!t.date&&t.star&&!t.done)||tasks.find(t=>!t.date&&!t.done)||{}
}
function showNote(){
 const t=sticky();
 $('items').innerHTML='<button id="sheet" '+noteStyle(t)+'>'+esc(t.text||'轻触写下便签…')+'</button>';
 $('sheet').onclick=editNote
}
function editNote(){
 const t=sticky(),base=book.notes[stickyId]?.rev,old=tasks.filter(n=>n.id!==stickyId);
 modal('桌面便签',colorChoice(t)+'<textarea id="task" rows="7" maxlength="1800" placeholder="写下要记住的事，可换行">'+esc(t.text)+'</textarea>'+
 (old.length?'<details><summary>旧记录 · '+old.length+'</summary><div id="archive">'+old.map((n,i)=>'<button data-old="'+i+'"><small>'+esc(n.date||'旧便签')+' '+esc(n.time)+'</small><br>'+esc(n.text)+'</button>').join('')+'</div></details>':'')+
 '<small id="hint">首页只显示这一张便签。清空后保存即可留白。</small><button class="primary" id="create">保存便签</button>');
 bindNoteColors();
 document.querySelectorAll('[data-old]').forEach(b=>b.onclick=()=>{const box=$('task');box.value=(box.value+'\n'+old[b.dataset.old].text).trim().slice(0,1800);box.focus()});
 $('create').onclick=()=>{
  if(book.notes[stickyId]?.rev!==base){$('hint').textContent='另一台设备刚更新了便签。请复制草稿后重新打开。';return}
  writeNote({id:stickyId,text:$('task').value.trim(),tag:$('tag').value,tone:$('tone').value,date:'',time:''});
  showNote();dialog.close()
 };
 $('task').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter')$('create').click()};
 $('task').focus()
}
$('add').onclick=editNote;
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
const symbols=a=>[...new Set(a.map(x=>String(x.symbol||x).toUpperCase().split(':').pop()).filter(x=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(x)))].slice(0,10);
const defaults='NVDA MU AMD AVGO SNDK META GOOGL AAPL QQQ SPY'.split(' ');
let stocks=symbols(read('mini.stocks',null)||read('deskboard_stocks_v3',defaults)),syncCode=read('mini.watch',null);
if(!stocks.length)stocks=defaults;
function replace(a,code){
 if(!a.length)throw Error();
 stocks=a;syncCode=code;save('mini.watch',code);save('mini.stocks',a);renderQuotes()
}
async function syncWatch(code=syncCode,manual=false){
 if(!code)return;
 const [blob,raw,id]=await pull(code,'watchlist-widget-v1'),key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:dec(blob.iv),additionalData:new TextEncoder().encode(id+'/watchlist-widget-v1')},key,dec(blob.body));
 const a=symbols(JSON.parse(new TextDecoder().decode(data)).stocks);
 if(manual||code===syncCode&&a.join()!=stocks.join())replace(a,code);
}
function edit(){
 modal('自选行情','<small>最多 10 支美股，按输入顺序展示。独立保存后停止跟随同步列表。</small><input id="tickers" value="'+esc(stocks.join(' '))+'"><button id="set" class="primary">保存独立列表</button><input type="password" autocomplete="off" id="watch" placeholder="Daily Nexus 自选小组件配对码"><button id="follow">'+(syncCode?'更新同步配对':'跟随云端自选')+'</button><small>TradingView 提供行情，报价可能延迟。</small>');
 $('set').onclick=()=>{try{replace(symbols($('tickers').value.split(/[\s,，]+/)),null);updateSetting('symbols',stocks);dialog.close()}catch{$('set').textContent='输入有效代码'}};
 $('follow').onclick=async()=>{try{if(!$('watch').value)throw Error();await syncWatch($('watch').value.trim(),true);dialog.close()}catch{if($('follow'))$('follow').textContent='同步失败，检查配对码'}};
}
$('edit').onclick=edit;
const marketNames={
 BTCUSD:'比特币',UNH:'联合健康',HOOD:'Robinhood',NOW:'ServiceNow',MRVL:'迈威尔',
 NVDA:'英伟达 · AI 芯片',MU:'美光科技 · 存储芯片',AMD:'超威半导体 · 处理器',AVGO:'博通 · 半导体与软件',SNDK:'闪迪 · 闪存',META:'脸书母公司 · 社交平台',GOOGL:'谷歌母公司 · Alphabet',GOOG:'谷歌母公司 · Alphabet',AAPL:'苹果 · 消费电子',QQQ:'纳斯达克 100 ETF',SPY:'标普 500 ETF',MSFT:'微软 · 云计算',AMZN:'亚马逊 · 电商与云计算',TSLA:'特斯拉 · 电动汽车',TSM:'台积电 · 晶圆代工',ASML:'阿斯麦 · 光刻设备',SMH:'VanEck 半导体 ETF',SOXX:'iShares 半导体 ETF',IWM:'罗素 2000 ETF'
};
let widgetKey='',boardPaused=document.hidden;
function pauseBoard(){
 if(boardPaused)return;
 boardPaused=true;
 widgetKey='';
 $('quotes').replaceChildren();
 $('marketChart').replaceChildren();
 closeChartPreview();
}
function restoreBoard(){
 if(document.hidden||!boardPaused)return;
 boardPaused=false;
 renderQuotes();
 resume();
}
function fitWatchlist(){
 if(boardPaused||document.hidden)return;
 const root=$('quotes');
 const headerHeight=root.parentElement.querySelector('header').offsetHeight;
 const room=root.parentElement.clientHeight-headerHeight;
 if(!room||!root.children.length)return;
 const rows=Math.ceil(stocks.length/root.children.length);
 const roomy=matchMedia('(min-width:881px) and (orientation:landscape)').matches;
 const ideal=roomy?Math.min(1.17,1+Math.max(0,root.clientWidth-500)/2600):1.18;
 // Size the embedded table in its own CSS pixels so its label doesn't truncate in narrow columns.
 const labelWidth=238+Math.max(0,...stocks.map(s=>s.length-6))*16;
 const widths=Array.from(root.children,slot=>slot.lastElementChild.clientWidth);
 const fitWidth=Math.min(...widths);
 if(!fitWidth)return;
 const needed=Math.ceil((rows*60+40)*Math.min(ideal,fitWidth/labelWidth));
 const portrait=matchMedia('(min-width:700px) and (orientation:portrait) and (min-height:1024px)').matches;
 const tightPortrait=portrait&&stocks.length>=9;
 const visible=!pref.nospark&&!tightPortrait&&room-needed>=145;
 if(portrait)root.closest('main').style.setProperty('--portraitMarket',tightPortrait?needed+headerHeight+'px':'536px');
 root.style.flex=visible?'0 0 '+needed+'px':'1';
 $('marketChart').hidden=$('chartTicker').hidden=!visible;
 if(visible||pref.nospark)closeChartPreview();
 if(!visible)$('marketChart').replaceChildren();
 drawMarketChart();
 for(const slot of root.children){
  const [controls,box]=slot.children;
  const frame=box.firstElementChild;
  for(const button of controls.children)button.disabled=!!pref.nospark;
  const z=Math.min(ideal,root.clientHeight/(rows*60+40),box.clientWidth/labelWidth);

  if(z<=0)continue;
  controls.style.setProperty('--pitch',60*z+'px');
  // Reclaim 12 CSS px of empty leading inset without covering quote content or moving attribution.
  const leadingInset=12;
  frame.style.left=-leadingInset*z+'px';
  frame.style.width='calc('+100/z+'% + '+leadingInset+'px)';
  frame.style.height=100/z+'%';
  frame.style.transform='scale('+z+')';
 }
}
function closeChartPreview(){
 const box=$('chartPreview');
 if(!box)return;
 box.remove();
 if(dialog.open)dialog.close();
}
dialog.addEventListener('close',()=>{if(!dialog.open)$('chartPreview')?.remove()});
function showSymbol(symbol){
 if(boardPaused||document.hidden||pref.nospark)return;
 $('chartTicker').value=symbol;
 if($('marketChart').hidden){
  modal($('chartTicker').selectedOptions[0].text+' · 分时走势','<div id="chartPreview"></div>');
  dialog.className='wide';
 }
 drawMarketChart();
}
// The mini chart needs a qualified symbol for these listings; the quote lists are unchanged.
const chartListings={UNH:'NYSE:UNH',HOOD:'NASDAQ:HOOD',NOW:'NYSE:NOW',MRVL:'NASDAQ:MRVL',MSFT:'NASDAQ:MSFT'};
function drawMarketChart(){
 if(boardPaused||document.hidden)return;
 const box=$('marketChart').hidden?$('chartPreview'):$('marketChart'),symbol=$('chartTicker').value;
 if(!symbol)return;
 for(const b of $('quotes').querySelectorAll('.chartPick'))b.setAttribute('aria-pressed',String(b.value===symbol));
 if(!box)return;
 const config={symbol:chartListings[symbol]||symbol,width:'100%',height:'100%',dateRange:'1D',colorTheme:['深海','石墨'].includes(themeNow())?'dark':'light',isTransparent:false,autosize:true,largeChartUrl:''};
 const url='https://www.tradingview-widget.com/embed-widget/mini-symbol-overview/?locale=zh_CN#'+encodeURIComponent(JSON.stringify(config));
 if(box.firstChild?.src===url)return;
 const f=document.createElement('iframe');f.title=symbol+' 分时走势';f.src=url;box.replaceChildren(f);
}
$('chartTicker').onchange=drawMarketChart;
const watchObserver=new ResizeObserver(fitWatchlist);
watchObserver.observe($('market'));watchObserver.observe($('quotes'));
function renderQuotes(force=false){
 if(boardPaused||document.hidden)return;
 const root=$('quotes');
 const config={width:'100%',height:'100%',locale:'zh_CN',colorTheme:['深海','石墨'].includes(themeNow())?'dark':'light',
 // Display the exact ticker once in the provider's label field, retaining the original quote symbol.
 showChart:false,showSymbolLogo:false,showFloatingTooltip:true,onlyDescription:true,dateRange:'1D',isTransparent:true,
 tabs:[{title:'自选',symbols:stocks.map(s=>({s:s==='SPY'?'AMEX:SPY':defaults.includes(s)?'NASDAQ:'+s:s,d:s}))}]};
 const key=JSON.stringify(config);
 if(!force&&key===widgetKey){
  // A local logo upload or reset does not change the provider subscriptions.
  for(const button of root.querySelectorAll('.chartPick')){
   const ticker=button.value.split(':').pop(),icon=button.querySelector('.brand');
   if(pref.logos===false){icon?.remove();continue}
   if(icon&&icon.getAttribute('src')===(images[ticker]||null))continue;
   icon?.remove();
   button.insertAdjacentHTML('afterbegin',badge(ticker));
  }
  fitWatchlist();return;
 }
 widgetKey=key;

 const list=config.tabs[0].symbols,mid=Math.ceil(list.length/2);
 const select=$('chartTicker'),old=select.value;
 select.replaceChildren(...list.map((item,i)=>new Option(stocks[i],item.s)));
 if(list.some(item=>item.s===old))select.value=old;
 const groups=list.length>1?[list.slice(0,mid),list.slice(mid)]:[list];
 const slots=groups.map((symbols,i)=>{
 const slot=document.createElement('div');
 const frame=document.createElement('iframe');
 frame.title='TradingView 自选行情 '+(i+1);
 frame.style='width:100%;height:100%;display:block;border:0';
 frame.src='https://www.tradingview-widget.com/embed-widget/market-overview/?locale=zh_CN#'+encodeURIComponent(JSON.stringify({...config,tabs:[{title:'自选',symbols}]}));
 const box=document.createElement('div'),controls=document.createElement('div');
 box.className='quoteFrame';box.append(frame);
 controls.className='chartRail';
 for(const {s} of symbols){
  const btn=document.createElement('button'),ticker=s.split(':').pop();
  btn.className='chartPick';btn.type='button';btn.value=s;
  btn.title='查看 '+ticker+' 分时走势';
  const company=marketNames[ticker]?.split(' · ')[0];
  if(company)btn.title+=' · '+company;
  btn.setAttribute('aria-label','查看 '+ticker+' 分时走势');
  btn.setAttribute('aria-pressed',String(s===select.value));
  btn.innerHTML=badge(ticker)+'<svg class="pickGlyph" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4v16h18M6 15l5-6 4 3 6-8"/></svg>';
  btn.onclick=()=>showSymbol(s);
  controls.append(btn);
 }
 slot.append(controls,box);
 return slot;
 });
 const link=document.createElement('a');
 link.href='https://www.tradingview.com/markets/stocks-usa/';
 link.target='_blank';link.rel='noopener noreferrer';link.textContent='行情 · TradingView';
 link.style.color='inherit';
 $('stamp').replaceChildren(link);
 root.replaceChildren(...slots);fitWatchlist();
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
const jobs=[[live,30,()=>{$('checked').textContent=feed.length?'缓存 · '+stamp(feed[0].t):'连接失败';if(!feed.length)$('news').innerHTML='<div class="empty">快讯暂不可用，将自动重试。<br><a href="https://wallstreetcn.com/live/global" target="_blank" rel="noopener">打开华尔街见闻 ↗</a></div>'}],[syncWatch,300]];
function refresh(force=false){
 if(document.hidden)return;
 for(const job of jobs){
 if(job.busy||!force&&Date.now()<job.next)continue;
 job.busy=true;job[0]().then(()=>job.next=Date.now()+job[1]*1000).catch(()=>{job[2]?.();job.next=Date.now()+60000}).finally(()=>job.busy=false)
 }}
let lock;
async function wake(){
 if(!pref.awake||document.hidden||lock)return;
 try{lock=await navigator.wakeLock.request('screen');$('awake').classList.add('on');lock.onrelease=()=>{lock=null;$('awake').classList.remove('on')}}catch{toast('常亮不可用，请检查系统自动锁定设置')}
}
$('awake').onclick=async()=>{pref.awake=!lock;save('mini.pref',pref);if(lock)await lock.release();else await wake()};
$('refresh').onclick=()=>{syncBoard();renderQuotes(true);refresh(true);toast('正在检查数据')};
function tick(){
 if(boardPaused||document.hidden)return;
 autoLayout();if(themeNow()!==document.body.dataset.theme)apply();
 $('now').textContent=hm();refresh()
}
function resume(){if(!boardPaused&&!document.hidden){syncBoard();wake();showNote();tick()}}
document.addEventListener('visibilitychange',()=>document.hidden?pauseBoard():restoreBoard());
window.addEventListener('pagehide',pauseBoard);
window.addEventListener('pageshow',restoreBoard);
window.addEventListener('online',resume);window.addEventListener('storage',e=>{if(e.key==='mini.book')book=read(e.key,book);if(e.key==='mini.boardCode')deviceCode=read(e.key,'');if(e.key==='mini.tasks')tasks=read(e.key,[]);if(e.key==='mini.pref'){pref=read(e.key,{});apply()}showNote()});
Object.assign(images,read('mini.art',{}));initBoard();initPersonal();apply();showNote();renderNews();renderQuotes();tick();wake();setInterval(tick,5000);

