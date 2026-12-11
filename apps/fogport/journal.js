import {ITEM_DEFS} from './engine.js?v=10';
export const scrapTable={
 'ration-case':['cloth',4],'stable-part':['metal',1],'drone-frame':['metal',4],
 'circuit-board':['chip',2],'cipher-module':['chip',3],'med-kit':['drug',2],
 roll:['cloth',3],gauze:['cloth',2],vials:['drug',3],medal:['metal',2],
 gps:['chip',2],regulator:['chip',2],specimen:['drug',5],pump:['metal',6],
 coil:['chip',1],ups:['chip',3],tin:['metal',1],lens:['chip',4],
 compass:['metal',2],logbook:['cloth',2],tube:['drug',2],core:['chip',8]
};
export const tasks=[
 ['回收第一批原料','将可拆解战利品留仓一次。到藏身处的工作台拆解。',180],
 ['港口工匠','使用自制补给并生还。可把布卷拆成织物，在医务角制作绷带。',350],
 ['穿越封锁','到达第六站并正常撤离。',650],
 ['关停主机','击败港口主机并带回核心，解锁金色港徽。',1000]
];
export function stamp(s,item,key='seen',sale=0){
 if(item.supply||s.run.practice||!ITEM_DEFS.some(d=>d.id===item.defId))return;
 s.journal??={};
 const entry=s.journal[item.defId]??={};
 entry.seen??=s.book.period;
 entry[key]??=s.book.period;
 if(sale)entry.high=Math.max(sale,entry.high||0);
}
export function discover(s){
 s.quest??=0;
 if(!s.journal){
  s.journal={};
  for(const id of s.collection)stamp(s,{defId:id},'known');
  for(const i of s.stock) stamp(s,i,'home');
  for(const t of s.book.trades)stamp(s,{defId:t.id},'home',t.amount);
 }
 if(s.run.phase==='field')for(const i of s.run.field) stamp(s,i);
}
export function advance(s){
 const r=s.run;
 if(!r.hp||r.practice||r.legacy||!r.route||!tasks[s.quest])return;
 if(![r.savedScrap,r.usedCraft,r.turn===6&&r.outcome==='完成探索',r.boss===3&&r.gotCore][s.quest])return;
 const [name,,amount]=tasks[s.quest++];
 r.milestone=name;r.grant=amount;
}
export function expense(s,n){
 s.spending=(s.spending||0)+n;
}
