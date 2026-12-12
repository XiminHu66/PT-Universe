// Run with Node 22+ from apps/fogport. No player data or browser storage is used.
import assert from 'node:assert/strict';
import { fresh, start, trial, search, extract, finish, trade, fight, progress } from './run.js';
import { arrange, cells, useSupply, bandage, migrate, insert, rotation, turnLimit, proposal, footprint, canReturn } from './pack.js';
import { breakdown, make } from './home.js';
import { newBook, closeBook, atPrice, sellStock, price } from './economy.js';
import { damage, marked } from './combat.js';

const stash = fresh();
const gear = [{...bandage(),pos:1,fixed:true},{...bandage(),pos:4,fixed:true}];
const device = stash.run.field[2];
const bag = arrange(stash.run,[...gear,device]);
assert(bag[2].vertical);
assert.equal(cells(stash.run,bag[2]).length,2);
assert(!arrange(stash.run,[...gear,{...device,size:3}]));
assert.deepEqual(cells({pack:2},device,8),[]);
assert.deepEqual(cells({pack:2},bandage(),8),[8]);
{
 const single={...bandage(),pos:0},scope={...device,pos:1,vertical:false,foundAt:1};
 const r={...stash.run,bag:[single,scope]};
 assert.deepEqual(footprint(scope),[2,1]);
 assert.deepEqual(rotation(r,scope),{pos:1,vertical:true});
 assert.deepEqual(rotation(r,{...scope,pos:4}),{pos:1,vertical:true});
 assert(turnLimit(single)&&turnLimit({...scope,size:4})&&turnLimit({...scope,size:3}));
 assert.equal(rotation(r,{...scope,fixed:true}),null);
 assert.equal(proposal(r,device,0,false),null);
 assert.equal(proposal(r,single,1,false),null);
 assert.equal(proposal(r,scope,0,true).swap,single);
 assert(canReturn(r,scope));
 assert(!canReturn({...r,turn:2},scope));
 single.fixed=true;
 assert.equal(proposal(r,scope,0,true),null);
 const blocked=[0,1,2].map(pos=>({...bandage(),pos}));
 assert.equal(rotation({...r,bag:blocked},{...scope,pos:3}),null);
 const packWith=(bag,vertical)=>insert({...r,bag},{...device,vertical}).at(-1);
 assert.equal(packWith([single],false).vertical,false);
 assert.equal(packWith([{...single,pos:3}],true).vertical,true);
 assert.equal(packWith(gear,false).vertical,true);
 assert.equal(scope.pos,1);
}
const clone=structuredClone(stash);
clone.stock.push(clone.stock[0]);
assert.throws(()=>migrate(clone));
console.log('G01–03 grid, pocket constraints and unique ownership OK');

const fabric={uid:'case',defId:'ration-case',locked:true};
stash.stock=[fabric];
stash.cash=20;
assert(!breakdown(stash,fabric));
fabric.locked=false;
assert(breakdown(stash,fabric));
assert(!breakdown(stash,fabric));
assert(make(stash,'wrap'));
assert(!make(stash,'wrap'));
assert.equal(stash.materials.cloth,3);
assert.equal(stash.cash,0);
assert(!breakdown(stash,stash.stock[0]));
console.log('H01 lock, recycle, craft and spend once OK');

