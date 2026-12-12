import {turnBased,simulate} from './rounds.js?v=13';
import {fit} from './suit.js?v=13';
import {scrapTable,stamp,advance,expense} from './journal.js?v=13';
import {forks,draw,bossStep} from './routes.js?v=13';
import { damage, reward, consequences, encounterType, riskNext } from './combat.js?v=13';
import { price, indexOf, closeBook, sellStock } from './economy.js?v=13';
import { bandage, migrate } from './pack.js?v=13';
import { mulberry32, genCandidates, drawCardPair, narrowedRange, effSize,
  MAX_ACTIONS, CARD_AFTER_SEARCH, appraisalFee } from './engine.js?v=13';

export const sites = ['雾港码头','集装箱堆场','旧海关','检修船坞','中转仓库','封锁区'];
export const slots = items => items.reduce((sum, item) => sum + effSize(item), 0);
export const value = (items,book) => items.reduce((sum, item) => sum + price(item,book), 0);
export const contracts = {
  supply: { name:'物资调度', goal:'第 3 站起带出 3 类物资', reward:300 },
  patrol: { name:'巡逻清剿', goal:'击败敌人且全程不开盾撤离', reward:450 },
  deep: { name:'封锁区调查', goal:'抵达第 6 站并正常撤离', reward:650 }
};

export function progress(run, bag = run.bag) {
  const categories = new Set(bag.filter(i=>!i.brought && !i.supply).map(item => item.category)).size;
  switch (run.contract) {
    case 'supply':
      return {ready:run.turn >= 3 && categories >= 3, label:`${Math.min(3,categories)}/3 类 · ${run.turn >= 3?'站点达标':'第 3 站起'}`};
    case 'patrol':
      return {ready:run.bounty > 0 && run.shield && !run.spentShield, label:run.spentShield||!run.shield?'已开盾':run.bounty?'已击败':'保留护盾并击败巡逻机'};
    case 'deep':
      return {ready:run.turn === MAX_ACTIONS, label:`已探索 ${run.turn}/${MAX_ACTIONS} 站`};
    default: return {ready:false, label:''};
  }
}

// Only the original loot, card and encounter operations advance the seeded stream.
function stream(run) {
  const next = mulberry32(run.seed);
  for (let i = 0; i < run.calls; i++) next();
  return () => {
    run.calls++;
    return next();
  };
}

function loot(run, rng) {
  run.field = run.rulesVersion>=10&&!(run.seed===162&&run.turn===1)?draw(run,rng):genCandidates(rng).map(item => ({...item, uid: crypto.randomUUID()}));
}

export function start(seed, version, level) {
  const run = {
    rulesVersion:10, route:[], id:crypto.randomUUID(), seed, version, level, calls: 0, turn: 0, hp: 100, shield: true, bag: [],
    phase: 'field', bounty: 0, sales: 0, fees: 0, sold: [], stored: [], blind: 0,
    contract:'supply', bonus:0
  };
  search(run);
  return run;
}

export function search(run,zone) {
  if (run.phase !== 'field' || run.turn >= MAX_ACTIONS) return;
  const choices=forks(run);
  if(choices.length && !choices.includes(zone))return;
  zone=choices.length?zone:[0,1,2,4,5,7][run.turn];
  if(run.route)run.route.push(zone);
  if(run.turn===1) rememberGear(run);
  const rng = stream(run);
  const roll = run.pending ?? rng();
  delete run.pending;
  const risk=riskNext(run,run.rulesVersion>=10?zone:undefined);
  delete run.alert;
  delete run.jammed;
  delete run.enemy;
  delete run.classicHit;
  delete run.undo;
  delete run.effect;
  run.turn++;
  loot(run, rng);
  if (run.turn === CARD_AFTER_SEARCH) run.choices = drawCardPair(rng);
  if (roll < risk) {
    run.phase = 'enemy';
    run.enemy=encounterType(run);
    if(!turnBased(run))run.damage = 20 + run.turn * 10 - run.level * 5;
  }
}

export function tactic(run, item) {
  switch (run.card.id) {
    case 'compact': item.sizeDiscount = 1; break;
    case 'narrow': item.narrowed = narrowedRange(item); break;
    case 'reroll': for(const i of run.bag)delete i.foundAt;loot(run, stream(run)); break;
    case 'insight': run.pending = stream(run)(); break;
  }
  delete run.card;
}

export function extract(run, emergency = false) {
  if (run.phase !== (emergency ? 'enemy' : 'field')) return;
  if (run.turn===1) rememberGear(run);
  run.phase = 'market';
  run.outcome = emergency ? '紧急撤离' : run.turn === MAX_ACTIONS ? '完成探索' : '主动撤离';
  if (emergency) run.lost = run.bag.pop()?.name;
  // Evaluate once at extraction, before market actions remove items.
  if (!emergency && progress(run).ready) run.bonus = contracts[run.contract].reward;
  run.field = [];
}

