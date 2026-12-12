import {cells,columns,footprint,proposal,turnLimit,canReturn} from './pack.js?v=13';
import {readout,sprite} from './ui.js?v=13';

// Pointer capture keeps keyboard input available while carrying an item.
export function packing({main,dialog,run,commit,notify}){
 let held,hovered,ghost,marked,swallow=false,last;
 const itemAt=uid=>[...run().bag,...run().field].find(i=>i.uid===uid);
 const nodeAt=el=>el?.closest('main .layout [data-uid]');
 function inspect(node,vertical){
  const id=node?.dataset.uid;
  if(hovered===id&&vertical===undefined)return;
  hovered=id;
  const pane=main.querySelector('.scanner');
  if(pane)pane.innerHTML=readout(run(),itemAt(id),vertical);
 }
 function clearMarks(){
  marked?.remove();marked=null;
  main.querySelectorAll('.returnTarget,.tradeTarget').forEach(n=>n.classList.remove('returnTarget','tradeTarget'));
 }
 function end(){
  clearMarks();
  ghost?.remove();ghost=null;
  if(held){
   const {node,pid,item}=held;
   if(held.vertical!==!!item.vertical)inspect(node,!!item.vertical);
   held=null;
   node.classList.remove('held');
   if(node.hasPointerCapture(pid))node.releasePointerCapture(pid);
  }
  document.body.classList.remove('carrying');
 }
 function clear(){end();hovered=null}
 function reset(){clear();last=null}
 function start(e){
  if(!e.isPrimary||e.button!==0||dialog.open||e.ctrlKey||e.metaKey||run().phase!=='field')return;
  const node=nodeAt(e.target);
  if(!node||e.target.closest('.take'))return;
  const item=itemAt(node.dataset.uid);
  if(!item||item.fixed)return;
  const b=node.getBoundingClientRect(),[w,h]=footprint(item);
  const bag=run().bag.includes(item);
  const dx=bag?Math.floor((e.clientX-b.left)/b.width*w):0;
  const dy=bag?Math.floor((e.clientY-b.top)/b.height*h):0;
  held={node,pid:e.pointerId,item,bag,dx,dy,x:e.clientX,y:e.clientY,vertical:!!item.vertical};
 }
 function paint(){
  const d=held,r=run();
  const grid=main.querySelector('.rack .slots');
  if(!grid||!d.node.isConnected)return end();
  clearMarks();
  const {x,y,item,vertical}=d;
  const box=grid.getBoundingClientRect();
  const col=columns(r),row=r.pack===2?3:2;
  const gap=parseFloat(getComputedStyle(grid).columnGap)||0;
  const pitchX=(box.width+gap)/col,pitchY=(box.height+gap)/row;
  const left=Math.floor((x-box.left+gap/2)/pitchX)-d.dx;
  const top=Math.floor((y-box.top+gap/2)/pitchY)-d.dy;
  const inside=x>=box.left&&x<box.right&&y>=box.top&&y<box.bottom;
  d.pos=inside&&left>=0&&left<col&&top>=0&&top<row?top*col+left:-1;
  const [w,h]=footprint(item,vertical);
  const dest=proposal(r,item,d.pos,vertical);
  const target=document.elementFromPoint(x,y);
  const loot=target?.closest('main .loot');
  d.back=d.bag&&loot&&canReturn(r,item);
  if(d.back)loot.classList.add('returnTarget');
  const hint=d.back?'放回现场':dest?.swap?'交换位置':dest?'松开放置':inside?'位置冲突':loot&&d.bag?'仅能放回本站拾取物':'移至背包格位';
  if(inside){
   marked=document.createElement('div');
   marked.className='dropPrint '+(dest?'fits':'blocked');
   Object.assign(marked.style,{left:left*pitchX+'px',top:top*pitchY+'px',width:w*pitchX-gap+'px',height:h*pitchY-gap+'px'});
   grid.append(marked);
   if(dest?.swap)for(const el of grid.querySelectorAll('[data-uid]')){
    if(el.dataset.uid===dest.swap.uid)el.classList.add('tradeTarget');
   }
  }
  ghost.classList.toggle('ok',!!dest||!!d.back);
  ghost.classList.toggle('up',!!vertical);
  ghost.classList.toggle('overGrid',inside);
  ghost.querySelector('span').textContent=hint+'  ·  '+w+'×'+h;
  ghost.style.left=Math.min(window.innerWidth-159,Math.max(3,x+15))+'px';
  ghost.style.top=Math.min(window.innerHeight-101,Math.max(3,y-90))+'px';
 }
 function move(e){
  if(!held){if(!dialog.open&&run().phase==='field')inspect(nodeAt(e.target));return}
  if(held.pid!==e.pointerId)return;
  const d=held;
  if(!ghost){
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)return;
   if(!d.node.isConnected)return end();
   d.node.setPointerCapture(d.pid);
   d.node.classList.add('held');
   document.body.classList.add('carrying');
   ghost=document.createElement('div');
   ghost.className='carried';
   ghost.innerHTML=sprite(d.item)+'<span></span>';
   document.body.append(ghost);
  }
  d.x=e.clientX;d.y=e.clientY;
  paint();
 }
 function release(e){
  if(!held||held.pid!==e.pointerId)return;
  if(!ghost){
   const d=held;
   end();
   if(d.vertical!==!!d.item.vertical){swallow=true;commit('flip',d.item.uid)}
   return;
  }
  held.x=e.clientX;held.y=e.clientY;
  paint();
  const d=held;
  end();swallow=true;
  if(!d)return;
  if(d.back)return commit('back',d.item.uid);
  if(d.pos>=0)return commit('place',d.item.uid,d.pos,d.vertical);
  notify('已取消移动');
 }
 function onKey(e){
  if(e.defaultPrevented||dialog.open||run().phase!=='field'||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||
     e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  const key=e.key.toLowerCase();
  if(held&&key==='escape'){e.preventDefault();swallow=true;end();notify('已取消移动');return}
  if(held&&key!=='r'){e.preventDefault();return}
  if((key==='tab'&&!e.shiftKey&&(e.target===document.body||!e.target.matches(':focus-visible')&&e.target.closest('main .layout')))||(key==='escape'&&document.body.classList.contains('packingMode'))){
   e.preventDefault();
   if(!e.repeat)commit('expandBag');
   return;
  }
  if(key!=='r')return;
  e.preventDefault();
  if(e.repeat)return;
  if(held){
   const reason=turnLimit(held.item);
   if(reason)return notify(reason);
   held.vertical=!held.vertical;
   [held.dx,held.dy]=[held.dy,held.dx];
   inspect(held.node,held.vertical);
   if(ghost)paint();
   else notify(held.item.name+' · '+footprint(held.item,held.vertical).join('×')+' · 拖到目标格放置');
   return;
  }
  const focused=nodeAt(document.activeElement);
  const item=itemAt(hovered)||itemAt(focused?.dataset.uid)||itemAt(last)||run().bag.at(-1);
  if(!item)return notify('悬停在长条物品上，按 R 旋转');
  commit('flip',item.uid);
 }
 document.addEventListener('keydown',onKey,true);
 document.addEventListener('pointerdown',()=>{swallow=false},true);
 main.addEventListener('pointerdown',start);
 document.addEventListener('pointermove',move);
 document.addEventListener('pointerup',release);
 document.addEventListener('pointercancel',e=>{if(e.pointerId===held?.pid)end()});
 // Touch starts with implicit capture on the child icon. Its loss is expected
 // when the whole row takes capture, and must not cancel the drag.
 main.addEventListener('lostpointercapture',e=>{
  if(e.pointerId===held?.pid&&e.target===held.node)end();
 });
 window.addEventListener('blur',end);
 main.addEventListener('focusin',e=>inspect(nodeAt(e.target)));
 main.addEventListener('pointerleave',()=>{if(!held)inspect(null)});
 main.addEventListener('dragstart',e=>e.preventDefault());
 document.addEventListener('click',e=>{
  if(swallow&&e.detail){e.stopImmediatePropagation();e.preventDefault();swallow=false;return}
  const node=nodeAt(e.target);
  if(!node||dialog.open||run().phase!=='field')return;
  const item=itemAt(node.dataset.uid);
  if(!item)return;
  if(e.ctrlKey||e.metaKey){
   e.stopImmediatePropagation();e.preventDefault();
   commit(run().field.includes(item)?'take':'back',item.uid);
  }else if(node.matches('article')&&!e.target.closest('button'))commit('inspect',item.uid);
 },true);
 main.addEventListener('contextmenu',e=>{
  const node=nodeAt(e.target);
  if(!node||dialog.open||run().phase!=='field')return;
  e.preventDefault();
  if(!ghost)commit(node.matches('article')?'inspect':'view',node.dataset.uid);
 });
 return {clear,reset,remember(id){last=id}};
}
