import {ports,placeId,forks,tier,ranks} from './routes.js?v=12';
import {attributes} from './suit.js?v=12';
import {pilot} from './rounds.js?v=12';
import { riskNext, counter, enemies } from './combat.js?v=12';
import { price,indexOf } from './economy.js?v=12';
import { capacity, columns, cells, healAmount, consumable } from './pack.js?v=12';
import { ITEM_DEFS, RISK_TABLE, FEE_RATE, MAX_ACTIONS, fmt, shownRange, effSize } from './engine.js?v=12';
import { slots, sites, value, net, contracts, progress } from './run.js?v=12';

const paths = {
  expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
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

export function art(i) {
  return `<i class="sprite gear" style="background-position:${i%4*100/3}% ${Math.floor(i/4)*100/3}%" aria-hidden="true"></i>`;
}
export function sprite(item) {
  if (item.supply) return art({wrap:0,capacitor:1,jammer:2,'med-kit':6}[item.defId]);
  const i = typeof item === 'number' ? item : ITEM_DEFS.findIndex(d => d.id === item.defId);
  if(i>=14&&typeof item!=='number')return `<i class="sprite find" aria-hidden="true" style="background-position:${(i-14)%4*100/3}% ${Math.floor((i-14)/4)*100/3}%"></i>`;
  return `<i class="sprite" aria-hidden="true" style="background-position:${i%4*100/3}% ${Math.floor(i/4)*100/3}%"></i>`;
}
export function header(state) {
  const sound = state.sound ? 'sound' : 'silent';
  return `<div class="wrap top">
    <strong>${state.quest===4?'🏅':sprite(15)}撤离估价所</strong>
    <nav>${button('field',icon('radar')+'行动','active')}
    ${button('profile','角色','roleLink')}
    ${button('home','藏身处')}
    ${button('stock',icon('box')+'仓库'+(state.stock.length?` · ${state.stock.length}`:''))}
    ${button('market','行情')}
    ${button('guide','图鉴')}
    ${button('history',icon('history')+'记录')}
    ${state.run.battles?.length?button('log','战报','reportLink'):''}</nav>
    <span class="cash" title="已入账资金">${icon('coin')} ${fmt(state.cash)}</span>
    <button data-do="fullscreen" aria-label="全屏">${icon('expand')}<span>全屏</span></button>
    <button data-do="sound" aria-label="${state.sound?'关闭':'开启'}音效">${icon(sound)}</button>
    <button data-do="help" aria-label="玩法帮助">${icon('help')}</button>
  </div>`;
}

const range = (item,book) => {
  const factor=indexOf(book,item.defId)/100;
  const {low, high} = shownRange(item);
  return `${fmt(Math.round(low*factor))}–${fmt(Math.round(high*factor))}`;
};
const tone = item => {
  const index = ITEM_DEFS.findIndex(d => d.id === item.defId);
  if (item.supply) return 'mint';
  if(index>=14)return ['gray','mint','blue','purple','gold'][tier(ITEM_DEFS[index])];
  return ['gray','mint','gold','gold','blue','mint','mint','blue','gold','blue','blue','mint','purple','gray'][index];
};
function candidate(item, free, wanted, book) {
  const size = effSize(item);
  const prev=book?.previous?.[item.defId];
  const change=prev?(indexOf(book,item.defId)/prev-1)*100:0;
  const rank=tier(ITEM_DEFS.find(d=>d.id===item.defId));
  return `<article draggable="true" data-uid="${item.uid}" class="rank${rank} ${tone(item)}">
    <div class="picture"><span>${wanted.includes(item.defId)?'◆ 需求':item.category}</span><small>${size===4?'2×2':size+' 格'}</small>${sprite(item)}</div>
    <div class="details"><h3>${item.name}</h3><small><span class="grade">${ranks[rank]}</span> · ${item.quality}</small>
    <b>${icon('coin')}${range(item,book)}</b>
    ${prev?`<small class="change ${change>0?'up':change<0?'down':''}">${change>0?'+':''}${change.toFixed(1)}% · 较上期</small>`:''}
    <small class="instant">盲卖 ${price(item,book)} · 每格 ${Math.round(price(item,book)/size)}</small>
    ${button('take:'+item.uid,size>free?'替换装入':icon('plus')+'装入背包','take')}</div></article>`;
}
export function board(run) {
  const width=columns(run);
  const max=capacity(run);
  let html='';
  for(let pos=0;pos<max;pos++){
    const x=pos%width+1, y=Math.floor(pos/width)+1;
    const item=run.bag.find(i=>cells(run,i).includes(pos));
    if(item && item.pos!==pos) continue;
    const n=item?effSize(item):1;
    const w=n===4?2:item?.vertical?1:n, h=n===4?2:item?.vertical?n:1;
    const style=`grid-area:${y}/${x}/span ${h}/span ${w}`;
    if (!item) {
      html+=`<button style="${style}" data-do="cell:${pos}" aria-label="格位 ${pos+1}" class="slot empty">${pos>=8?'药袋':icon('plus')}</button>`;
    } else {
      html+=`<button style="${style}" draggable="${!item.fixed}" data-uid="${item.uid}" data-do="view:${item.uid}" aria-label="查看${item.name}" class="slot ${tone(item)}">
       ${sprite(item)}<small>${item.fixed?'固定 ':''}${w}×${h}</small></button>`;
    }
  }
  return `<div class="slots" style="--cols:${width}">${html}</div>`;
}

function bag(run) {
  return `<section class="pack"><h2>${icon('bag')}行动背包 <em>${slots(run.bag)} / ${capacity(run)} 格</em></h2>
    ${board(run)}
    <div class="packTools">${button('sort','整理') }${button('undo','撤销','',!run.undo)}
    ${run.turn===1&&!run.legacy&&!run.practice?button('prepare','整备','green'):''}
    ${run.bag.some(consumable)?button('meds','补给','green'):''}</div>
    <div class="row"><small>点击移动 · R 旋转</small><span>盲卖合计 <b>${icon('coin')}${fmt(value(run.bag,run.market))}</b></span></div></section>`;
}

export function medical(run) {
  return run.bag.filter(consumable).filter((i,n,a)=>a.findIndex(j=>j.defId===i.defId&&!!j.supply===!!i.supply)===n).map(i=>{
    const count=run.bag.filter(j=>j.defId===i.defId&&!!j.supply===!!i.supply).length;
    const gain=healAmount(run,i);
    const ability=counter(i,run);
    let reason=gain?'+'+gain+' 生命':ability;
    if(!reason) reason=run.usedAt===run.turn?'本站已用':i.defId==='jammer'?'无可干扰目标':i.defId==='capacitor'?'暂不可用':'满血';
    return button('use:'+i.uid, i.name+' ×'+count+' · '+reason,'green',!gain&&!ability);
  }).join('');
}

function objective(run) {
  const contract = contracts[run.contract];
  if (!contract) return '';
  const {ready, label} = progress(run);
  const status = ready ? '已达标 · 正常撤离领取' : label;
  return button('contracts', `<span>${contract.name} <b>+${contract.reward}</b></span>
    <small>${status}</small><span class="edit">${run.turn===1&&!run.practice?'更换':'详情'} ›</span>`,
    ready ? 'objective ready' : 'objective');
}

export function field(run,wanted=[]) {
  const options=forks(run);
  const risk = riskNext(run);
  const chance = run.pending == null ? Math.round(risk*100)+'%' : run.pending<risk?'必遇敌':'安全';
  const steps = sites.map((s,i)=>`<i title="${s}" class="${i<run.turn?'lit':''}"></i>`).join('');
  const free = capacity(run) - slots(run.bag);
  const final = run.turn === MAX_ACTIONS;
  return `<div class="stage step${run.turn}" style="--zone:url('./zone${placeId(run)}.webp')">
    <div class="walker">${art(12)}${art(13)}${art(14)}${art(15)}</div>
    <div class="sentry">${art(enemies[run.enemy]?.sprite??8)}</div>
    ${objective(run)}
    <div class="location"><span>${icon('pin')} 雾港区　/　0${run.turn}</span>
    <h1>${run.route?ports[placeId(run)][0]:sites[run.turn-1]}</h1>
    <div class="hp">${icon('heart')}<div><i style="width:${run.hp*100/attributes(run).max}%"></i></div>${run.hp} / ${attributes(run).max}</div>
    <small>${icon('shield')} ${run.shield?'护盾 '+attributes(run).shield:'护盾耗尽'}　防御 ${pilot(run).def} ${run.bounty?'　赏金 +'+run.bounty:''}</small></div>
    <div class="track">搜索进度 <strong>0${run.turn} / 0${MAX_ACTIONS}</strong><div>${steps}</div></div>
  </div>
  <div class="layout">
    <section class="loot"><h2>${icon('box')}现场物资 <em>${run.field.length} 件可拾取</em></h2>
    <div class="cards">${run.field.map(item=>candidate(item,free,wanted,run.market)).join('')}
    ${run.field.length?'':'<div class="cleared">物资已全部装入背包</div>'}</div></section>
    ${bag(run)}
  </div>
  <div class="controls">
    <div class="risk">${options.length?'下一站 · 路线分叉':final?(run.boss===3?'主机已关闭':'已到达最后一站'):`${icon('risk')} 下次遇敌率 <strong>${chance}</strong>`}
    <small>${options.length?'查看风险、物资与需求':final?'整理好背包后撤离结算':run.alert?'已被侦察 · 基础 '+Math.round(RISK_TABLE[run.turn]*100)+'% + 警戒 15%'+(attributes(run).evade?' − 目镜 3%':''):'继续搜索会放弃现场剩余物资'}</small></div>
    ${run.card?button('card',icon('card')+run.card.name,'tactic',final&&run.card.id==='insight'):''}
    ${button('leave',icon('exit')+'撤离结算','green')}
    ${final?(run.route&&!run.boss?button('boss','挑战主机','primary'):''):button('next',icon('search')+(options.length?'选择路线':'继续搜索'),'primary')}
  </div>`;
}

export function line(item, buttons='', book) {
  return `<div class="item">${sprite(item)}<div><strong>${item.name}</strong>
    <small>${effSize(item)} 格 · ${item.supply?'自用补给':item.known?'已鉴定　'+fmt(price(item,book)):'估值 '+range(item,book)}</small></div>
    <div class="actions">${buttons}</div></div>`;
}

export function ledger(run) {
  const contract = contracts[run.contract];
  const status = run.bonus ? '达成' : run.outcome==='紧急撤离' ? '紧急撤离，委托取消' :
    run.hp ? '未达成' : '行动失败，委托取消';
  return `${contract?`<p>${contract.name} · ${status}　<b>+${run.bonus}</b></p>`:''}
    ${run.grant?`<p>里程碑 · ${run.milestone}　<b>+${run.grant}</b></p>`:''}
    <div class="ledger"><span>卖出 <b>${fmt(run.sales)}</b></span><span>鉴定费 <b>−${fmt(run.fees)}</b></span>
    <span>赏金 <b>+${run.bounty}</b></span><span>净收益 <b>${fmt(net(run))}</b></span></div>`;
}
export const feeLabel = version => `${version} 档 · 鉴定费 ${FEE_RATE[version]*100}%`;
export function tradeLine(item, warehouse=false, book) {
  if (item.supply) return line(item,warehouse?'':button('store:'+item.uid,'带回仓库'));
  const prefix = warehouse?'stock-':'';
  const action = key => prefix+key+':'+item.uid;
  const payout=price(item,book);
  if (warehouse && item.locked) return line(item,button('lock:'+item.uid,'解锁'),book);
  return line(item,`${warehouse?button('lock:'+item.uid,'锁定'):''}${item.known?'':button(action('identify'),'鉴定'+(warehouse?' '+FEE_RATE[item.version]*100+'%':''))}
    ${button(action('sell'),(item.known?'卖出 ':'盲卖 ')+fmt(payout),'green')}
    ${warehouse?'':button(action('store'),'留仓')}`,book);
}