const book=newBook(1);
const battery={defId:'power-cell',known:false,trueValue:400,estLow:265,estHigh:495};
assert.equal(atPrice(battery,100),247);
battery.known=true;
assert.equal(atPrice(battery,112)-32,416);
assert.equal(atPrice(battery,90)-32,328);
const s=fresh();
s.book.prices['power-cell']=112;
s.stock=[350,400,450].map(trueValue=>({...battery,trueValue}));
const part=s.stock.slice(1);
assert.equal(sellStock(s,part),952);
assert.equal(sellStock(s,part),undefined);
assert.equal(price(s.stock[0],s.book),392);
for(let i=0;i<10000;i++){
  const past=book.prices;
  closeBook(book);
  for(const [id,v] of Object.entries(book.prices)){
    assert(v>=60 && v<=180 && Math.abs(v-past[id])<=past[id]*.15+.005001);
  }
}
assert.equal(book.points.length,60);
extract(s.run);
finish(s);
finish(s);
assert.equal(s.book.period,1);
trial(s);
s.run.bag.push(s.run.field.pop());
extract(s.run);
trade(s,false,'store',s.run.bag[0]);
finish(s);
assert.equal(s.stock.length,1);
assert.equal(s.book.period,1);
assert.equal(s.cash,952);
console.log('M01–02 10000 periods, partial sale, duplicate settlement and practice OK');

function encounter(){
  // A v1.1 encounter which had already quoted fixed damage before the upgrade.
  const r=start(162,'A',0);
  search(r,r.turn===2?3:undefined);
  search(r,r.turn===2?3:undefined);
  assert.equal(r.enemy,'scout');
  r.classicHit=true;r.damage=50;
  return r;
}
for(const [heal,shield,hp] of [[false,false,0],[true,false,10],[false,true,25],[true,true,50]]){
  const r=encounter();
  r.hp=35;
  r.bag=[bandage(),bandage()];
  if(heal) {
    useSupply(r,r.bag[0]);
    useSupply(r,r.bag[0]);
    assert.equal(r.bag.length,1);
  }
  fight(r,shield);
  fight(r,shield);
  assert.equal(r.hp,hp);
  assert.equal(r.bounty,hp?150:0);
  if(hp)assert.equal(r.alert,.15);
}
const heavy=encounter();
heavy.enemy='heavy';
heavy.bag=[{...bandage(),defId:'jammer'}];
assert.equal(damage(heavy,false),70);
useSupply(heavy,heavy.bag[0]);
assert.equal(damage(heavy,false),50);
fight(heavy,true);
heavy.contract='patrol';
heavy.turn++;
heavy.bag=[{...bandage(),defId:'capacitor'}];
useSupply(heavy,heavy.bag[0]);
assert(heavy.shield && !progress(heavy).ready);
const recycler=encounter();
recycler.enemy='salvager';
recycler.bag=[bandage(),device,{...device,uid:'second'}];
assert.equal(marked(recycler),device);
fight(recycler,false);
assert.equal(recycler.bag.length,2);
assert.equal(recycler.bag[1].uid,'second');
console.log('C01 healing, shield, jammer, capacitor and theft OK');

