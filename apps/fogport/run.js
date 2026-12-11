import { mulberry32, genCandidates, drawCardPair, narrowedRange, effSize,
  MAX_ACTIONS, CARD_AFTER_SEARCH, RISK_TABLE, appraisalFee, blindPrice } from './engine.js';

export const sites = ['雾港码头','集装箱堆场','旧海关','检修船坞','中转仓库','封锁区'];
export const slots = items => items.reduce((sum, item) => sum + effSize(item), 0);
export const value = items => items.reduce((sum, item) => sum + blindPrice(item), 0);
export const contracts = {
  supply: { name:'物资调度', goal:'第 3 站起带出 3 类物资', reward:300 },
  patrol: { name:'巡逻清剿', goal:'击败巡逻机并保留护盾撤离', reward:450 },
  deep: { name:'封锁区调查', goal:'抵达第 6 站并正常撤离', reward:650 }
};

export function progress(run, bag = run.bag) {
  const categories = new Set(bag.map(item => item.category)).size;
  switch (run.contract) {
    case 'supply':
      return {ready:run.turn >= 3 && categories >= 3, label:`${Math.min(3,categories)}/3 类 · ${run.turn >= 3?'站点达标':'第 3 站起'}`};
    case 'patrol':
      return {ready:run.bounty > 0 && run.shield, label:!run.shield?'护盾已消耗':run.bounty?'已击败':'保留护盾并击败巡逻机'};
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
  run.field = genCandidates(rng).map(item => ({...item, uid: crypto.randomUUID()}));
}

export function start(seed, version, level) {
  const run = {
    seed, version, level, calls: 0, turn: 0, hp: 100, shield: true, bag: [],
    phase: 'field', bounty: 0, sales: 0, fees: 0, sold: [], stored: [], blind: 0,
    contract:'supply', bonus:0
  };
  search(run);
  return run;
}

export function search(run) {
  if (run.phase !== 'field' || run.turn >= MAX_ACTIONS) return;
  const rng = stream(run);
  const roll = run.pending ?? rng();
  delete run.pending;
  const risk = RISK_TABLE[run.turn];
  run.turn++;
  loot(run, rng);
  if (run.turn === CARD_AFTER_SEARCH) run.choices = drawCardPair(rng);
  if (roll < risk) {
    run.phase = 'enemy';
    run.damage = 20 + run.turn * 10 - run.level * 5;
  }
}

export function tactic(run, item) {
  switch (run.card.id) {
    case 'compact': item.sizeDiscount = 1; break;
    case 'narrow': item.narrowed = narrowedRange(item); break;
    case 'reroll': loot(run, stream(run)); break;
    case 'insight': run.pending = stream(run)(); break;
  }
  delete run.card;
}

export function extract(run, emergency = false) {
  if (run.phase !== (emergency ? 'enemy' : 'field')) return;
  run.phase = 'market';
  run.outcome = emergency ? '紧急撤离' : run.turn === MAX_ACTIONS ? '完成探索' : '主动撤离';
  if (emergency) run.lost = run.bag.pop()?.name;
  // Evaluate once at extraction, before market actions remove items.
  if (!emergency && progress(run).ready) run.bonus = contracts[run.contract].reward;
  run.field = [];
}

export function fight(run, shield) {
  if (run.phase !== 'enemy' || (shield && !run.shield)) return;
  const loss = Math.max(0, run.damage - (shield ? 40 : 0));
  run.hp = Math.max(0, run.hp - loss);
  if (shield) run.shield = false;
  if (!run.hp) {
    run.outcome = '行动失败';
    run.lost = run.bag.map(item => item.name).join('、');
    run.bag = [];
    run.field = [];
    run.bounty = 0;
    run.phase = 'summary';
  } else {
    run.phase = 'field';
    run.bounty += run.turn * 50;
  }
}

export const net = run => run.bounty + (run.bonus ?? 0) + run.sales - run.fees;

export function trade(state, warehouse, action, item) {
  const run = state.run;
  const list = warehouse ? state.stock : run.bag;
  if (action === 'identify' && !item.known) {
    const fee = appraisalFee(item, item.version ?? run.version);
    item.known = true;
    if (warehouse) state.cash -= fee;
    else run.fees += fee;
    if (!state.collection.includes(item.defId)) state.collection.push(item.defId);
    return;
  }
  if (action === 'store' && !warehouse) {
    state.stock.unshift({...item, version: run.version});
    run.stored.push(item.name);
  } else if (action === 'sell') {
    const price = item.known ? item.trueValue : blindPrice(item);
    if (warehouse) state.cash += price;
    else {
      run.sales += price;
      run.sold.push({name:item.name, price});
      if (!item.known) run.blind++;
    }
  } else return;
  list.splice(list.indexOf(item), 1);
}

export function finish(state) {
  const run = state.run;
  if (run.recorded || run.bag.length) return;
  run.phase = 'summary';
  state.cash += net(run);
  run.recorded = true;
  const {seed, version, level, turn, outcome, blind, contract, bonus} = run;
  state.history.unshift({seed, version, level, turn, outcome, blind, contract, bonus, profit: net(run)});
  state.history.length = Math.min(10, state.history.length);
}
