import {expense} from './journal.js?v=12';
export const slots=['目镜','内衬','护腕'];
export const gear={
 mist:{slot:0,name:'雾行目镜',effect:'速度 +5 · 遇敌率 −3 个百分点',cost:850,icon:'gps'},
 bounty:{slot:0,name:'追踪镜片',effect:'攻击 +3 · 暴击 +10% · 普通赏金 +60',cost:1100,icon:'compass'},
 life:{slot:1,name:'保温内衬',effect:'生命 +15 · 抗性 +8% · 磁力回环',cost:0,icon:'roll'},
 medic:{slot:1,name:'急救内衬',effect:'道具治疗 +10 · 能量回流',cost:0,icon:'gauze'},
 barrier:{slot:2,name:'蓄能护腕',effect:'护盾 +12 · 抗性 +10%',cost:900,icon:'coil'},
 guard:{slot:2,name:'缓冲护腕',effect:'防御 +3',cost:1250,icon:'regulator'}
};
export function attributes(r){
 const [visor,liner,wrist]=r.kit||[];
 return {max:liner==='life'?115:100,heal:liner==='medic'?10:0,
  shield:wrist==='barrier'?52:40,extra:wrist==='guard'?3:0,
  evade:visor==='mist'?3:0,bonus:visor==='bounty'?60:0};
}
export const atDock=r=>!r.practice&&r.phase==='field'&&r.turn===1&&r.rulesVersion>=10;
export function normalizeKit(s){
 s.owned=Object.keys(gear).filter(id=>!gear[id].cost||s.owned?.includes(id));
 const clean=a=>slots.map((_,i)=>s.owned.includes(a?.[i])&&gear[a[i]].slot===i?a[i]:null);
 s.kit=clean(s.kit);
 s.run.kit=clean(s.run.kit);
}
export function equip(s,id){
 if(!Object.hasOwn(gear,id)||s.run.practice)return;
 const item=gear[id];
 if(!s.owned.includes(id)){
  if(s.cash<item.cost)return;
  s.cash-=item.cost;
  expense(s,item.cost);
  s.owned.push(id);
 }
 const off=s.kit[item.slot]===id;
 s.kit[item.slot]=off?null:id;
 if(atDock(s.run)) fit(s.run,s.kit);
 return item.name+(off?'已卸下':'已装备')+(atDock(s.run)?' · 立即生效':' · 下局生效');
}
export function fit(r,kit){
 const lost=attributes(r).max-r.hp;
 r.kit=[...(kit||[])];
 r.hp=Math.max(1,attributes(r).max-lost);
}
