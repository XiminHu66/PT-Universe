import {attributes} from './suit.js?v=12';
import {ITEM_DEFS,genItem,mulberry32,RISK_TABLE} from './engine.js?v=12';
export const ports=[
 ['雾港码头','补给 零件',0],['集装箱堆场','零件 补给 载具',0],
 ['旧海关','情报 收藏',-0.03],['检修船坞','仪器 零件 载具',0.06],
 ['中转仓库','样本 医疗 补给',0],['冷藏仓','医疗 补给 样本',-0.08],
 ['能源设施','能源 电子',0.09],['封锁区','收藏 情报 样本 电子',0]
];
export const forks=r=>r.rulesVersion>=10?(r.turn===2?[2,3]:r.turn===4?[5,6]:[]):[];
export const placeId=r=>r.route?.at(-1)??[0,1,2,3,4,7][r.turn-1];
export const risk=(r,zone)=>Math.min(1,Math.max(0,(RISK_TABLE[r.turn]||0)+(r.alert||0)+(ports[zone]?.[2]||0)-attributes(r).evade/100));
export const tier=d=>d.id==='core'?4:d.anchor>=800?3:d.anchor>=450?2:d.anchor>=250?1:0;
export const ranks=['普通','优良','稀有','史诗','传说'];
export function draw(r,rng){
 const bias=ports[placeId(r)][1];
 const pool=ITEM_DEFS.slice(0,-1).filter(d=>bias.includes(d.category));
 const items=[];
 for(let n=0;n<3;n++){
   const roll=rng();
   const options=n===0?pool:ITEM_DEFS.slice(0,-1);
   const def=options[Math.floor(roll*options.length)];
   const item=genItem(rng,def);
   const trust=mulberry32(r.seed^Math.imul(31271,r.calls))()<.76;
   const positive=(item.trueValue>=def.anchor)===trust;
   const index=ITEM_DEFS.indexOf(def);
   if(index===0)item.quality=positive?'规格统一':'螺纹磨损';
   else if(index===2)item.quality=positive?'校准有效':'镜头有霉斑';
   else item.quality=def.qualities[Number(index<14?!positive:positive)];
   item.uid=crypto.randomUUID();
   items.push(item);
 }
 return items;
}
export const bossHit=(r,n)=>Math.max(0,(n===1?30:45)-5*r.level);
export function challenge(r){
 if(r.phase!=='field'||r.turn!==6||r.rulesVersion<10||r.boss)return;
 r.boss=1;r.enemy='core';r.phase='enemy';delete r.damage;
 delete r.jammed;delete r.effect;delete r.undo;
}
export function bossStep(r){
 if(r.boss===1){
  r.boss=2;r.phase='enemy';if(r.classicHit)r.damage=bossHit(r,2);
  delete r.effect;
 }else{
  r.boss=3;
  const loot=genItem(mulberry32(r.seed^30191),ITEM_DEFS.at(-1));
  r.field.unshift({...loot,uid:crypto.randomUUID(),quality:'核心在线'});
 }
}