export function fight(run, shield) {
  if (run.phase !== 'enemy' || (shield && !run.shield)) return;
  const battle=turnBased(run)?simulate(run,shield):null;
  if(battle){
    const record={...battle,enemy:run.enemy,turn:run.turn,boss:run.boss||0,guard:!!shield,
      initial:run.hp,jammed:!!run.jammed,bounty:battle.won?reward(run):0};
    (run.battles??=[]).push(record);
    run.hp=battle.hp;
  }else run.hp=Math.max(0, run.hp-damage(run,shield));
  if (shield) { run.shield=false; run.spentShield=true; }
  if (!run.hp) {
    run.outcome = '行动失败';
    run.lost = run.bag.map(item => item.name).join('、');
    run.bag = [];
    run.field = [];
    run.bounty = 0;
    run.phase = 'summary';
  } else {
    run.phase = 'field';
    run.bounty += reward(run);
    consequences(run);
    if(run.enemy==='core') bossStep(run);
  }
  if(run.phase!=='enemy')delete run.classicHit;
  return battle;
}

export const net = run => run.bounty + (run.bonus ?? 0) + run.sales - run.fees + (run.grant||0);

export function trade(state, warehouse, action, item) {
  const run = state.run;
  const list = warehouse ? state.stock : run.bag;
  if (!item || !list.includes(item)||warehouse&&(item.locked||run.practice)) return;
  if (item.supply && action!=='store') return;
  if (action === 'identify' && !item.known) {
    const fee = appraisalFee(item, item.version ?? run.version);
    item.known = true;
    stamp(state,item,'known');
    if (warehouse) {state.cash -= fee;expense(state,fee);}
    else run.fees += fee;
    if (!run.practice && !state.collection.includes(item.defId)) state.collection.push(item.defId);
    return;
  }
  if (action === 'store' && !warehouse) {
    if(!item.supply&&!item.brought&&scrapTable[item.defId])run.savedScrap=true;
    if(item.defId==='core')run.gotCore=true;
    stamp(state,item,'home');
    const saved={...item, version:item.version ?? run.version};
    for (const k of ['fixed','pos','vertical','brought','foundAt','narrowed']) delete saved[k];
    if (!run.legacy) saved.sizeDiscount=0;
    if (!saved.supply&&state.wanted.includes(saved.defId))saved.locked=true;
    saved.entry ??= run.market?.period??0;
    saved.entryIndex ??= indexOf(run.market,item.defId);
    if (!run.practice) state.stock.unshift(saved);
    run.stored.push(item.name);
  } else if (action === 'sell') {
    const payout=price(item,run.market);
    if (warehouse) return sellStock(state,[item]);
    else {
      if(item.defId==='core')run.gotCore=true;
      stamp(state,item,'home',payout);
      run.sales += payout;
      run.sold.push({name:item.name, price:payout});
      if (!item.known) run.blind++;
    }
  } else return;
  list.splice(list.indexOf(item), 1);
}

export function finish(state) {
  const run = state.run;
  if (run.recorded || run.bag.length || !run.outcome) return;
  run.phase = 'summary';
  run.recorded=true;
  if (run.practice) return;
  advance(state);
  state.cash+=net(run);
  if (state.book && !run.legacy) closeBook(state.book);
  const {seed, version, level, turn, outcome, blind, contract, bonus} = run;
  state.history.unshift({id:run.id,period:run.market?.period, seed, version, level, turn, outcome, blind, contract, bonus, kit:run.kit,route:run.route,boss:run.boss,grant:run.grant,profit: net(run)});
  state.history.length = Math.min(10, state.history.length);
}


export function fresh() {
  const state=migrate({cash:0, stock:[], history:[], collection:[], level:0, sound:true, run:start(162,'A',0)});
  delete state.run.legacy;
  return state;
}

export function deploy(state,version) {
  const run=start(crypto.getRandomValues(new Uint32Array(1))[0],version,state.level);
  run.market={period:state.book.period,prices:state.book.prices,previous:state.book.points.at(-2)?.prices};
  fit(run,state.kit);
  run.pack=state.pack;
  run.clinic=state.clinic;
  state.run=run;
}

export function buyWrap(state) {
  if (state.cash<120) return;
  state.stock.push(bandage());
  state.cash-=120;
  expense(state,120);
}


function rememberGear(run) {
  run.loadout=structuredClone(run.bag.filter(i=>i.brought));
}

export function trial(state) {
  const original=state.run;
  const run=start(original.seed,original.version==='A'?'B':'A',original.level);
  run.practice=true;
  run.rulesVersion=original.rulesVersion;
  run.legacy=original.legacy;
  if(run.rulesVersion<10){
    delete run.route;
    run.calls=0;run.turn=0;search(run);
  }
  run.market=original.market;
  fit(run,original.kit);
  run.pack=original.pack;
  run.clinic=original.clinic;
  run.contract=original.contract??'supply';
  run.bag=(original.loadout||[]).map(i=>({...i,uid:crypto.randomUUID()}));
  state.run=run;
}
