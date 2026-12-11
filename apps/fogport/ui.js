import { ITEM_DEFS, RISK_TABLE, BAG_SLOTS, FEE_RATE, MAX_ACTIONS, fmt, shownRange, effSize, blindPrice } from './engine.js';
import { slots, sites, value, net, contracts, progress } from './run.js?v=2';

const paths = {
  radar:'M22 12a10 10 0 1 1-10-10m6 10a6 6 0 1 1-6-6m0 6L21 3M12 12h.01',
  box:'M3 8l9-5 9 5v10l-9 4-9-4zM3 8l9 5 9-5m-9 5v9M7.5 5.5l9 5',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  sound:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6m3-9q6 6 0 12',
  silent:'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  bag:'M5 21h14V10a7 7 0 0 0-14 0zm0-9h14M9 16h6M10 3V2h4v1M5 14H2v5h3m14 0h3v-5h-3',
  exit:'M12 4H4v16h8M10 12h12m-5-5 5 5-5 5',
  pin:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close:'M6 6l12 12m0-12L6 18', plus:'M5 12h14M12 5v14',
  heart:'M12 21 3 12C-2 4 8 0 12 6c4-6 14-2 9 6z',
  shield:'M12 2 3 6v6q0 5 9 10 9-5 9-10V6z',
  risk:'M12 3 2 21h20zM12 9v5m0 3h.01',
  card:'M3 5h18v14H3zM3 9h18M6 15h4',
  coin:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-6-3h-5v6h5'
};
export function icon(key) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
}
export const button = (action, label, cls='', disabled=false) =>
  `<button data-do="${action}" class="${cls}" ${disabled?'disabled':''}>${label}</button>`;

export function sprite(item) {
  const i = typeof item === 'number' ? item : ITEM_DEFS.findIndex(d => d.id === item.defId);
  return `<i class="sprite" aria-hidden="true" style="background-position:${i%4*100/3}% ${Math.floor(i/4)*100/3}%"></i>`;
}
export function header(state) {
  const sound = state.sound ? 'sound' : 'silent';
  return `<div class="wrap top">
    <strong>${sprite(15)}撤离估价所</strong>
    <nav>${button('field',icon('radar')+'行动','active')}
    ${button('stock',icon('box')+'仓库'+(state.stock.length?` · ${state.stock.length}`:''))}
    ${button('history',icon('history')+'记录')}</nav>
    <span class="cash" title="已入账资金">${icon('coin')} ${fmt(state.cash)}</span>
    <button data-do="sound" aria-label="${state.sound?'关闭':'开启'}音效">${icon(sound)}</button>
    <button data-do="help" aria-label="玩法帮助">${icon('help')}</button>
  </div>`;
}

const range = item => {
  const {low, high} = shownRange(item);
  return `${fmt(low)}–${fmt(high)}`;
};
const tone = item => {
  const index = ITEM_DEFS.findIndex(d => d.id === item.defId);
  return ['gray','mint','gold','gold','blue','mint','mint','blue','gold','blue','blue','mint','purple','gray'][index];
};
function candidate(item, free) {
  const size = effSize(item);
  return `<article class="${tone(item)}">
    <div class="picture"><span>${item.category}</span><small>${size} 格</small>${sprite(item)}</div>
    <div class="details"><h3>${item.name}</h3><small>${item.quality}</small>
    <b>${icon('coin')}${range(item)}</b>
    ${button('take:'+item.uid,size>free?'替换装入':icon('plus')+'装入背包','take')}</div></article>`;
}
function bag(run) {
  let cells = '';
  for (const item of run.bag) {
    for (let i=0; i<effSize(item); i++) {
      cells += `<button class="slot ${tone(item)}" data-do="view:${item.uid}" aria-label="查看${item.name}">
        ${i?'<span class="extra">占位</span>':sprite(item)}<small>${i+1}/${effSize(item)}</small></button>`;
    }
  }
  const count = slots(run.bag);
  for (let i=count;i<BAG_SLOTS;i++) cells += `<div class="slot empty">${icon('plus')}</div>`;
  return `<section class="pack"><h2>${icon('bag')}行动背包 <em>${count} / ${BAG_SLOTS} 格</em></h2>
    <div class="slots">${cells}</div>
    <div class="row"><small>${count?'点物品查看或丢弃':'背包为空'}</small><span>盲卖合计 <b>${icon('coin')}${fmt(value(run.bag))}</b></span></div></section>`;
}

