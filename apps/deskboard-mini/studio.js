'use strict';
const styleKeys=['order','reverse','logos','wallpaper','blur','opacity','skyMotion'];
const layoutKeys=[...styleKeys,'theme','icons','color','plain','night','space','split','focus','nospark','dense','size','serif','red'];
const widgets={clock:'时间天气',rem:'日程便签',month:'月历',quota:'Codex'};
const colors={默认:'',工作:'#3864d5',家庭:'#098c72',旅行:'#be7620',个人:'#9460cf',重要:'#cf445d'};
const preset={
 '日常':{space:'舒适',split:'46',theme:'雾白'},
 '盘中':{space:'紧凑',split:'50',dense:true,theme:'晴蓝',wallpaper:'海湾'},
 '周末':{space:'加大',split:'42',focus:true,theme:'松绿',wallpaper:'森林',order:['clock','month','rem','quota']},
 '夜读':{space:'舒适',split:'42',theme:'深海',serif:true,nospark:true,wallpaper:'暮色'}
};
const modes=['盘中','工作日休市','周末与假日'];
const holidays=new Set(('2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 '+
'2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24 '+
'2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25').split(' '));
const half=new Set(['2026-11-27','2026-12-24','2027-11-26','2028-07-03','2028-11-24']);
function period(now=Date.now()){
 const d=day(now,et),t=hm(now,et);
 if(holidays.has(d)||[0,6].includes(new Date(d+'T12:00:00Z').getUTCDay()))return 2;
 return t>='09:30'&&t<(half.has(d)?'13:00':'16:00')?0:1
}
function plans(){return {...preset,...pref.layouts}}
function rule(i){return pref.rules?.[i]||['盘中','日常','周末'][i]}
function change(k,v){
 pref[k]=v;updateSetting(k,v);apply()
}
function autoLayout(){
 if(!pref.autoMode)return;
 const i=period(),key=i+'/'+rule(i);
 if(pref.activeRule!==key)useLayout(rule(i),key)
}
function useLayout(name,auto=null){
 const plan=plans()[name];if(!plan)return;
 for(const k of layoutKeys){
  const v=plan[k]??null;
  if(JSON.stringify(v)===JSON.stringify(pref[k]??null))continue;
  if(v==null)delete pref[k];else pref[k]=v;updateSetting(k,v)
 }
 if(!auto&&pref.autoMode){pref.autoMode=false;updateSetting('autoMode',false)}
 pref.activeRule=auto;updateSetting('activeRule',auto);apply()
}
function noteStyle(t){
 const c=t.tag==='自选'?t.tone:colors[t.tag];
 return /^#[a-f0-9]{6}$/i.test(c)?'data-note="'+esc(t.tag)+'" style="--note:'+c+'"':''
}
function colorChoice(t){
 const tag=t?.tag||'默认';
 return '<div class="noteColors"><input type="hidden" id="tag" value="'+esc(tag)+'">'+Object.entries(colors).map(([name,c])=>'<button type="button" data-tag="'+name+'" style="--chip:'+(c||'var(--muted)')+'">'+name+'</button>').join('')+'<input type="color" title="自选颜色" id="tone" value="'+esc(t?.tone||'#d35d80')+'"></div>'
}
function bindNoteColors(){
 const buttons=[...document.querySelectorAll('[data-tag]')];
 function set(name){$('tag').value=name;buttons.forEach(b=>b.classList.toggle('selected',b.dataset.tag===name));$('tone').classList.toggle('selected',name==='自选')}
 buttons.forEach(b=>b.onclick=()=>set(b.dataset.tag));$('tone').oninput=()=>set('自选');set($('tag').value)
}
const images={};
function badge(s){
 if(pref.logos===false)return '';
 if(images[s])return '<img class="brand" alt="" src="'+esc(images[s])+'">';
 const logo=brands[({GOOG:'GOOGL','BTC-USD':'BTCUSD','ETH-USD':'ETHUSD'})[s]||s];
 if(!logo)return '<span class="brand mono">'+esc(s.slice(0,1))+'</span>';
 return '<svg class="brand" aria-hidden="true" viewBox="0 0 24 24"><path fill="'+logo[0]+'" d="'+logo[1]+'"/></svg>'
}
async function uploadArt(file,id){
 if(!file)return;
 if(!/^image\/(png|webp|jpeg|avif)$/.test(file.type)||file.size>15000000)throw Error();
 const img=new Image(),url=URL.createObjectURL(file);
 try{
 img.src=url;await img.decode();
 const bg=id==='_wall',scale=Math.min(1,(bg?1800:90)/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
 const data=canvas.toDataURL(bg?'image/jpeg':'image/png',.8);
 if(data.length>(bg?1300000:65000))throw Error();
 const copy={...images,[id]:data};if(JSON.stringify(copy).length>1800000)throw Error();
 save('mini.art',copy);images[id]=data
 }finally{URL.revokeObjectURL(url)}
}
const skies={
 '海湾':'linear-gradient(135deg,#aad2f8,#e3edf7 38%,#87bdce 68%,#8fb4eb)',
 '森林':'linear-gradient(145deg,#bdddc3,#e1e8cf 30%,#85bda7 76%,#538476)',
 '暮色':'linear-gradient(145deg,#5861a3,#ae89ad 55%,#ebae90)',
 '晨光':'linear-gradient(145deg,#ffc997,#fee9c2 42%,#eba089 70%,#d89099)'
};
function ordered(){return [...new Set([...(pref.order||[]),...Object.keys(widgets)])].filter(k=>Object.hasOwn(widgets,k))}
function styleBoard(){
 const bg=pref.wallpaper,img=bg==='照片'&&images._wall;
 $('wall').style.backgroundImage=img?'url("'+img+'")':skies[bg]||'none';
 $('wall').style.filter='blur('+(Number(pref.blur)||0)+'px)';
 document.body.classList.toggle('glass',!!(img||skies[bg]));
 document.body.style.setProperty('--opacity',(pref.opacity??87)+'%');
 document.body.classList.toggle('reverse',!!pref.reverse);
 document.body.classList.toggle('still',pref.skyMotion===false);
 const clockWeight=pref.profile?.hide?19:({small:21,large:25}[pref.profile?.size]||23);
 const sizes={clock:clockWeight,rem:pref.focus?75-clockWeight:59-clockWeight,month:19,quota:18};
 $('overview').style.setProperty('--layout',ordered().filter(k=>!pref.focus||k!=='quota').map(k=>sizes[k]+'fr').join(' ')+' 48px');
 ordered().forEach((k,i)=>$(k).style.order=i);
 paintSky();renderQuotes()
}
let lastScene;
function paintSky(){
 const now=hm(),c=weather?.c;
 const night=now<(weather?.sunrise?.slice(11,16)||'07:00')||now>=(weather?.sunset?.slice(11,16)||'19:00');
 const kind=c>=95?'storm':(c>=71&&c<=77||c===85||c===86)?'snow':c>=51?'rain':c>=45?'fog':c>=2?'cloud':c==null?'unknown':'clear';
 const key=kind+night;if(key===lastScene)return;lastScene=key;
 const svg=$('clock').querySelector('svg');
 svg.dataset.scene=kind;svg.dataset.night=String(night);
 const light=night?'<path fill="#9da8ef" d="M192 17a17 17 0 1 0 16 24 18 18 0 0 1-16-24"/><path stroke="#939cda" stroke-width="3" stroke-linecap="round" d="M140 17h.1M216 6h.1M100 30h.1"/>':'<circle cx="189" cy="31" r="17" fill="#ffb641"/>';
 const cloud='<path class="cloud" fill="'+(night?'#9baccd':'#fdfefe')+'" d="M128 45a11 11 0 0 1 11-11 18 18 0 0 1 35-1 13 13 0 0 1 21 10q0 9-12 9h-44q-11 0-11-7Z"/>';
 const drops=Array.from({length:6},(_,i)=>'<path class="fall" style="animation-delay:-'+i*.17+'s" stroke="currentColor" stroke-width="'+(kind==='snow'?4:2)+'" stroke-linecap="round" d="M'+(136+i*10)+' 56l-2 '+(kind==='snow'?1:7)+'"/>').join('');
 svg.innerHTML=(kind==='unknown'?'':light)+(kind==='clear'||kind==='unknown'?'':cloud)+(['snow','rain','storm'].includes(kind)?drops:'')+(kind==='storm'?'<path fill="#efa72e" d="M161 47l-9 16h8l-3 12 14-19h-9l5-9Z"/>':'')+(kind==='fog'?'<path stroke="currentColor" opacity=".4" stroke-width="4" d="M56 40h70M100 54h105"/>':'')+'<g fill="currentColor"><path opacity=".12" d="M0 42 Q45 29 114 70 T240 31V105H0Z"/><path opacity=".22" d="M0 65 Q70 40 142 78 T240 47V105H0Z"/><path opacity=".35" d="M0 85 Q107 105 240 64V105H0Z"/></g>'
}

function layoutEditor(){
 const names=Object.keys(plans()),opts=chosen=>names.map(n=>'<option '+(n===chosen?'selected':'')+'>'+esc(n)+'</option>').join('');
 return '<h4>顶部组件顺序</h4><small>按住拖动，或用箭头移动。窄屏使用固定顺序。</small><div id="sorter">'+ordered().map((k,i)=>'<div data-widget="'+k+'"><span>⠿</span>'+widgets[k]+'<div><button aria-label="左移" data-move="-1" '+(!i?'disabled':'')+'>‹</button><button aria-label="右移" data-move="1" '+(i===3?'disabled':'')+'>›</button></div></div>').join('')+'</div>'+
 '<label>左侧新闻，右侧行情<input type="checkbox" id="reverse" '+(pref.reverse?'checked':'')+'></label><div class="actions"><input id="layoutName" maxlength="18" placeholder="给当前布局命名"><button id="savePlan" class="primary">保存布局</button></div>'+
 '<div class="actions"><select id="plan">'+opts('日常')+'</select><button id="usePlan">使用并切为手动</button><button id="dropPlan">删除</button></div><small>保存当前配色、字号、布局与壁纸选项，不含自选列表、日程或图片文件。</small>'+
 '<label>按美股时段自动切换<input type="checkbox" id="automatic" '+(pref.autoMode?'checked':'')+'></label>'+modes.map((m,i)=>'<label>'+(period()===i?'● ':'')+m+'<select data-rule="'+i+'">'+opts(rule(i))+'</select></label>').join('')+'<small>美东常规交易时段，含 2026–2028 年 NYSE 公布的休市和提前收盘日。之后按工作日估算。更改时段后立即套用当前方案。</small>'
}
function bindLayout(){
 function move(from,to){
  const a=ordered();if(from===to||to<0||to>=a.length)return;
  a.splice(to,0,a.splice(from,1)[0]);change('order',a);studio('布局')
 }
 const tiles=[...document.querySelectorAll('[data-widget]')];
 tiles.forEach((b,i)=>{
  b.querySelectorAll('button').forEach(btn=>btn.onclick=()=>move(i,i+Number(btn.dataset.move)));
  b.onpointerdown=e=>{
   if(e.target.closest('button'))return;
   b.setPointerCapture(e.pointerId);b.classList.add('moving');
   let dest=i;
   const drag=e=>{
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-widget]');
    dest=target?tiles.indexOf(target):i;tiles.forEach((el,j)=>el.classList.toggle('over',dest===j))
   };
   const stop=()=>{tiles.forEach(el=>el.classList.remove('moving','over'));b.onpointermove=b.onpointerup=b.onpointercancel=null};
   b.onpointermove=drag;b.onpointercancel=stop;b.onpointerup=e=>{drag(e);stop();move(i,dest)}
  }
 });
 $('reverse').onchange=e=>change('reverse',e.target.checked);
 $('savePlan').onclick=()=>{
  const name=$('layoutName').value.trim();
  if(!name||Object.hasOwn(preset,name)||Object.hasOwn(Object.prototype,name)){alert('请输入新的布局名称');return}
  if(pref.layouts?.[name]&&!confirm('覆盖已有布局？'))return;
  change('layouts',{...pref.layouts,[name]:Object.fromEntries(layoutKeys.map(k=>[k,pref[k]??null]))});
  studio('布局');$('plan').value=name
 };
 $('usePlan').onclick=()=>{useLayout($('plan').value);dialog.close()};
 $('dropPlan').onclick=()=>{
  const name=$('plan').value,copy={...pref.layouts};
  if(Object.hasOwn(preset,name)){alert('内置方案保留');return}
  if(modes.some((_,i)=>rule(i)===name)){alert('请先修改对应的时段方案');return}
  delete copy[name];change('layouts',copy);studio('布局')
 };
 $('automatic').onchange=e=>{change('autoMode',e.target.checked);change('activeRule',null);autoLayout()};
 document.querySelectorAll('[data-rule]').forEach(b=>b.onchange=()=>{change('rules',{...pref.rules,[b.dataset.rule]:b.value});autoLayout()})
}
function artInput(id,label){return '<label class="file">'+label+'<input type="file" data-art="'+id+'" accept="image/jpeg,image/png,image/webp,image/avif"></label>'}
function wallEditor(){
 return '<h4>背景与天气</h4><div id="paints">'+['无',...Object.keys(skies),'照片'].map(n=>'<button class="'+((pref.wallpaper||'无')===n?'chosen':'')+'" data-paint="'+n+'"><span style="background:'+(skies[n]||'var(--bg)')+'"></span>'+n+'</button>').join('')+'</div><div class="actions">'+artInput('_wall','选择照片')+'<button data-clear="_wall">移除照片</button></div>'+
 '<label>背景模糊<input type="range" id="blur" min="0" max="30" value="'+(pref.blur??0)+'"><span id="blurLabel">'+(pref.blur??0)+' px</span></label><label>卡片不透明度<input type="range" id="opacity" min="55" max="100" value="'+(pref.opacity??87)+'"><span id="opacityLabel">'+(pref.opacity??87)+' %</span></label>'+
 '<label>显示天气插画<input id="illustrate" type="checkbox" '+(!pref.plain?'checked':'')+'></label><label>云层、雨雪动效<input id="skyMotion" type="checkbox" '+(pref.skyMotion!==false?'checked':'')+'></label><small>插画随 Kirkland 天气和日出日落切换，遵循系统减少动态效果设置。照片与图标仅保存在此设备，请在 iPad 上单独选取。</small>'
}
function studio(tab='布局'){
 const icons=tab==='图标';
 modal('个性化','<div class="switch">'+['布局','壁纸','图标','头像'].map(n=>'<button data-page="'+n+'" class="'+(n===tab?'on':'')+'">'+n+'</button>').join('')+'</div>'+
 (tab==='布局'?layoutEditor():icons?'<label>显示股票标志<input type="checkbox" id="logos" '+(pref.logos!==false?'checked':'')+'></label><small>内置常见品牌标志，其他代码显示首字母。自选图片仅保存在本机。</small><div class="brandList">'+stocks.map(s=>'<div class="entry"><b>'+badge(s)+esc(s)+'</b>'+artInput(s,'选图')+'<button data-clear="'+esc(s)+'">还原</button></div>').join('')+'</div>':wallEditor())+
 '<button id="returnSet">返回看板设置</button>');
 dialog.className='studio';$('returnSet').onclick=settings;
 document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>b.dataset.page==='头像'?profileUI():studio(b.dataset.page));
 if(tab==='布局'){bindLayout();return}
 if(icons)$('logos').onchange=e=>{change('logos',e.target.checked);studio(tab)};
 else{
  document.querySelectorAll('[data-paint]').forEach(b=>b.onclick=()=>{
   if(b.dataset.paint==='照片'&&!images._wall){document.querySelector('[data-art]').click();return}
   change('wallpaper',b.dataset.paint);studio(tab)
  });
  for(const k of ['blur','opacity']){
   $(k).oninput=e=>{pref[k]=+e.target.value;$(k+'Label').textContent=pref[k]+(k==='blur'?' px':' %');styleBoard()};
   $(k).onchange=()=>change(k,pref[k])
  }
  $('illustrate').onchange=e=>change('plain',!e.target.checked);
  $('skyMotion').onchange=e=>change('skyMotion',e.target.checked)
 }
 document.querySelectorAll('[data-art]').forEach(el=>el.onchange=async()=>{
  try{await uploadArt(el.files[0],el.dataset.art);if(!icons)change('wallpaper','照片');else change('logos',true);studio(tab)}
  catch{alert('图片无法保存。请选择较小的 JPG、PNG 或 WebP 文件。')}
 });
 document.querySelectorAll('[data-clear]').forEach(el=>el.onclick=()=>{
  delete images[el.dataset.clear];save('mini.art',images);
  if(!icons&&pref.wallpaper==='照片')change('wallpaper','无');
  renderQuotes();studio(tab)
 })
}
