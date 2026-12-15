'use strict';
const faces=['🐱','🐶','🦊','🐼','🐧','🐳','🦉','🐙','🍀','🌙','💻','📈','🎧','🎮','☕','🪐'];
function avatar(el,p){
 el.replaceChildren();
 el.classList.toggle("double",!p.photo&&typeof Intl.Segmenter==="function"&&[...new Intl.Segmenter().segment(p.face||"🪐")].length>1);
 el.dataset.size=['small','large'].includes(p.size)?p.size:'normal';
 el.dataset.cut=p.cut==='方圆'?'square':'round';
 el.style.background=p.bg||'var(--card)';
 if(/^data:image\/(jpeg|png|webp);base64,/.test(p.photo||'')){
  const img=new Image();img.src=p.photo;img.alt='头像';el.append(img)
 }else{
  el.textContent=p.face||'🪐';
  el.style.color=p.bg&&parseInt(p.bg.slice(1,3),16)*.299+parseInt(p.bg.slice(3,5),16)*.587+parseInt(p.bg.slice(5),16)*.114<140?'white':'#172a46'
 }
}
function paintProfile(){
 const p=pref.profile||{};
 $('portrait').hidden=!!p.hide;avatar($('portrait'),{cut:'方圆',...p})
}
function profileUI(){
 const p={face:'🪐',cut:'方圆',bg:'#f5f9ff',...pref.profile};
 modal('我的头像','<div id="facePreview"></div><div id="faces">'+faces.map(x=>'<button>'+x+'</button>').join('')+'</div>'+
 '<div class="actions"><input id="letters" placeholder="文字或 Emoji" maxlength="12"><label class="file">选择照片<input type="file" id="faceFile" accept="image/*"></label></div>'+
 '<div id="crop" hidden><label>缩放<input type="range" min="1" max="3" step="0.05" value="1" id="zoom"></label><label>左右<input type="range" min="-100" max="100" value="0" id="cx"></label><label>上下<input type="range" min="-100" max="100" value="0" id="cy"></label></div>'+
 '<label>头像大小<select id="avatarSize"><option value="small">紧凑</option><option value="normal">标准</option><option value="large">大号</option></select></label><label>外形<select id="cut"><option>圆形</option><option>方圆</option></select></label><label>底色<input id="ink" type="color"></label><label>隐藏头像<input type="checkbox" id="hideFace"></label><small id="faceHint">选择照片后只保存压缩的方形头像。已配对时，头像会随看板设置加密同步。</small><div class="actions"><button id="saveFace" class="primary">保存头像</button><button id="clearFace">恢复默认</button></div>');
 const preview=()=>avatar($('facePreview'),p);
 const pick=v=>{p.face=v;delete p.photo;$('crop').hidden=true;$('hideFace').checked=false;preview()};
 $('hideFace').checked=!!p.hide;$('cut').value=p.cut;$('ink').value=p.bg;
 $('avatarSize').value=p.size||'normal';
 $('avatarSize').onchange=e=>{p.size=e.target.value;preview()};
 $('cut').onchange=e=>{p.cut=e.target.value;preview()};
 $('ink').oninput=e=>{p.bg=e.target.value;preview()};
 for(const b of $('faces').children)b.onclick=()=>{$('letters').value='';pick(b.textContent)};
 $('letters').oninput=e=>{const v=e.target.value.trim();if(v)pick(typeof Intl.Segmenter==='function'?[...new Intl.Segmenter().segment(v)].slice(0,2).map(x=>x.segment).join(''):Array.from(v).slice(0,2).join(''))};
 $('faceFile').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;
  const url=URL.createObjectURL(file),img=new Image(),hint=$('faceHint'),button=$('saveFace');
  button.disabled=true;
  try{
   if(file.size>20000000||file.type.includes('svg'))throw Error();
   img.src=url;await img.decode();if(!hint.isConnected)return;
   const canvas=document.createElement('canvas');canvas.width=canvas.height=160;
   const paint=()=>{
    const n=Math.min(img.width,img.height)/Number($('zoom').value);
    const x=(img.width-n)*(100+Number($('cx').value))/200,y=(img.height-n)*(100+Number($('cy').value))/200;
    const ctx=canvas.getContext('2d');ctx.fillStyle=p.bg;ctx.fillRect(0,0,160,160);ctx.drawImage(img,x,y,n,n,0,0,160,160);
    p.photo=canvas.toDataURL('image/jpeg',.86);preview()
   };
   $('crop').hidden=false;$('hideFace').checked=false;$('letters').value='';
   for(const k of ['zoom','cx','cy']){$(k).value=k==='zoom'?1:0;$(k).oninput=paint}paint()
  }catch{hint.textContent='无法读取图片，请试试较小的 JPG 或 PNG。'}
  finally{button.disabled=false;URL.revokeObjectURL(url)}
 };
 $('saveFace').onclick=()=>{p.hide=$('hideFace').checked;change('profile',p);dialog.close()};
 $('clearFace').onclick=()=>{change('profile',null);dialog.close()};preview()
}
function fullActive(){return !!(document.fullscreenElement||document.webkitFullscreenElement)}
function applePad(){return /iPad/.test(navigator.userAgent)||(/Macintosh|MacIntel/.test(navigator.userAgent+' '+navigator.platform)&&navigator.maxTouchPoints>1)}
function installedPad(){return applePad()&&(navigator.standalone||matchMedia('(display-mode: standalone)').matches)}
function roomKey(){return 'mini.top.'+(fullActive()?'web':installedPad()?'home':'page')}
function positionBoard(){
 const chosen=Number(read(roomKey(),0));
 const top=[12,32,48,72,92].includes(chosen)?chosen:applePad()&&fullActive()?72:installedPad()?32:12;
 document.documentElement.style.setProperty('--topRoom',top+'px');
 document.documentElement.classList.toggle('extraRoom',top>32)
}
function reflectFull(){
 positionBoard();
 const on=fullActive(),name=on?'退出全屏':fullMethod()&&!installedPad()?'进入全屏':'显示与常亮';
 $('expandBoard').setAttribute('aria-label',name);$('expandBoard').title=name;
 $('expandBoard').classList.toggle('on',on);
 $('expandPath').setAttribute('d',on?'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6');
 if($('wideMode'))$('wideMode').textContent=name
}
function fullMethod(){
 const el=document.documentElement;
 if(document.fullscreenEnabled!==false&&typeof el.requestFullscreen==='function')return 'requestFullscreen';
 if(document.webkitFullscreenEnabled!==false&&typeof el.webkitRequestFullscreen==='function')return 'webkitRequestFullscreen';
 return ''
}
async function toggleFull(){
 const el=document.documentElement,was=fullActive(),method=fullMethod();
 if(!was&&installedPad()){screenUI();return}
 if(!was&&!method){screenUI('unsupported');return}
 if(dialog.open)dialog.close();
 try{
  if(was)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
  else if(method==='requestFullscreen')await el.requestFullscreen({navigationUI:'hide'});
  else await el.webkitRequestFullscreen();
  reflectFull();
  if(!was&&!fullActive())setTimeout(()=>{if(!fullActive()&&!dialog.open)screenUI('unchanged')},900)
 }catch(e){screenUI(was?'exit':'denied',e?.name)}
}
function screenUI(reason='',error=''){
 const active=fullActive(),key=roomKey(),top=Number(read(key,0));
 const msg=active?'网页全屏':installedPad()?'主屏幕独立窗口':reason==='denied'?'浏览器拒绝了全屏请求':reason==='unchanged'?'未检测到全屏切换':!fullMethod()?'当前窗口不支持网页全屏':'浏览器窗口';
 modal('显示与常亮','<strong>'+msg+'</strong>'+
 (error?'<small>浏览器返回 '+esc(error)+'</small>':'')+
 '<div>iPad 顶部的日期和电量由系统控制。用主屏幕图标启动即可隐藏 Safari 工具栏，无需再点全屏。Safari 全屏左上角的 × 是系统退出按钮。</div>'+
 '<label>顶部留白<select id="topRoom">'+[[0,'自动'],[12,'紧凑 · 12'],[32,'标准 · 32'],[48,'加高 · 48'],[72,'避开退出键 · 72'],[92,'最大 · 92']].map(([v,label])=>'<option value="'+v+'" '+(v===top?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'+
 '<small>只对本机当前显示模式生效，保留系统安全区。</small>'+
 (active||fullMethod()&&!reason&&!installedPad()?'<button id="wideMode" class="primary">'+(active?'退出网页全屏':'进入网页全屏')+'</button>':'')+
 '<button id="lit">'+(lock?'关闭常亮':'开启常亮')+'</button><button id="copyAddress">复制看板地址</button>');
 $('topRoom').onchange=e=>{save(key,+e.target.value);positionBoard()};
 if($('wideMode'))$('wideMode').onclick=()=>toggleFull();
 $('copyAddress').onclick=async e=>{const b=e.currentTarget,url=new URL('./',location.href).href;try{await navigator.clipboard.writeText(url);b.textContent='已复制看板地址'}catch{prompt('复制看板地址',url)}};
 $('lit').onclick=async()=>{await $('awake').onclick();screenUI(reason,error)}
}
const validMeter=v=>typeof v==='string'&&/^[a-f0-9-]{36}\.[\w-]{43}\.[\w-]{43}$/i.test(v);
const shared=()=>book.options.sharedMeter?.value;
function useMeter(code,s=null){
 wallet=code;snapshot=s;save('mini.quota',code);save('mini.balance',s);meter()
}
function clearMeterShare(){
 if(read('mini.fromBoard',false)){useMeter(null);localStorage.removeItem('mini.fromBoard')}
 delete book.options.sharedMeter;persist()
}
function receiveMeter(v){
 if(!v&&read('mini.fromBoard',false)){useMeter(null);localStorage.removeItem('mini.fromBoard')}
 if(!validMeter(v)||wallet===v||wallet&&!read('mini.fromBoard',false))return;
 useMeter(v);save('mini.fromBoard',true);balance().catch(()=>{})
}
async function fetchMeter(code){
 if(!validMeter(code))throw Error();
 const [blob,key]=await pull(code,'mini-codex-v1');if(!blob)return null;
 const raw=nacl.secretbox.open(dec(blob.body),dec(blob.nonce),key);if(!raw)throw Error();
 const s=JSON.parse(new TextDecoder().decode(raw));
 if(!Number.isFinite(s.checkedAt)||s.checkedAt>Date.now()+60000||s.checkedAt<=0||!Array.isArray(s.rows)||s.rows.length!==2)throw Error();
 return {checkedAt:s.checkedAt,rows:s.rows.map(r=>({remaining:Number.isFinite(r.remaining)?Math.max(0,Math.min(100,r.remaining)):null,resetAt:Number.isFinite(r.resetAt)?r.resetAt:null}))}
}
async function balance(){
 if(!wallet)return;
 const current=wallet,s=await fetchMeter(current);
 if(current===wallet&&s&&(!snapshot||s.checkedAt>snapshot.checkedAt))useMeter(current,s)
}
function pair(replace=false){
 replace=replace===true;
 const shown=!!(wallet&&snapshot),active=!!(deviceCode&&wallet&&shared()===wallet);
 modal(shown?'Codex · 已连接':'连接 Codex 额度',(shown?snapshot.rows.map((r,i)=>'<div>'+(i?'每周':'5 小时')+' · '+(r.resetAt?stamp(r.resetAt*1000)+' 重置':'重置时间未知')+'</div>').join('')+'<small>额度采样 · '+stamp(snapshot.checkedAt)+'</small>':'')+
 ((!shown||replace)?'<div class="linkSteps"><b>1　登录私有 VPS</b><a id="vpsLogin" href="https://pt-vps-tools.h1nano.chatgpt.site/hub/codex" target="_blank" rel="noreferrer noopener">打开 Codex 授权中心 ↗</a><small>点击「使用 ChatGPT 登录」，只在 OpenAI 官方网页输入一次性设备码。授权后回到私有中心，点「检查状态」。</small><b>2　连接这块看板</b><div>在私有中心点「显示看板连接码」，复制后在这里粘贴一次。</div><input id="meterCode" type="password" autocomplete="off" placeholder="看板连接码 · 自动验证"><small>不要粘贴设备验证码、密码或登录令牌。原 Scriptable 连接码也可用。</small><button id="importMeter" class="primary">验证连接</button></div>':'<a href="https://pt-vps-tools.h1nano.chatgpt.site/hub/codex" target="_blank" rel="noopener noreferrer">VPS 授权中心 · 刷新或退出登录 ↗</a><button id="replaceMeter">更换额度来源 / 转到 VPS</button>')+
 (wallet?'<button id="check">检查更新</button>':'')+
 (shown&&deviceCode?'<button id="shareQuota">'+(active?'停止共享额度':'同步额度到已配对设备')+'</button><small>共享的是额度专用读写码，通过现有加密看板传递，不含 ChatGPT 登录信息。已复制的码不会因停止共享而失效。</small>':'')+
 (wallet?'<button id="unlink">断开本机</button>':'')+
 '<small id="meterMsg"></small><details><summary>原版 Codex Mini 配对</summary><button id="oldLink">'+(wallet?'复制原有配对码':'创建旧版配对码')+'</button></details>');
 if($('replaceMeter'))$('replaceMeter').onclick=()=>pair(true);
 if($('meterCode'))$('meterCode').oninput=e=>{
  const code=e.target.value.trim();
  $('meterMsg').textContent=code.startsWith('DM1.')?'这是看板设备码，请复制私有中心的看板连接码。':'';
  if(validMeter(code))$('importMeter').click()
 };
 if($('importMeter'))$('importMeter').onclick=async()=>{
  const v=$('meterCode').value.trim(),msg=$('meterMsg'),b=$('importMeter');b.disabled=true;msg.textContent='正在验证加密快照…';
  try{
   const s=await fetchMeter(v);if(!msg.isConnected)return;
   if(!s){msg.textContent='尚未收到额度，请在授权中心检查状态。';return}
   if(active&&v!==wallet)updateSetting('sharedMeter',confirm('要让已经共享额度的设备一起切换吗？')?v:null);
   localStorage.removeItem('mini.fromBoard');useMeter(v,s);pair()
  }catch{msg.textContent='无法读取，请核对连接码和网络。'}finally{b.disabled=false}
 };
 if($('shareQuota'))$('shareQuota').onclick=()=>{updateSetting('sharedMeter',active?null:wallet);pair()};
 if(wallet){
  $('check').onclick=async e=>{const b=e.currentTarget;try{await balance();b.textContent=snapshot?'最近采样 '+stamp(snapshot.checkedAt):'等待新快照'}catch{b.textContent='读取失败，请稍后重试'}};
  $('unlink').onclick=()=>{if(confirm('仅清除本机额度和配对，VPS 登录仍保留。是否继续？已共享的额度可先停止共享。')){useMeter(null);localStorage.removeItem('mini.fromBoard');dialog.close()}};
 }
 $('oldLink').onclick=async e=>{
  const b=e.currentTarget;b.disabled=true;
  try{
   if(!wallet){
    const id=crypto.randomUUID(),token=enc(crypto.getRandomValues(new Uint8Array(32)));
    await request('sync/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,token})});
    useMeter([id,token,enc(crypto.getRandomValues(new Uint8Array(32)))].join('.'));pair();$('oldLink').parentElement.open=true;return
   }
   try{await navigator.clipboard.writeText(wallet);b.textContent='已复制'}catch{prompt('复制连接码',wallet)}
  }catch{b.textContent='创建失败，请重试'}finally{b.disabled=false}
 }
}
function initPersonal(){
 $('expandBoard').onclick=()=>toggleFull();
 window.addEventListener('pageshow',reflectFull);document.addEventListener('visibilitychange',positionBoard);
 for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,reflectFull);
 reflectFull();
 $('portrait').onclick=profileUI;$('quota').onclick=pair;
 const openLink=()=>{if(location.hash==='#codex')pair()};
 window.addEventListener('hashchange',openLink);
 dialog.addEventListener('close',()=>{if(location.hash==='#codex')history.replaceState(null,'',location.pathname)});
 openLink();
 if(deviceCode&&shared()&&read('mini.fromBoard',false))receiveMeter(shared())
}
