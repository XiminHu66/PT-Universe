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
function initPersonal(){
 $('expandBoard').onclick=()=>toggleFull();
 window.addEventListener('pageshow',reflectFull);document.addEventListener('visibilitychange',positionBoard);
 for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,reflectFull);
 reflectFull();
 $('portrait').onclick=profileUI;
}
