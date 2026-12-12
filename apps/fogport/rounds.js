import {mulberry32} from './engine.js?v=13';
import {attributes} from './suit.js?v=13';

// Core systems only. Combat never consumes the route, market, or loot stream.
export const turnBased=r=>r.rulesVersion>=10 && !r.legacy && !r.classicHit;
export function pilot(r){
 const [visor,liner,wrist]=r.kit||[];
 const a=attributes(r);
 return {hp:a.max,atk:30+(visor==='bounty'?3:0),def:8+(r.level||0)*2+a.extra,
  speed:16+(visor==='mist'?5:0),crit:15+(visor==='bounty'?10:0),
  res:12+(liner==='life'?8:0)+(wrist==='barrier'?10:0),
  skill:liner==='life'?{name:'磁力回环',chance:30,power:35,ward:6}:
    liner==='medic'?{name:'能量回流',chance:35,power:40,heal:5}:
    {name:'脉冲过载',chance:30,power:65}};
}
export function rival(r){
 const d=Math.max(0,r.turn-2);
 const unit=(hp,atk,def,speed,crit,res,name,chance,power,extras={})=>({
  hp,atk,def,speed,crit,res,skill:{name,chance:r.jammed?0:chance,power,...extras}
 });
 switch(r.enemy){
  case 'heavy':return unit(64+4*d,26+3*d,10,10,10,22,'重压冲击',30,75);
  case 'salvager':return unit(54+4*d,25+3*d,6,15,12,14,'能量虹吸',30,35,{heal:6});
  case 'core':return r.boss===1?
    unit(62,24,9,13,10,20,'磁场再生',30,40,{ward:5}):
    unit(63,25,8,18,15,25,'极限过载',35,55);
  default:return unit(48+4*d,23+3*d,4,19,12,6,'电弧突袭',25,50);
 }
}
export const basic=(a,b)=>Math.max(1,a.atk-b.def);
export const bonus=(a,b)=>Math.round(a.atk*a.skill.power*(100-b.res)/10000);
export function hit(a,b,rollCrit,rollSkill){
 const crit=rollCrit*100<a.crit,proc=rollSkill*100<a.skill.chance;
 const physical=Math.round(basic(a,b)*(crit?1.5:1));
 const extra=proc?bonus(a,b):0;
 return {crit,proc,physical,extra,total:physical+extra};
}
function opening(r,guard){
 const units=[pilot(r),rival(r)];
 const hp=[r.hp,units[1].hp],shields=[guard&&r.shield?attributes(r).shield:0,0];
 const order=units[0].speed>=units[1].speed?[0,1]:[1,0];
 return {units,hp,shields,order};
}
function applyHit(hp,shields,from,a,attack){
 const to=1-from;
 const block=Math.min(shields[to],attack.total);
 const loss=Math.min(hp[to],attack.total-block);
 shields[to]-=block;
 hp[to]-=loss;
 const heal=attack.proc?Math.min(a.hp-hp[from],a.skill.heal||0):0;
 const ward=attack.proc?a.skill.ward||0:0;
 hp[from]+=heal;
 shields[from]+=ward;
 return {block,loss,heal,ward};
}

// Sum the independent crit/skill branches without looking at the run's seed.
// Identical HP, shield and initiative states share their remaining probability.
export function victoryChance(r,guard=false){
 const {units,hp,shields,order}=opening(r,guard);
 const memo=new Map();
 const outcomes=units.map((a,i)=>{
  const c=a.crit/100,p=a.skill.chance/100;
  const moves=[];
  for(const crit of [false,true])for(const skill of [false,true]){
   const weight=(crit?c:1-c)*(skill?p:1-p);
   if(weight)moves.push({weight,attack:hit(a,units[1-i],crit?0:1,skill?0:1)});
  }
  return moves;
 });
 function visit(h,s,from){
  if(h[0]<=0)return 0;
  if(h[1]<=0)return 1;
  const id=[from,...h,...s].join('/');
  if(memo.has(id))return memo.get(id);
  let chance=0;
  for(const {attack,weight} of outcomes[from]){
   const nextH=[...h],nextS=[...s];
   applyHit(nextH,nextS,from,units[from],attack);
   chance+=weight*visit(nextH,nextS,1-from);
  }
  memo.set(id,chance);
  return chance;
 }
 return Math.min(1,visit(hp,shields,order[0]));
}
export function simulate(r,guard=false){
 const {units,hp,shields,order}=opening(r,guard);
 const key=(r.seed ^ Math.imul(0x9e3779b9,r.turn) ^ Math.imul(0x85ebca6b,r.enemy==='core'?3+r.boss:['scout','heavy','salvager'].indexOf(r.enemy)))>>>0;
 // Per-side streams keep rolls stable even when equipment swaps initiative.
 const rng=[mulberry32(key),mulberry32(key^0xc2b2ae35)];
 const events=[];
 for(let round=1;round<=40;round++){
  for(const from of order){
   const to=1-from,a=units[from],b=units[to];
   const attack=hit(a,b,rng[from](),rng[from]());
   const {block,loss,heal,ward}=applyHit(hp,shields,from,a,attack);
   events.push({round,from,...attack,block,loss,heal,ward,hp:[...hp],shields:[...shields]});
   if(hp[to]===0)return {events,rounds:round,hp:hp[0],won:from===0};
  }
 }
 throw Error('回合数异常');
}
