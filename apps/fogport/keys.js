const bindings={next:'E',leave:'X',escape:'X',fight:'A',shield:'S',skip:'Space',profile:'C',stock:'I',market:'M',guide:'G',home:'H',history:'L',log:'J',prepare:'B',meds:'Q',sort:'Z',card:'T',boss:'V',turn:'R',new:'N',help:'?',fullscreen:'F'};
const numbered=['take','route','choose','select','use','start','carry','target'];
const show=['next','leave','escape','fight','shield','skip','prepare','sort','meds','card','boss','new'];
export function labelKeys(root){
 const seq={};
 for(const b of root.querySelectorAll('button[data-do]')){
  const action=b.dataset.do.split(':')[0];
  let key=bindings[action];
  if(numbered.includes(action)){
   seq[action]=(seq[action]||0)+1;
   if(seq[action]<10) key=String(seq[action]);
  }
  if(!key||b.dataset.key)continue;
  b.dataset.key=key;
  b.setAttribute('aria-keyshortcuts',key);
  b.title=(b.title||b.textContent||b.getAttribute('aria-label'))+' ['+key+']';
  if(numbered.includes(action)||show.includes(action)||action==='profile'){
    const k=document.createElement('kbd');
    k.setAttribute('aria-hidden','true');
    k.textContent=key==='Space'?'空格':key;
    b.append(k);
  }
 }
}
export function keyGuide(){
 return `<div class="keyList">${[
  ['1–4','拾取对应物资'],['E / 空格','搜索或选择路线'],['1–9','按顺序选路线、卡牌或补给'],
  ['X ×2','撤离或紧急撤离'],['A / S','交战 / 护盾'],['空格','跳过战斗演出'],
  ['C / B','角色 / 整备'],['Q / T','补给 / 战术卡'],['Z / R','整理 / 旋转'],['Tab','放大背包'],['Ctrl + 点击','快速装入或放回'],
  ['I / H','仓库 / 藏身处'],['M / G','行情 / 图鉴'],['N / L','新局 / 记录'],
  ['J','本局战报'],['V','查看主机挑战'],['F','切换全屏'],['? / Esc','帮助 / 关闭面板']
 ].map(([k,v])=>`<div><kbd>${k}</kbd>${v}</div>`).join('')}</div>
 <small>键位默认开启。数字按当前画面顺序排列，输入文字时暂停。鼠标点击撤离仍直接执行。</small>`;
}
export function fullscreenLabel(){
 const b=document.querySelector('[data-do=fullscreen]');
 if(!b)return;
 const label=document.fullscreenElement?'退出全屏':'全屏';
 b.setAttribute('aria-label',label);
 b.title=label+' [F]';
 b.querySelector('span').textContent=label;
}
export async function fullscreen(notify){
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
 }catch{notify('此浏览器无法进入全屏，已使用铺满窗口布局')}
}
export function shortcuts(dialog,notify){
 let pending,deadline;
 function cancel(){
  if(pending){
   pending.classList.remove('confirmKey');
   pending.querySelector('.keyHint')?.remove();
   pending=null;
   clearTimeout(deadline);
  }
 }
 document.addEventListener('fullscreenchange',fullscreenLabel);
 document.addEventListener('pointerdown',cancel,true);
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.defaultPrevented||
    e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  const space=e.code==='Space';
  const key=space?'Space':e.key.toUpperCase();
  if(key==='Escape'){cancel();return}
  if(key==='F'){
    e.preventDefault();
    if(!e.repeat) fullscreen(notify);
    return;
  }
  if(key==='R')return; // managed by the drag handler
  if(!/^[A-Z1-9?]$/.test(key)&&!space)return;
  const root=dialog.open?dialog:document;
  if(space&&!root.querySelector('[data-do="skip"]')){
    if(e.repeat||e.target.matches('[data-do=fight],[data-do=shield],[data-do=escape]')){
      e.preventDefault();
      return;
    }
    if(e.target.matches('button:focus-visible'))return;
  }
  const b=root.querySelector('[data-key="'+key+'"]')||(!dialog.open&&space?root.querySelector('[data-do=next]'):null);
  if(!b||b.disabled){
    if(!e.repeat&&dialog.open&&dialog.dataset.locked!=='true'&&key===dialog.dataset.toggle){
      e.preventDefault();dialog.close();
    }
    return;
  }
  e.preventDefault();
  if(e.repeat)return;
  if(key==='X'&&pending!==b){
    cancel();
    pending=b;
    b.classList.add('confirmKey');
    const msg=document.createElement('span');
    msg.className='keyHint';
    msg.textContent='再按 X 确认';
    b.append(msg);
    deadline=setTimeout(cancel,2600);
    return;
  }
  cancel();
  b.click();
 });
}
