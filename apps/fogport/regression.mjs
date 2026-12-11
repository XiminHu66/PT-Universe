// Run with Node 22+ from apps/fogport. No player data or browser storage is used.
import assert from 'node:assert/strict';
import { fresh, start, trial, search, extract, finish, trade, fight, progress } from './run.js';
import { arrange, cells, useSupply, bandage, migrate } from './pack.js';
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
  const r=start(162,'A',0);
  search(r);
  search(r);
  assert.equal(r.enemy,'scout');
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
