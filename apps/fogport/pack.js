import {normalizeKit,attributes} from './suit.js?v=12';
import {discover} from './journal.js?v=12';
import {counter} from './combat.js?v=12';
import { newBook } from './economy.js?v=12';
import { effSize } from './engine.js?v=12';

export const columns = run => run.pack ? 4 : 3;
export const capacity = run => columns(run)*2 + (run.pack===2 ? 2 : 0);
export const consumable = item => item.supply || item.defId==='med-kit';
export const bandage = () => ({
  uid:crypto.randomUUID(), defId:'wrap', name:'绷带', category:'医疗', size:1,
  quality:'恢复生命', sizeDiscount:0, supply:true
});

export function cells(run, item, pos=item.pos, vertical=item.vertical) {
  const width=columns(run);
  const n=effSize(item);
  if (!Number.isInteger(pos) || pos<0 || pos>=capacity(run)) return [];
  if (pos>=2*width) return n===1 && consumable(item) ? [pos] : [];
  if(n===4)return pos<width-1?[pos,pos+1,pos+width,pos+width+1]:[];
  if (vertical ? Math.floor(pos/width)+n>2 : pos%width+n>width) return [];
  return Array.from({length:n},(_,i)=>pos+i*(vertical?width:1));
}

export function fits(run, item, pos, vertical) {
  const occupied = run.bag.filter(other=>other.uid!==item.uid).flatMap(other=>cells(run,other));
  const target = cells(run,item,pos,vertical);
  return target.length>0 && target.every(c=>!occupied.includes(c));
}

// Solve on copies. Spatial order never changes the pickup order used by emergency extraction.
export function arrange(run, bag=run.bag, preserve=false) {
  if (bag.reduce((n,item)=>n+effSize(item),0)>capacity(run)) return null;
  const result=structuredClone(bag);
  const order=result.toSorted((a,b)=>effSize(b)-effSize(a));
  const seen=new Set();
  function solve(index, mask) {
    if (index===order.length) return true;
    const key=index*1024+mask;
    if (seen.has(key)) return false;
    seen.add(key);
    const item=order[index];
    const fixed=(preserve || item.fixed) && Number.isInteger(item.pos);
    const options=Array.from({length:capacity(run)},(_,i)=>i);
    if (run.pack===2 && consumable(item) && effSize(item)===1) options.unshift(8,9);
    for (const p of fixed ? [item.pos] : options) {
      for (const vertical of fixed ? [!!item.vertical] : [false,true]) {
        const target=cells(run,item,p,vertical);
        if (!target.length) continue;
        const bits=target.reduce((sum,c)=>sum|(1<<c),0);
        if (bits&mask) continue;
        item.pos=p;
        item.vertical=vertical;
        if (solve(index+1,mask|bits)) return true;
      }
    }
    return false;
  }
  return solve(0,0) ? result : null;
}

export function insert(run,item) {
  const bag=[...run.bag,item];
  return arrange(run,bag,true) ?? arrange(run,bag);
}

export function healAmount(run,item) {
  if (run.usedAt===run.turn || !run.hp) return 0;
  const amount=item.defId==='wrap' ? (run.clinic===2?30:25) : item.defId==='med-kit'?50:0;
  return amount?Math.max(0,Math.min(attributes(run).max-run.hp,amount+attributes(run).heal)):0;
}

export function useSupply(run,item) {
  if (!run.bag.includes(item) || run.usedAt===run.turn) return;
  const gain=healAmount(run,item);
  const effect=counter(item,run);
  if (!gain && !effect) return;
  if (item.defId==='capacitor') {
    run.shield=true;
    run.recharged=true;
  }
  if(item.defId==='jammer') run.jammed=true;
  if(item.crafted||item.category==='自制') run.usedCraft=true;
  run.hp+=gain;
  run.bag.splice(run.bag.indexOf(item),1);
  run.usedAt=run.turn;
  run.effect=effect || '生命 +'+gain+' · '+item.name+'已使用';
}

export function migrate(state) {
  const r=state.run;
  if(![undefined,3,4,5,6,10,11,12].includes(state.schemaVersion) || !r ||
    !Number.isFinite(state.cash)||!['A','B'].includes(r.version)||
    !Number.isInteger(r.calls)||r.calls<0||r.calls>200 ||
    !['field','enemy','market','summary'].includes(r.phase)||
    !Number.isInteger(r.turn)||r.turn<1||r.turn>6||
    ![r.field,r.bag,r.sold,r.stored,state.stock,state.history,state.collection].every(Array.isArray)||
    (r.phase==='summary'&&!r.practice&&!state.history.length)) throw Error('存档不完整');
  if (!state.schemaVersion) {
    const run=state.run;
    run.legacy=true;
    run.id=crypto.randomUUID();
    run.bag=arrange(run);
    state.schemaVersion=3;
    state.revision=0;
    state.pack=0;
    state.stock.push(bandage(),bandage());
  }
  state.materials ??= {};
  state.wanted ??= [];
  // Honor the quoted damage if an older save was paused on the fight screen.
  if(state.schemaVersion<12 && r.phase==='enemy' && Number.isFinite(r.damage))r.classicHit=true;
  state.schemaVersion=12;
  normalizeKit(state);
  state.run.rulesVersion??=state.run.legacy?2:6;
  state.speed??=1;
  state.book ??= newBook(crypto.getRandomValues(new Uint32Array(1))[0]);
  state.run.market ??= {period:state.book.period, prices:state.book.prices};
  if(!Array.isArray(state.book.points)||!state.book.points.length||
     !Array.isArray(state.book.watch)||!Array.isArray(state.book.trades)||
     !state.book.prices||!state.run.market.prices) throw Error('行情数据不完整');
  const items=[...state.stock,...state.run.bag,...state.run.field];
  if (items.some(i=>!i.uid || !Number.isInteger(i.size)||i.size<1||i.size>4)||new Set(items.map(item=>item.uid)).size!==items.length || !arrange(state.run,state.run.bag,true)) {
    throw Error('存档中有重复物品或冲突位置');
  }
  discover(state);
  return state;
}
