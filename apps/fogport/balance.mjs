// Five deterministic reference policies. Blind sales only, no upgrades, no task grants.
import { start,search,fight,progress,slots } from './run.js';
import { price,newBook,closeBook } from './economy.js';
import { effSize } from './engine.js';
import { damage } from './combat.js';
import { cells } from './pack.js';
import { scrapTable } from './journal.js';
import assert from 'node:assert/strict';
const book=newBook(42),policies=['safe','deep','contract','parts','market'];
const stats=policies.map(()=>({survived:0,success:0,coins:[],area:0,sales:0}));
for(let seed=0;seed<10000;seed++){
 for(const [i,mode] of policies.entries()){
  const out=stats[i],r=start(seed,'A',0);
  const score=item=>{
   const v=price(item,mode==='market'?book:null)/effSize(item);
   if(mode==='parts'&&scrapTable[item.defId])return v+300;
   return v;
  };
  for(;;){
   if(r.phase==='enemy')fight(r,r.shield&&damage(r,false)>=r.hp);
   if(!r.hp){out.coins.push(0);break}
   const sorted=[...r.bag,...r.field].sort((a,b)=>score(b)-score(a));
   r.bag=[];
   let mask=0;
   for(const item of sorted){
    for(let p=0;p<6;p++){
     const c=cells(r,item,p,false);
     if(!c.length||c.some(x=>mask&(1<<x)))continue;
     for(const x of c)mask|=1<<x;
     r.bag.push(item);break;
    }
   }
   assert(slots(r.bag)<=6);
   const ready=progress(r).ready;
   if(r.turn===6||mode==='safe'&&r.turn===3||mode==='contract'&&ready||mode==='parts'&&r.turn===4||mode==='market'&&r.turn===5){
    const sales=r.bag.reduce((n,item)=>n+price(item,book),0);
    out.area+=slots(r.bag);out.sales+=sales;
    out.survived++;out.success+=Number(ready);out.coins.push(sales+r.bounty+(ready?300:0));break;
   }
   search(r,r.turn===2?(mode==='parts'?3:2):mode==='market'?6:5);
  }
 }
 closeBook(book);
}
for(const [i,o] of stats.entries()){
 o.coins.sort((a,b)=>a-b);
 console.log(policies[i],{alive:o.survived/100,median:o.coins[5000],p10:o.coins[1000],goal:o.success/100,perCell:Math.round(o.sales/o.area)});
}
