import {turnBased,simulate} from './rounds.js?v=13';
import {attributes} from './suit.js?v=13';
import {risk} from './routes.js?v=13';
import { mulberry32, effSize, RISK_TABLE } from './engine.js?v=13';
import { price } from './economy.js?v=13';

export const enemies={
  core:{name:'港口主机',sprite:11},
  scout:{name:'侦察机',sprite:8},
  heavy:{name:'重型守卫',sprite:9},
  salvager:{name:'回收机',sprite:10},
  legacy:{name:'巡逻机',sprite:8}
};

export const riskNext=risk;
export const reward=run=>run.enemy==='core'?(run.boss===1?0:750):run.turn*50+attributes(run).bonus+(run.enemy==='heavy'?150:0);

export function encounterType(run) {
  if (run.legacy) return 'legacy';
  if (run.seed===162 && run.turn===3) return 'scout';
  const roll=mulberry32(run.seed^Math.imul(31033,run.turn))();
  return ['scout','heavy','salvager'][Math.floor(roll*3)];
}

export function marked(run) {
  if (run.enemy!=='salvager'||run.jammed) return;
  return run.bag.reduce((lead,i)=>!lead||effSize(i)>effSize(lead)?i:lead,null);
}

export function warning(run) {
  if(turnBased(run)){
    if(run.jammed)return '干扰生效 · 敌方技能与特殊效果已禁用';
    if(run.enemy==='heavy')return '重型守卫 · 高防御，击败额外获得 150 赏金';
    if(run.enemy==='core')return run.boss===1?'第一阶段 · 击破后可整备补给再战':'第二阶段 · 击破后可拾取主机核心';
  }
  if(run.enemy==='core') return '第 '+run.boss+' / 2 阶段 · '+(run.boss===1?'下一击基础伤害 '+(45-run.level*5-attributes(run).extra):'击败后可拾取专属核心')+(run.jammed?' · 已干扰':' · 额外冲击 +10');
  if (run.jammed) return '已干扰 · 特殊效果失效';
  switch(run.enemy) {
    case 'scout': return run.turn<6?'侦察信号 · 交战后下一站遇敌率增加 15 个百分点':'已到终点 · 无后续警戒';
    case 'heavy': return '重压冲击 · 伤害 +20，赏金 +150';
    case 'salvager': {
      const item=marked(run);
      return item?'交战将失去 '+item.name+' · '+price(item,run.market)+' 金币':'背包为空 · 无目标';
    }
    default: return '巡逻单位';
  }
}
export function damage(run,shield) {
  if(turnBased(run))return run.hp-simulate(run,shield).hp;
  const extra=run.enemy==='core'&&!run.jammed?10:run.enemy==='heavy'&&!run.jammed?20:0;
  return Math.max(0,run.damage+extra-attributes(run).extra-(shield?attributes(run).shield:0));
}
export function canDisrupt(run) {
  if (run.phase!=='enemy'||run.jammed) return false;
  if (turnBased(run)) return true;
  if (run.enemy==='scout') return run.turn<6;
  return run.enemy==='core'||run.enemy==='heavy'||!!marked(run);
}
export function counter(item,run) {
  if (run.usedAt===run.turn) return '';
  if (item.defId==='jammer'&&canDisrupt(run)) return turnBased(run)?'封锁技能与特殊效果':'干扰特殊效果';
  if (item.defId==='capacitor'&&!run.shield&&!run.recharged) return '恢复护盾';
  return '';
}

export function consequences(run) {
  const item=marked(run);
  if (item) {
    run.bag.splice(run.bag.indexOf(item),1);
    run.stolen??=[];
    run.stolen.push(item.name);
  }
  if (!run.jammed && run.enemy==='scout' && run.turn<6) run.alert=0.15;
}
