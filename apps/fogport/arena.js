import {pilot,rival,basic,bonus,victoryChance} from './rounds.js?v=12';
import {attributes} from './suit.js?v=12';
import {enemies,warning,reward,marked} from './combat.js?v=12';
import {art,sprite,medical,button} from './ui.js?v=12';
import {placeId} from './routes.js?v=12';

export function skillText(s){
 return `追加${s.power}% 攻击${s.ward?'，获 '+s.ward+' 护盾':''}${s.heal?'，回复 '+s.heal+' 生命':''}`;
}
const stats=[['攻击','atk'],['防御','def'],['速度','speed'],['暴击','crit'],['抗性','res']];
function card(unit,other,first){
 const {skill}=unit;
 return `<div class="unit">
  <div class="numbers">${stats.map(([label,id])=>`<span>${label}<b>${unit[id]}${['crit','res'].includes(id)?'%':''}</b></span>`).join('')}</div>
  <div class="trait"><strong>${skill.name} · ${skill.chance}%</strong><span>${skill.chance?skillText(skill):'已被干扰'}</span></div>
  <small>${first?'先手':'后手'} · 普攻 ${basic(unit,other)}${skill.chance?' · 追加 '+bonus(unit,other):''}</small>
 </div>`;
}
function meter(name,hp,max,side){
 return `<div class="meter side${side}"><div><b>${name}</b><span>${hp} / ${max}</span></div><div class="gauge"><i style="width:${100*hp/max}%"></i></div><em></em></div>`;
}
function odds(p){
 if(p>0&&p<.001)return '低于 0.1%';
 if(p>.999&&p<1-1e-12)return '高于 99.9%';
 return Number((p*100).toFixed(1))+'%';
}
export function arena(r){
 const a=pilot(r),b=rival(r),enemy=enemies[r.enemy],first=a.speed>=b.speed;
 const core=r.enemy==='core',thief=marked(r);
 const direct=victoryChance(r),critical=direct<.5;
 const hint=core?'本阶段胜率':'胜率';
 return `<div class="duel roundArena ${core?'core':''}" style="--zone:url('./zone${placeId(r)}.webp')">
  ${meter('拾荒者',r.hp,a.hp,0)}${meter(enemy.name,b.hp,b.hp,1)}
  <div class="hero">${art(12)}</div><div class="enemy">${core?sprite({defId:'core'}):art(enemy.sprite)}</div>
  <div class="beam"></div><div class="hitFx"></div><div class="floatHit"></div>
  <div class="roundNo">${first?'我方':'敌方'}先手</div>
 </div>
 <div class="matchup">${card(a,b,first)}${card(b,a,!first)}</div>
 <div class="battleInfo">
 <div class="intel"><span>${core&&r.boss===1?'第一阶段 · 无赏金':'赏金 +'+reward(r)}</span>${warning(r)}</div>
 ${thief?`<div class="marked">${sprite(thief)}回收目标 · ${thief.name}</div>`:''}
 ${r.effect?`<p class="result">${r.effect}</p>`:''}
 <div class="actions">${medical(r)}</div>
 <small>${critical?'直接交战风险高。':''}生命归零会失去本局收益。紧急撤离取消委托。${r.contract==='patrol'?'开盾会失去清剿奖励。':''}</small>
 </div>
 <div class="options">
 ${button('fight','自动交战 · '+hint+' '+odds(direct),critical?'danger':'primary')}
 ${button('shield',r.shield?'开盾 '+attributes(r).shield+' · '+hint+' '+odds(victoryChance(r,true)):'护盾已耗尽','green',!r.shield)}
 ${button('escape','紧急撤离'+(r.bag.length?' · 丢弃'+r.bag.at(-1).name:''))}
 </div>`;
}
const int=n=>Math.max(0,Number(n)||0);
function detail(e,units){
 return [e.proc?units[e.from].skill.name:'普攻',e.crit?'暴击':'',
  '普通伤害 '+int(e.physical),e.extra?'技能 +'+int(e.extra):'',
  e.block?'护盾抵消 '+int(e.block):'',e.ward?'护盾 +'+int(e.ward):'',
  e.heal?'回血 +'+int(e.heal):''].filter(Boolean).join(' · ');
}
export function reports(r){
 const logs=r.battles||[];
 if(!logs.length)return '<p>完成自动交战后，可在这里逐回合查看本局战报。</p>';
 return `<p class="explain">速度高者先手，同速我方先手。暴击只放大普通伤害，抗性只减免技能追加伤害。生命损失按实际扣血记录。</p>`+
 logs.slice().reverse().map((log,i)=>{
  const units=[pilot(r),rival(log)],name=enemies[log.enemy]?.name||'敌方';
  const rows=log.events.map(e=>`<div class="eventRow side${int(e.from)}">
   <b>R${int(e.round)}</b><div><strong>${e.from?name:'我方'}</strong>　${detail(e,units)}
   <small>我方生命 ${int(e.hp[0])}　敌方生命 ${int(e.hp[1])}</small></div>
   <strong>${e.loss?'−'+int(e.loss):'抵消'}</strong></div>`).join('');
  return `<details class="battleRecord" ${!i?'open':''}><summary>第 ${int(log.turn)} 站 · ${name}${log.boss?' 0'+int(log.boss):''}　${int(log.rounds)} 回合 · ${log.won?'胜利':'战败'}</summary>
   <p>生命 ${int(log.initial)} → ${int(log.hp)}　赏金 +${int(log.bounty)}${log.guard?'　已开盾':''}${log.jammed?'　已干扰':''}</p>${rows}</details>`;
 }).join('');
}