function objective(run) {
  const contract = contracts[run.contract];
  if (!contract) return '';
  const {ready, label} = progress(run);
  const status = ready ? '已达标 · 正常撤离领取' : label;
  return button('contracts', `<span>${contract.name} <b>+${contract.reward}</b></span>
    <small>${status}</small><span class="edit">${run.turn===1?'更换':'详情'} ›</span>`,
    ready ? 'objective ready' : 'objective');
}

export function field(run) {
  const risk = RISK_TABLE[run.turn];
  const chance = run.pending == null ? Math.round(risk*100)+'%' : run.pending<risk?'必遇敌':'安全';
  const steps = sites.map((s,i)=>`<i title="${s}" class="${i<run.turn?'lit':''}"></i>`).join('');
  const free = BAG_SLOTS - slots(run.bag);
  const final = run.turn === MAX_ACTIONS;
  return `<div class="stage step${run.turn}">
    ${objective(run)}
    <div class="location"><span>${icon('pin')} 雾港区　/　0${run.turn}</span>
    <h1>${sites[run.turn-1]}</h1>
    <div class="hp">${icon('heart')}<div><i style="width:${run.hp}%"></i></div>${run.hp} / 100</div>
    <small>${icon('shield')} ${run.shield?'护盾可用':'护盾耗尽'} ${run.bounty?'　赏金 +'+run.bounty:''}</small></div>
    <div class="track">搜索进度 <strong>0${run.turn} / 0${MAX_ACTIONS}</strong><div>${steps}</div></div>
  </div>
  <div class="layout">
    <section class="loot"><h2>${icon('box')}现场物资 <em>${run.field.length} 件可拾取</em></h2>
    <div class="cards">${run.field.map(item=>candidate(item,free)).join('')}
    ${run.field.length?'':'<div class="cleared">物资已全部装入背包</div>'}</div></section>
    ${bag(run)}
  </div>
  <div class="controls">
    <div class="risk">${final?'已到达最后一站':`${icon('risk')} 下次遇敌率 <strong>${chance}</strong>`}
    <small>${final?'整理好背包后撤离结算':'继续搜索会放弃现场剩余物资'}</small></div>
    ${run.card?button('card',icon('card')+run.card.name,'tactic',final&&run.card.id==='insight'):''}
    ${button('leave',icon('exit')+'撤离结算','green')}
    ${final?'':button('next',icon('search')+'继续搜索','primary')}
  </div>`;
}

export function line(item, buttons='') {
  return `<div class="item">${sprite(item)}<div><strong>${item.name}</strong>
    <small>${effSize(item)} 格 · ${item.known?'已鉴定　'+fmt(item.trueValue):'估值 '+range(item)}</small></div>
    <div class="actions">${buttons}</div></div>`;
}

export function ledger(run) {
  const contract = contracts[run.contract];
  const status = run.bonus ? '达成' : run.outcome==='紧急撤离' ? '紧急撤离，委托取消' :
    run.hp ? '未达成' : '行动失败，委托取消';
  return `${contract?`<p>${contract.name} · ${status}　<b>+${run.bonus}</b></p>`:''}
    <div class="ledger"><span>卖出 <b>${fmt(run.sales)}</b></span><span>鉴定费 <b>−${fmt(run.fees)}</b></span>
    <span>赏金 <b>+${run.bounty}</b></span><span>净收益 <b>${fmt(net(run))}</b></span></div>`;
}
export const feeLabel = version => `${version} 档 · 鉴定费 ${FEE_RATE[version]*100}%`;
export function tradeLine(item, warehouse=false) {
  const prefix = warehouse?'stock-':'';
  const action = key => prefix+key+':'+item.uid;
  const price = item.known?item.trueValue:blindPrice(item);
  return line(item,`${item.known?'':button(action('identify'),'鉴定'+(warehouse?' '+FEE_RATE[item.version]*100+'%':''))}
    ${button(action('sell'),(item.known?'卖出 ':'盲卖 ')+fmt(price),'green')}
    ${warehouse?'':button(action('store'),'留仓')}`);
}