import { challenge,ports,forks } from './routes.js';
import { ITEM_DEFS } from './engine.js';
import { scrapTable } from './journal.js';
import { deploy } from './run.js';
assert.equal(ITEM_DEFS.length,30);
assert.equal(new Set(ITEM_DEFS.map(i=>i.id)).size,30);
assert(ITEM_DEFS.slice(14).every(i=>scrapTable[i.id]));
const crate={...device,size:4};
assert.deepEqual(cells(stash.run,crate,0),[0,1,3,4]);
assert(!arrange(stash.run,[...gear,crate]));
for(const a of [2,3])for(const b of [5,6]){
 const state=fresh();
 const r=state.run=start(b-4,'A',0);
 for(const zone of [1,a,4,b,7]){
  if(forks(r).length){
   const calls=r.calls;
   search(r,7);
   assert.equal(r.calls,calls);
  }
  search(r,zone);
  assert.equal(r.phase,'field');
  assert(ports[zone][1].includes(r.field[0].category));
  assert(!r.field.some(i=>i.defId==='core'));
 }
 assert.deepEqual(r.route,[0,1,a,4,b,7]);
 for(const outcome of ['normal','escape','death','win']){
  const t=structuredClone(state),u=t.run;
  t.quest=3;
  if(outcome==='normal')extract(u);
  else{
   challenge(u);
   if(outcome==='escape')extract(u,true);
   if(outcome==='death'){u.hp=5;fight(u,false)}
   if(outcome==='win'){
    fight(u,true);
    assert.equal(u.boss,2);
    assert.equal(u.bounty,0);
    fight(u,false);
    challenge(u);
    assert.equal(u.phase,'field');
    assert.equal(u.field.filter(i=>i.defId==='core').length,1);
    u.bag=[u.field.shift()];
    extract(u);
    trade(t,false,'store',u.bag[0]);
   }
  }
  finish(t);finish(t);
  assert.equal(t.cash,outcome==='win'?1750:0);
  assert.equal(t.book.period,1);
  assert.equal(t.history.length,1);
 }
}
const old=fresh();
old.schemaVersion=6;
old.run.rulesVersion=6;
delete old.run.route;
migrate(old);
search(old.run);
search(old.run);
assert.equal(old.run.turn,3);
assert.equal(old.run.rulesVersion,6);
deploy(old,'A');
assert.equal(old.run.rulesVersion,10);
const reserved=fresh();
reserved.wanted=['cipher-module'];
reserved.run.bag=[reserved.run.field.splice(1,1)[0]];
extract(reserved.run);
trade(reserved,false,'store',reserved.run.bag[0]);
finish(reserved);
assert(reserved.stock[0].locked);
assert.equal(reserved.quest,1);
assert.equal(reserved.cash,180);
assert(!sellStock(reserved,[reserved.stock[0]]));
console.log('R01 E01 Q01 four routes, 16 endings, large goods, old rules, rewards and reserves OK');

import {equip,attributes} from './suit.js';
import {healAmount} from './pack.js';
import {riskNext,reward} from './combat.js';
const outfit=fresh();
delete outfit.owned;
delete outfit.kit;
delete outfit.run.kit;
outfit.schemaVersion=10;
migrate(outfit);
assert.equal(outfit.schemaVersion,12);
assert.deepEqual(outfit.run.kit,[null,null,null]);
assert(!equip(outfit,'barrier'));
assert(equip(outfit,'life'));
assert.equal(outfit.run.hp,115);
outfit.run.hp=95;
equip(outfit,'medic');
assert.equal(outfit.run.hp,80);
assert.equal(healAmount(outfit.run,bandage()),20);
outfit.run.hp=60;
assert.equal(healAmount(outfit.run,bandage()),35);
outfit.cash=3000;
const odds=riskNext(outfit.run);
equip(outfit,'mist');
assert(Math.abs(odds-riskNext(outfit.run)-.03)<1e-7);
equip(outfit,'barrier');
equip(outfit,'barrier');
equip(outfit,'barrier');
assert.equal(outfit.cash,1250);
const hit={...outfit.run,classicHit:true,enemy:'heavy',damage:50,phase:'enemy'};
assert.equal(damage(hit,true),18);
outfit.run.turn=2;
equip(outfit,'guard');
assert.equal(attributes(outfit.run).shield,52);
trial(outfit);
assert.equal(attributes(outfit.run).shield,52);
assert(!equip(outfit,'life'));
deploy(outfit,'B');
assert.equal(attributes(outfit.run).extra,3);
assert.equal(damage({...hit,kit:outfit.run.kit},false),67);
outfit.cash=1100;
equip(outfit,'bounty');
assert.equal(reward({...hit,kit:outfit.run.kit}),reward(hit)+60);
assert.equal(reward({...hit,enemy:'core',boss:2,kit:outfit.run.kit}),750);
console.log('P01 loadout migration, purchases, stat effects and replay snapshots OK');