// The saved event list is authoritative. Playback only updates this dialog.
export function playRounds(dialog,r,record,speed,reduced,complete,beep){
 const scene=dialog.querySelector('.roundArena');
 const units=[pilot(r),rival(record)],names=['拾荒者',enemies[record.enemy].name];
 const info=dialog.querySelector('.battleInfo');
 const size=info.offsetHeight;
 info.outerHTML=`<div class="broadcast" aria-live="polite" style="min-height:${size}px"><b></b><span></span></div>`;
 const board=dialog.querySelector('.broadcast');
 const skip=dialog.querySelector('[data-do=skip]');
 const ms=820/speed;
 let timer,index=0,ended=false;
 function done(){
  if(ended)return;
  ended=true;
  clearTimeout(timer);
  complete();
 }
 skip.onclick=done;
 dialog.scrollTop=0;
 if(reduced){timer=setTimeout(done,40);return}
 scene.style.setProperty('--step',ms+'ms');
 function step(){
  if(!scene.isConnected||!dialog.open)return done();
  const e=record.events[index++];
  if(!e)return done();
  const final=index===record.events.length;
  const target=1-e.from;
  scene.className='duel roundArena'+(record.enemy==='core'?' core':'');
  void scene.offsetWidth;
  scene.classList.add('striking',e.from?'incoming':'outgoing');
  if(e.block)scene.classList.add('blocked');
  if(e.crit)scene.classList.add('critical');
  if(e.proc)scene.classList.add('powered');
  if(final)scene.classList.add(record.won?'won':'lost');
  scene.querySelector('.roundNo').textContent='回合 '+e.round;
  scene.querySelector('.floatHit').textContent=(e.crit?'暴击 ':'')+(e.loss?'−'+e.loss:'格挡');
  const action=e.proc?units[e.from].skill.name:'普通攻击';
  board.querySelector('b').textContent=names[e.from]+' · '+action+(e.crit?' · 暴击':'');
  board.querySelector('span').textContent=detail(e,units).split(' · ').slice(e.crit?2:1).join(' · ');
  dialog.querySelectorAll('.unit').forEach((el,i)=>el.classList.toggle('acting',i===e.from));
  if(index>1)beep(e.proc?620:e.from?120:280);
  timer=setTimeout(()=>{
   if(!scene.isConnected)return done();
   for(const side of [0,1]){
    const m=scene.querySelector('.side'+side);
    m.querySelector('span').textContent=e.hp[side]+' / '+units[side].hp;
    m.querySelector('i').style.width=(100*e.hp[side]/units[side].hp)+'%';
    m.querySelector('em').textContent=e.shields[side]?'护盾 '+e.shields[side]:'';
   }
   if(final)board.querySelector('span').textContent=r.report;
   timer=setTimeout(step,.62*ms+(final?500/speed:0));
  },.38*ms);
 }
 if(record.guard)scene.querySelector('.side0 em').textContent='护盾 '+attributes(r).shield;
 step();
}
