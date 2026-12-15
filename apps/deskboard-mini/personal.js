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
function reflectFull(){
 const on=fullActive(),name=on?'退出全屏':'进入全屏';
 $('expandBoard').setAttribute('aria-label',name);$('expandBoard').title=name;
 $('expandBoard').classList.toggle('on',on);
 $('expandPath').setAttribute('d',on?'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6':'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6');
 if($('wideMode'))$('wideMode').textContent=name
}
async function toggleFull(){
 const root=document.documentElement,was=fullActive();
 if(dialog.open)dialog.close();
 try{
  if(was)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
  else if(root.requestFullscreen&&document.fullscreenEnabled!==false)await root.requestFullscreen({navigationUI:'hide'});
  else if(root.webkitRequestFullscreen)await root.webkitRequestFullscreen();
  else throw Error();
  reflectFull();
  if(!was&&!fullActive())setTimeout(()=>{if(!fullActive()&&!dialog.open)screenUI(true)},750)
 }catch{screenUI(true)}
}
function screenUI(blocked=false){
 const installed=navigator.standalone||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches;
 modal('全屏与常亮','<strong>'+(fullActive()?'系统全屏已启用':installed?'独立窗口':'浏览器窗口')+'</strong>'+
 (blocked?'<div>系统未允许此次切换。请先将看板窗口最大化，或在 Safari 打开看板后点右上角四角图标。</div>':'')+
 '<button id="wideMode" class="primary">'+(fullActive()?'退出全屏':'进入全屏')+'</button><small>点首页四角图标可快速切换。系统可能在切换 App 后退出全屏，返回时再点一次。日期、电量和手势条是否隐藏由 iPadOS 决定。</small>'+
 '<div>安装时，用 Safari 分享 → 添加到主屏幕 → 作为网页 App 打开。从主屏幕图标启动。若窗口未铺满屏幕，在设置 → 多任务与手势中选择全屏幕 App。</div><small>如需重装，请先保存设备配对码和本机图片。仅更新页面无需卸载。</small><button id="lit">'+(lock?'关闭常亮':'开启常亮')+'</button>');
 $('wideMode').onclick=()=>toggleFull();
 $('lit').onclick=async()=>{await $('awake').onclick();screenUI()}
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
function pair(){
 const shown=!!(wallet&&snapshot),active=!!(deviceCode&&wallet&&shared()===wallet);
 modal('Codex · 剩余额度',(shown?snapshot.rows.map((r,i)=>'<div>'+(i?'每周':'5 小时')+' · '+(r.resetAt?stamp(r.resetAt*1000)+' 重置':'重置时间未知')+'</div>').join('')+'<small>手机采样 · '+stamp(snapshot.checkedAt)+'</small>':'')+
 (!shown?'<strong>在手机上运行 Codex Easy，复制连接码</strong><small>只需一次。在这里粘贴手机生成的码，勿输入 ChatGPT 密码或设备同步码。</small><input id="meterCode" type="password" autocomplete="off" placeholder="粘贴 Codex 连接码"><button id="importMeter" class="primary">连接并读取额度</button>':'')+
 (wallet?'<button id="check">检查更新</button>':'')+
 (shown&&deviceCode?'<button id="shareQuota">'+(active?'停止共享额度':'同步额度到已配对设备')+'</button><small>共享的是额度专用读写码，通过现有加密看板传递，不含 ChatGPT 登录信息。已复制的码不会因停止共享而失效。</small>':'')+
 (wallet?'<button id="unlink">断开本机</button>':'')+
 '<small id="meterMsg"></small><details><summary>原版 Codex Mini 配对</summary><button id="oldLink">'+(wallet?'复制原有配对码':'创建旧版配对码')+'</button></details>');
 if($('importMeter'))$('importMeter').onclick=async()=>{
  const v=$('meterCode').value.trim(),msg=$('meterMsg'),b=$('importMeter');b.disabled=true;
  try{
   const s=await fetchMeter(v);if(!msg.isConnected)return;
   if(!s){msg.textContent='手机尚未上传，请先运行脚本。';return}
   if(active&&v!==wallet)updateSetting('sharedMeter',null);
   localStorage.removeItem('mini.fromBoard');useMeter(v,s);pair()
  }catch{msg.textContent='无法读取，请核对连接码和网络。'}finally{b.disabled=false}
 };
 if($('shareQuota'))$('shareQuota').onclick=()=>{updateSetting('sharedMeter',active?null:wallet);pair()};
 if(wallet){
  $('check').onclick=async e=>{const b=e.currentTarget;try{await balance();b.textContent=snapshot?'最近采样 '+stamp(snapshot.checkedAt):'等待手机上传'}catch{b.textContent='读取失败，请稍后重试'}};
  $('unlink').onclick=()=>{if(confirm('清除本机额度和配对？已共享的额度可先停止共享。')){useMeter(null);localStorage.removeItem('mini.fromBoard');dialog.close()}};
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
 for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,reflectFull);
 reflectFull();
 $('portrait').onclick=profileUI;$('quota').onclick=pair;
 if(deviceCode&&shared()&&read('mini.fromBoard',false))receiveMeter(shared())
}