import {pilot,rival,simulate,hit as resolveHit,turnBased} from './rounds.js';
const battleFixture={...start(162,'A',0),turn:3,phase:'enemy',enemy:'scout'};
const basePilot=pilot(battleFixture),scout=rival(battleFixture);
assert.equal(resolveHit(basePilot,scout,.15,.30).total,26);
const combo=resolveHit(basePilot,scout,.149,.299);
assert.deepEqual([combo.crit,combo.proc,combo.physical,combo.extra,combo.total],[true,true,39,18,57]);
assert.equal(resolveHit(basePilot,{...scout,res:100},0,0).total,39);
assert.equal(resolveHit(basePilot,{...scout,def:50},1,1).total,1);
assert.equal(simulate(battleFixture).events[0].from,1);
assert.equal(simulate({...battleFixture,kit:['mist']}).events[0].from,0);
assert.equal(pilot({...battleFixture,level:3,kit:['bounty','medic','guard']}).def,17);
assert.equal(simulate({...battleFixture,hp:1}).events.length,1);
assert.equal(simulate(battleFixture,true).hp,100);
const seeded=structuredClone(battleFixture),expected=simulate(seeded);
assert.equal(expected.hp,64);
assert.deepEqual(simulate({...seeded,version:'B',practice:true}),expected);
assert.deepEqual(fight(seeded,false),expected);
assert.equal(seeded.calls,battleFixture.calls);
assert.equal(seeded.battles.length,1);
assert.equal(seeded.hp,64);
assert.equal(seeded.bounty,150);
assert.equal(seeded.alert,.15);
assert.equal(fight(seeded,false),undefined);
assert.equal(seeded.battles.length,1);
const existing=fresh();
existing.run={...battleFixture,damage:50};
existing.schemaVersion=11;
migrate(existing);
assert(!turnBased(existing.run));
fight(existing.run,true);
assert.equal(existing.run.hp,90);
assert(turnBased(existing.run));
const trials=20000;
let active=0,critical=0,enemySkill=0,both=0,healing=0,ward=0;
for(let seed=0;seed<trials;seed++){
 const sample={...battleFixture,seed};
 const {events}=simulate(sample);
 const [foe,player]=events;
 active+=Number(player.proc); critical+=Number(player.crit);
 enemySkill+=Number(foe.proc);both+=Number(player.crit&&player.proc);
 assert(events.at(-1).hp.includes(0));
 assert(events.slice(0,-1).every(e=>e.hp.every(h=>h>0)));
 if(seed<1000){
  const jam=simulate({...sample,enemy:'heavy',jammed:true});
  assert(!jam.events.some(e=>e.from===1&&e.proc));
  const medic=simulate({...sample,kit:[null,'medic'],hp:80});
  const liner=simulate({...sample,kit:[null,'life'],hp:115});
  healing+=Number(medic.events.some(e=>e.heal===5));
  ward+=Number(liner.events.some(e=>e.ward===6));
  for(const run of [jam,medic,liner]){
   for(const e of run.events){
    assert(e.loss+e.block<=e.total);
    assert(e.shields.every(h=>h>=0));
    assert(e.hp[0]>=0&&e.hp[0]<=(run===liner?115:100));
   }
  }
 }
}
assert(healing&&ward);
for(const [count,rate] of [[active,.3],[critical,.15],[enemySkill,.25],[both,.045]])
 assert(Math.abs(count/trials-rate)<.012);
console.log('C02 combat, initiative, resistance, shield, gear and old saves OK. First attack samples:',{trials,active,critical,enemySkill,both});
import {victoryChance} from './rounds.js';
const lateGuard={...battleFixture,enemy:'heavy',turn:6};
const direct=victoryChance(lateGuard),guarded=victoryChance(lateGuard,true);
assert.equal(victoryChance({...battleFixture,hp:1}),0);
assert.equal(victoryChance({...lateGuard,seed:1}),direct);
assert(guarded>direct&&guarded<=1);
for(const shield of [false,true]){
 let wins=0;
 for(let seed=0;seed<10000;seed++)wins+=Number(simulate({...lateGuard,seed},shield).won);
 assert(Math.abs((shield?guarded:direct)-wins/10000)<.02);
 console.log('C02 heavy, shield',shield,'model',victoryChance(lateGuard,shield),'observed',wins/10000);
}
