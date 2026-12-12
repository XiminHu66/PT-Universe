import {pilot} from './rounds.js?v=13';
import {skillText} from './arena.js?v=13';
import {attributes,slots,gear,atDock} from './suit.js?v=13';
import {button,sprite,icon} from './ui.js?v=13';
import {capacity} from './pack.js?v=13';
import {fmt} from './engine.js?v=13';

export function profile(s,report=''){
 const r=s.run,live=['field','enemy'].includes(r.phase);
 const active=atDock(r);
 const now=attributes(r);
 const planned=active||r.practice?r:{kit:s.kit,pack:s.pack,level:s.level,clinic:s.clinic};
 const a=attributes(planned);
 const compare=(n,m,suffix='')=>m!==n&&live?`${n} → <b>${m}${suffix}</b>`:m+suffix;
 const current=pilot(r),next=pilot(planned),skill=next.skill;
 const stats=[
  ['攻击',current.atk,next.atk],['防御',current.def,next.def],['速度',current.speed,next.speed],
  ['暴击',current.crit,next.crit,'%'],['技能抗性',current.res,next.res,'%'],['技能概率',current.skill.chance,skill.chance,'%'],
  ['生命上限',now.max,a.max],
  ['护盾吸收',now.shield,a.shield],['绷带治疗',(r.clinic===2?30:25)+now.heal,(planned.clinic===2?30:25)+a.heal],
  ['遇敌率修正',-now.evade,-a.evade,'%'],['额外赏金',now.bonus,a.bonus]
 ];
 const kit=r.practice?r.kit:s.kit;
 const cards=slots.map((slot,i)=>{
  const worn=gear[kit[i]];
  return `<section class="socket"><h3>${slot}<em>${worn?.name||'未装备'}</em></h3>
    ${Object.entries(gear).filter(([,g])=>g.slot===i).map(([id,g])=>{
     const on=id===kit[i],paid=s.owned.includes(id);
     const caption=on?'卸下':paid?'装备':'购入并装备 · '+fmt(g.cost);
     return `<div class="module ${on?'worn':''}">${sprite({defId:g.icon})}<div><strong>${g.name}</strong><small>${g.effect}</small></div>
       ${button('equip:'+id,caption,on?'green':'',r.practice||(!paid&&s.cash<g.cost))}</div>`;
    }).join('')}</section>`;
 }).join('');
 const state=r.practice?'试算期间仅可查看':active?'首站换装立即生效':'换装下局生效';
 return `<div class="profile">
  <div class="operator">
   <div class="portrait"><div class="identity"><small>FOGPORT　/　01</small><strong>雾港拾荒者</strong></div>
    <img src="./scavenger.webp" alt="身穿橙色防护服的拾荒者">
    <div class="baseKit">${icon('shield')} 护甲 Lv.${planned.level}　${icon('bag')} 背包 ${capacity(planned)} 格</div></div>
   <div class="metrics">${stats.map(([key,v,w,suffix])=>`<div>${key}<strong>${compare(v,w,suffix)}</strong></div>`).join('')}</div>
   <div class="talent"><b>${live&&current.skill.name!==skill.name?current.skill.name+' → ':''}${skill.name}</b>　每次攻击 ${skill.chance}% 概率${skillText(skill)}</div>
  </div>
  <div class="locker"><div class="balance"><strong>${state}</strong><b>${icon('coin')} ${fmt(s.cash)}</b></div>
    <p>装备永久保留，每个部位二选一。${active?'两件内衬免费，点击装备即可试用。':live?'属性变化按本局 → 下局显示。':''}</p>
    ${live&&!active?`<small>本局 · ${r.kit.map((id,i)=>gear[id]?.name||slots[i]+'空置').join(' / ')}</small>`:''}
    <div role="status" class="equipStatus">${report}</div>
    ${cards}
    <small>速度决定先手，暴击造成 1.5 倍普通伤害。抗性减免技能伤害。</small>
  </div></div>`;
}
