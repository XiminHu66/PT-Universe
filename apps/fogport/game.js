import {packing} from './packing.js?v=13';
import {proposal,footprint,turnLimit,rotation,canReturn} from './pack.js?v=13';
import {turnBased,rival} from './rounds.js?v=13';
import {arena,playRounds,reports} from './arena.js?v=13';
import {attributes,equip} from './suit.js?v=13';
import {profile} from './profile.js?v=13';
import {labelKeys,keyGuide,shortcuts,fullscreen,fullscreenLabel} from './keys.js?v=13';
import {guide} from './atlas.js?v=13';
import {discover,expense,tasks} from './journal.js?v=13';
import {forks,ports,placeId,risk,challenge} from './routes.js?v=13';
import {enemies,damage,marked,reward,warning} from './combat.js?v=13';
import {marketPage,view} from './market.js?v=13';
import {price,sellStock,quote,byId} from './economy.js?v=13';
import { home, make, breakdown, salvage, upgradeButtons } from './home.js?v=13';
import { arrange, fits, insert, cells, capacity, columns, consumable, migrate, useSupply } from './pack.js?v=13';
import { ITEM_DEFS, effSize, fmt } from './engine.js?v=13';
import { trial, fresh, deploy, buyWrap, slots, search, tactic, extract, fight, trade, finish, sites, contracts, progress, value } from './run.js?v=13';
import { art, medical, board, header, icon, button, sprite, line, field, tradeLine, ledger, feeLabel } from './ui.js?v=13';

const reactions = ['想再来一局','背包太小','战斗单调','收益偏低','规则难懂','动效太强'];

const key='pt.fogport.save';
const legacyKey='pt.fogport.v1';
const dialog = document.querySelector('dialog');
const main = document.querySelector('main');
const toast = document.querySelector('#toast');
let state=fresh();
let station=0;
let moving;
let rotated=false;
let snapshot;
let transient = false;
let recovery=false;
let previous=false;
let toastTimer;
let audio;
let exchanging;
let removed, suggestions;
let busy = false;
let hands;
let inspected;

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toast.classList.remove('show'),2200);
}
function beep(hz = 520) {
  if (document.hidden || !state.sound || !window.AudioContext) return;
  audio ??= new AudioContext();
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = hz;
  volume.gain.setValueAtTime(0.09, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime+0.16);
  oscillator.connect(volume).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime+0.17);
}

function save() {
  if (transient) return;
  try {
    discover(state);
    state.revision++;
    const data=JSON.stringify(state);
    localStorage.setItem(key,data);
    snapshot=data;
  } catch {
    transient=true;
    notify('写入失败，请立即在帮助中导出存档');
  }
}

function modal(title, body, locked=false) {
  hands?.clear();
  dialog.dataset.item=inspected?.name===title?inspected.uid:'';
  dialog.dataset.toggle=({'本局战报':'J','角色装备':'C','仓库':'I','藏身处':'H','港区图鉴':'G','雾港交易所':'M','最近十局':'L','雾港行动指南':'?','出发整备':'B','随身补给':'Q'})[title]||'';
  dialog.classList.toggle('character',title==='角色装备');
  dialog.classList.toggle('battle',title.startsWith('遭遇'));
  dialog.classList.toggle('wide',title==='本局战报'||title==='雾港行动指南'||title==='港区图鉴'||title==='藏身处'||title==='雾港交易所');
  dialog.innerHTML = `<h2 id="modal-title">${title}${locked?'':`<button data-do="close" aria-label="关闭">${icon('close')}</button>`}</h2>${body}`;
  labelKeys(dialog);
  dialog.dataset.locked = String(locked);
  if (!dialog.open) dialog.showModal();
  if(!['藏身处','雾港交易所'].includes(title))dialog.scrollTop=0;
}
dialog.oncancel = event => {
  if (dialog.dataset.locked === 'true') event.preventDefault();
};
dialog.onclick = event => {
  if (event.target === dialog && dialog.dataset.locked !== 'true') dialog.close();
};

function encounter(run) {
  const enemy=enemies[run.enemy]||enemies.legacy;
  if(turnBased(run))return modal('遭遇'+enemy.name+(run.enemy==='core'?' · 阶段 '+run.boss+' / 2':''),arena(run),true);
  const attack=guard=>{
    const hit=damage(run,guard);
    const label=guard?'护盾交战':'直接交战';
    return button(guard?'shield':'fight',guard&&!run.shield?'护盾已消耗':
      label+'　−'+hit+' · '+(hit>=run.hp?'致命':'剩 '+(run.hp-hit)+' 生命'),guard?'green':'primary',guard&&!run.shield);
  };
  modal('遭遇'+enemy.name,`<div class="duel ${run.enemy==='core'?'core':''}" style="--zone:url('./zone${placeId(run)}.webp')">
      <div class="hero">${art(12)}</div>
      <div class="enemy">${run.enemy==='core'?sprite({defId:'core'}):art(enemy.sprite)}</div>
      <div class="bolt"></div><div class="burst"></div><div class="returnPulse"></div>
      <div class="impact">${Array.from({length:12},(_,i)=>`<i style="--angle:${i*30}deg"></i>`).join('')}</div>
      <div class="damage"></div><div class="battleResult"></div>
      <div class="vitals"><span>生命 <strong>${run.hp}</strong> / ${attributes(run).max}</span><div><i style="width:${run.hp*100/attributes(run).max}%"></i></div></div>
      <div class="opponent">${enemy.name}${run.enemy==='core'?'　'+run.boss+' / 2':''}</div></div>
    <div class="battleInfo"><p>旧版遭遇 · 沿用原报价</p><p>生命 <strong>${run.hp} / ${attributes(run).max}</strong>　·　击败赏金 <b>+${reward(run)}</b></p>
    <p class="threat">${warning(run)}</p>
    ${marked(run)?`<div class="marked">${sprite(marked(run))} 回收目标 · ${marked(run).name}　${effSize(marked(run))} 格</div>`:''}
    <div class="actions">${medical(run)}</div>
    <p class="result">${run.effect||''}</p>
    <small>生命归零将失去本局物资和赏金。紧急撤离取消委托。${run.contract==='patrol'?'开盾会失去清剿奖励。':''}</small></div>
    <div class="options">${attack(false)}${attack(true)}
      ${button('escape','紧急撤离'+(run.bag.length?' · 丢弃'+run.bag.at(-1).name:''))}</div>`,true);
}

function market(run) {
  return `<section class="sheet"><h1>撤离成功</h1><p>${run.outcome}　·　第 ${run.turn} 轮　·　${feeLabel(run.version)}</p>
    ${run.lost?`<p>紧急撤离时丢失了${run.lost}。</p>`:''}
    <p>鉴定后可按真价出售，费用按真价扣除。盲卖按估值中点的 65% 收购。留仓物品可在仓库处理。</p>
    <p>${run.practice?'试算不入账':run.legacy?'旧局沿用原价':'处理完毕后刷新行情'} · 第 ${run.market.period} 期锁价 · 自用补给自动回仓</p>
    ${run.bag.some(i=>state.wanted.includes(i.defId))?'<p class="result">◆ 需求物资会在留仓时自动上锁，批量出售也将为你保留。</p>':''}
    ${run.bag.map(item=>tradeLine(item,false,run.market)).join('')}
    ${ledger(run)}
    <div class="end">${button('keep','剩余全部留仓')}${button('liquidate',run.bag.some(i=>state.wanted.includes(i.defId))?'出售非预留品':'全部鉴定并出售','primary')}</div>
    </section>`;
}

function summary(run) {
  const opposite = run.version==='A'?'B':'A';
  return `<section class="sheet"><h1>${run.outcome}</h1>
    <p>${run.route?run.route.map(z=>ports[z][0]).join(' → '):sites[run.turn-1]}　·　第 ${run.turn} 轮　·　${feeLabel(run.version)}　·　种子 ${run.seed}</p>
    ${ledger(run)}
    ${run.milestone===tasks.at(-1)[0]?`<div class="finale">${sprite({defId:'core'})}<div><strong>雾港通关 · 获得金色港徽</strong><p>主机已经停摆。可以继续搜集物资、升级设施，或完成全部 30 种鉴定。</p></div></div>`:''}
    ${run.stolen?.length?`<p>回收机取走　${run.stolen.join('、')}</p>`:''}
    ${!run.hp?`<p>最后遭遇　${enemies[run.enemy]?.name||'巡逻机'}　·　${run.report||'生命耗尽'}</p>`:''}
    ${run.lost?`<p>丢失　${run.lost}</p>`:''}
    ${run.sold.length?`<p>卖出　${run.sold.map(item=>item.name+' +'+item.price).join('、')}</p>`:''}
    ${run.stored.length?`<p>留仓　${run.stored.join('、')}</p>`:''}
    ${!run.practice?`<div class="actions">${button('guide',tasks[state.quest]?'下一任务 · '+tasks[state.quest][0]:'图鉴 · 金色港徽','green')}</div>`:''}
    ${!run.route?'<p>旧版行动结束。选择「开始新局」启用分路与主机挑战。</p>':''}
    <p>${run.practice?'同种子试算 · 金币、库存和行情不变':`第 ${state.book.period} 期　${state.book.alerts.join(' · ')}`} ${button('market','查看行情')}</p>
    ${run.practice?'':`<div class="review"><strong>这局感觉如何？</strong> <small>可多选 · 仅保存在本机</small>
    <div class="tags">${reactions.map((label,i)=>`<button data-do="tag:${i}" aria-pressed="${!!state.history[0]?.tags?.includes(label)}">${label}</button>`).join('')}</div></div>
    <label>行动笔记<input maxlength="100" placeholder="这局最纠结的决定是什么？"></label>`}
    <div class="end">${button('replay','同种子重玩 · '+feeLabel(opposite))}
    ${button('new','开始新局','primary')}</div></section>`;
}

function render(effect='') {
  const run = state.run;
  hands?.clear();
  inspected=null;moving=null;
  if(run.phase!=='field'||['start','replay','next','route'].includes(effect)){
    document.body.classList.remove('packingMode');hands?.reset();
  }
  document.body.dataset.phase=run.phase;
  if (dialog.open) dialog.close();
  document.querySelector('header').innerHTML = header(state);
  const page = run.phase==='market'?market(run):run.phase==='summary'?summary(run):field(run,state.wanted);
  document.body.classList.toggle('reduced',!!state.reduced);
  main.dataset.effect = effect;
  document.body.classList.toggle('greenUp',!!state.book.green);
  const intro=run.route && !run.practice && run.phase==='field' && !state.hintsOff && !state.history.length;
  const hint=run.turn===1?'先带上绷带，装入三类物资。搜到第三站后正常撤离可得 300 金币。':run.turn===2?'下一站有两条路线，选择前可比较风险，当前没拿走的物品会留在这里。':'想做第一件补给？把口粮或布卷留仓，在藏身处拆解成织物。';
  main.innerHTML = (intro?`<aside class="tip"><span>${hint}</span>${button('dismiss','知道了')}</aside>`:'')+page + `<footer>${run.practice?'试算 · 不入账　':''}v1.3　·　${transient?'浏览器存储不可用 · 仅本页有效':'本地自动存档'}　·　${feeLabel(run.version)}　·　种子 ${run.seed}</footer>`;
  setExpandLabel();
  labelKeys(main);labelKeys(document.querySelector('header'));fullscreenLabel();
  if (run.phase === 'summary' && !run.practice) main.querySelector('input').value = state.history[0]?.note || '';
  if (run.phase === 'enemy') encounter(run);
  else if (run.choices && run.phase==='field') {
    modal('选择一张战术卡',`${run.report?`<p class="result">${run.report}</p>`:''}<p>本局可使用一次，选择后在行动栏使用。</p><div class="options">
      ${run.choices.map(card=>button('choose:'+card.id,card.name+'<small>'+card.desc+'</small>')).join('')}</div>`,true);
  }
}
function stock() {
  modal('仓库',`<p>余额 ${fmt(state.cash)}　·　已鉴定 ${state.collection.length} / ${ITEM_DEFS.length} 种</p>
    <div class="upgrade">护甲 Lv.${state.level} · 下局起防御 +${state.level*2}
    <div class="actions">${upgradeButtons(state)}</div></div>
    <p>留仓物资 · ${state.stock.length} 件　鉴定费按带回时的档位收取。</p>
    ${state.stock.map(item=>tradeLine(item,true,state.book)).join('')||'<p>撤离后选择「留仓」，就可以在这里鉴定或出售。</p>'}`);
}
function history() {
  const total = state.history.length;
  if (!total) return modal('最近十局','<p>完成一局后可查看撤离记录。</p>');
  const wins = state.history.filter(entry=>entry.outcome!=='行动失败').length;
  const average = state.history.reduce((sum,entry)=>sum+entry.profit,0)/total;
  modal('最近十局',`<p>撤离 ${wins}/${total}　·　平均净收益 ${fmt(Math.round(average))}</p>
    <p>累计仓库成交 ${state.book.income}　·　累计局外支出 ${state.spending||0}（自 v1.0 起）</p>${button('export','导出记录与反馈（JSON）')}`+state.history.map((entry,i)=>`<div class="record">
    <strong>${entry.outcome} · ${fmt(entry.profit)}</strong>
    ${entry.contract?`<small>${contracts[entry.contract].name}　+${entry.bonus}</small>`:''}
    ${entry.route?'<small>'+entry.route.map(n=>ports[n][0]).join(' → ')+(entry.boss===3?' · 主机已关闭':'')+'</small>':''}
    <small>第 ${entry.turn} 轮　${entry.version} 档　盲卖 ${entry.blind} 件　种子 ${entry.seed}</small><p id="note${i}"></p></div>`).join('')||'<p>完成一局后可查看撤离记录。</p>');
  state.history.forEach((entry,i)=>{
    document.querySelector('#note'+i).textContent = [...(entry.tags||[]),entry.note].filter(Boolean).join(' · ');
  });
}

function showContracts(run) {
  const open = run.turn === 1 && !run.practice;
  const choices = Object.entries(contracts).filter(([id])=>open || id===run.contract);
  modal('雾港委托',`<p>${open?'第一站可自由更换，继续搜索后锁定。':'本局委托已锁定。'}达标后正常撤离领取奖励，紧急撤离或失败会取消委托。</p>
    <div class="options">${choices.map(([id,entry])=>button('select:'+id,
      (run.contract===id?'已选 · ':'')+entry.name+'　+'+entry.reward+'<small>'+entry.goal+'</small>',
      run.contract===id?'green':'',!open)).join('')}</div>`);
}
function help() {
  modal('雾港行动指南',`<div class="actions">${button('speed','战斗 ×'+state.speed)}${button('motion',state.reduced?'恢复动效':'减少动效')}
    ${button('backup','导出完整存档')}${button('restore','恢复存档')}${previous?button('previous','还原上次备份'):''}</div>
    ${keyGuide()}
    <p><b>角色</b>　首站打开角色，选一件免费内衬。离开首站后换装在下一局生效。装备不会因行动失败而丢失。</p>
    <p><b>背包</b>　悬停、拖动或打开详情后按 R 旋转长条物品。绿色可放，红色冲突。拖向另一件物品可交换相容位置。Ctrl 点击快速装入或放回本站拾取物。右键查看详情。按 Tab 切换背包视图，Esc 取消拖拽。触屏可点物品，再选「移动」或「旋转」并点击高亮格。</p>
    <p>首站点「整备」携带绷带。点击背包物品后选移动、旋转或固定，拖动可直接放置。每站可用一次补给。</p><p><b>搜</b>　每局最多探索六站，每站发现三件物资。点击装入背包，六格满了可以替换。品质描述仅作线索，真价要撤离后才知道。</p>
    <p><b>委托</b>　新局默认接受物资调度。点击场景右上角可在第一站更换委托，正常撤离时核算。旧版进行中的对局从下一局开始接取。</p>
    <p><b>打</b>　选 A 交战或 S 开盾后，双方每回合各自动出手一次。速度高者先手，同速我方优先。生命归零立即停止，不会再反击。胜率按双方属性和触发概率计算，主机只显示当前阶段。J 查看本局战报。</p>
    <p><b>伤害</b>　普通伤害为攻击减防御，最低 1 点。每击独立判定暴击和技能，可以同时触发。暴击将普通伤害乘 1.5，技能按攻击比例追加伤害，再乘以（1 − 目标抗性）。两部分各自四舍五入后相加，再扣护盾和生命。</p>
    <p><b>技能</b>　内衬改变技能。侦察警戒和回收机夺取属于战后效果。干扰器同时封锁技能和战后效果，无法阻止普通攻击与暴击。护盾只覆盖当前一场或主机一个阶段，电容可在耗尽后补充一次。紧急撤离丢弃最后装入的物品。</p>
    <p><b>撤</b>　随时带着背包和赏金离开。第六站整理完背包后点击撤离。生命归零则本局收益清零。</p>
    <p><b>估</b>　盲卖立即拿到报价，鉴定按真价收费，也可以把物资留到下局。仓库里可以升级护甲。鉴定费允许从未来收益抵扣。</p>
    <p><b>藏身处</b>　工作台可拆解留仓品，织物可在医务角制作绷带。仓库锁定的货物不会被制作、整备或出售。行情每局结算更新一次，留仓后可等价卖出。</p>
    <p><b>路线</b>　第二、四站结束时选择去向。第六站可以撤离或挑战主机。图鉴显示四项长期任务、物品分布和用途。2×2 货物需要完整方块，无法压缩。</p>
    <p>首局使用教学种子 162。结算后可选择新局，或以相同护甲、相同种子重玩另一档费率。战术卡和操作相同时掉落一致。</p>`);
}

// At most ten cells. Test cheap proposals first and share the fit check across both rankings.
function replacements(run, incoming) {
  const free=run.bag.filter(i=>!i.fixed);
  const options=[];
  const tested=new Map();
  for(let n=1;n<1<<free.length;n++) {
    const items=free.filter((_,i)=>n & (1<<i));
    if(slots(run.bag)+effSize(incoming)-slots(items)>capacity(run)) continue;
    options.push({items,cost:value(items,run.market)});
  }
  const fitsOption=option=>{
    if(!tested.has(option)){
      const bag=run.bag.filter(i=>!option.items.includes(i));
      tested.set(option,!!insert({...run,bag},incoming));
    }
    return tested.get(option);
  };
  const few=options.sort((a,b)=>a.items.length-b.items.length||a.cost-b.cost).find(fitsOption);
  const cheap=options.sort((a,b)=>a.cost-b.cost||a.items.length-b.items.length).find(fitsOption);
  return [few,cheap];
}
function exchange(run) {
  const projected = [...run.bag.filter(item=>!removed.has(item.uid)), exchanging];
  const remaining = capacity(run) - slots(projected);
  const diff = value(projected,run.market) - value(run.bag,run.market);
  const losing = progress(run).ready && !progress(run,projected).ready;
  const lost=run.bag.filter(i=>removed.has(i.uid)&&state.wanted.includes(i.defId));
  const valid=remaining>=0&&arrange(run,projected);
  modal('替换背包物品',`<p>装入${exchanging.name}需要 ${effSize(exchanging)} 格。选择要丢弃的物品。</p>
    <p>替换后盲卖合计 ${fmt(value(projected,run.market))}（${diff>=0?'+':''}${fmt(diff)}）${losing?'<b> · 将失去委托达标状态</b>':''}</p>
    <div class="actions">${suggestions.map((o,i)=>o?button('suggest:'+i,(i?'低损失':'少弃物')+' · '+o.items.length+' 件 / '+o.cost):'').join('')||'固定物品阻挡，请先取消固定。'}</div>
    ${lost.length?'<p>将失去需求物资 · '+lost.map(i=>i.name).join('、')+'</p>':''}
    ${run.bag.map(item=>line(item,button('toggle:'+item.uid,item.fixed?'已固定':removed.has(item.uid)?'取消丢弃':'选择丢弃',removed.has(item.uid)?'danger':'',item.fixed),run.market)).join('')}
    <div class="end">${button('swap',remaining<0?'还缺 '+(-remaining)+' 格':!valid?'需要连续格位':'确认替换 · 剩余 '+remaining+' 格','primary',!valid)}</div>`);
}
function pickup(run,item,packed=insert(run,item)) {
  const added=packed.at(-1);
  added.foundAt=run.turn;
  const shifted=run.bag.some((i,n)=>i.pos!==packed[n].pos||!!i.vertical!==packed[n].vertical);
  const reason=[shifted?'已自动整理':'',!!item.vertical!==added.vertical?'已转为 '+footprint(added).join('×'):''].filter(Boolean);
  run.bag=packed;
  hands.remember(item.uid);
  delete run.undo;
  run.field.splice(run.field.indexOf(item),1);
  notify([item.name+' 已装入背包',...reason].join(' · '));
}
function chooseTarget(run) {
  const targets = [...run.bag,...run.field].filter(item=>run.card.id==='narrow'?!item.known&&!item.supply:effSize(item)>1&&item.size!==4);
  modal(run.card.name,targets.map(item=>line(item,button('target:'+item.uid,run.bag.includes(item)?'对背包使用':'对现场使用'),run.market)).join('')||'<p>暂无适用物品，稍后再用。</p>');
}

function act(action,id) {
  const upgradingHome=dialog.open && dialog.classList.contains('wide') && ['upgrade','expand'].includes(action);
  const run = state.run;
  const item = [...run.bag,...run.field].find(item=>item.uid===id);
  if (run.practice && ['stock','home','target-price','clear-price','watch'].includes(action)) return notify('试算中，正式开局后可管理库存');
  switch (action) {
    case 'log':return modal('本局战报',reports(run));
    case 'profile':return modal('角色装备',profile(state));
    case 'equip':{
      const scroll=dialog.scrollTop;
      const report=equip(state,id);
      if(!report)return;
      save();render();
      modal('角色装备',profile(state,report));
      dialog.scrollTop=scroll;
      dialog.querySelector('[data-do="equip:'+id+'"]')?.focus({preventScroll:true});
      return;
    }
    case 'dismiss':state.hintsOff=true;break;
    case 'guide':return modal('港区图鉴',guide(state,id||'all'));
    case 'market': case 'filter': case 'ticker': case 'days': case 'watch':
    case 'palette': case 'pick': case 'portion': case 'review': case 'execute':
    case 'target-price': case 'clear-price': return tradeAction(action,id);
    case 'home': return modal('藏身处',home(state,station,''));
    case 'room':
      station=Number(id);
      return modal('藏身处',home(state,station,''));
    case 'want':
      if (state.wanted.includes(id)) state.wanted=state.wanted.filter(i=>i!==id);
      else if(state.wanted.length<3) state.wanted.push(id);
      break;
    case 'lock': {
      const stored=state.stock.find(i=>i.uid===id);
      stored.locked=!stored.locked;
      break;
    }
    case 'scrap': {
      const stored=state.stock.find(i=>i.uid===id);
      const [material,n]=salvage[stored.defId];
      return modal('确认拆解',line(stored,'',state.book)+`<p>将失去可卖金额 ${price(stored,state.book)}，获得 ${({cloth:'织物',metal:'金属',chip:'电子件',drug:'医疗材料'})[material]} ×${n}。无法撤销。</p>
       <div class="actions">${button('home','取消')}${button('recycle:'+id,'确认拆解','primary')}</div>`);
    }
    case 'make': case 'recycle': {
      const message=action==='make'?make(state,id):breakdown(state,state.stock.find(i=>i.uid===id));
      save();render();
      return modal('藏身处',home(state,station,message||'材料或金币不足'));
    }
    case 'contracts': return showContracts(run);
    case 'select':
      if (run.practice || run.turn!==1 || !contracts[id]) return;
      run.contract=id;
      notify('已接取 · '+contracts[id].name);
      break;
    case 'tag': {
      const entry = state.history[0];
      const label = reactions[Number(id)];
      const tags = new Set(entry.tags);
      if (tags.has(label)) tags.delete(label);
      else tags.add(label);
      entry.tags = [...tags];
      save();
      main.querySelector(`[data-do="tag:${id}"]`).setAttribute('aria-pressed',String(tags.has(label)));
      return;
    }
    case 'export': {
      const link = document.createElement('a');
      const data = new Blob([JSON.stringify(state.history,null,2)],{type:'application/json'});
      link.href=URL.createObjectURL(data);
      link.download='fogport-runs.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
      return;
    }
    case 'help': return help();
    case 'history': return history();
    case 'stock': return stock();
    case 'close': return dialog.close();
    case 'field': return window.scrollTo({top:0,behavior:'smooth'});
    case 'speed': state.speed=state.speed===1?2:1;break;
    case 'motion': state.reduced=!state.reduced;break;
    case 'sound': state.sound=!state.sound; break;
    case 'next':
      if(forks(run).length) return modal('选择下一站',`<p>每站至少一件偏好物资。任一路线都可能遇到侦察机、重型守卫或回收机。</p>
        <div class="paths">${forks(run).map(z=>{
          const [name,focus]=ports[z],chance=risk(run,z);
          const odds=run.pending==null?Math.round(chance*100)+'%':run.pending<chance?'必遇敌':'安全';
          const wanted=ITEM_DEFS.filter(d=>state.wanted.includes(d.id)&&focus.includes(d.category)).map(d=>d.name);
          return button('route:'+z,`<span style="background-image:url('./zone${z}.webp')"></span><strong>${name}</strong>　遇敌 ${odds}<small>${focus} ${wanted.length?' · ◆ '+wanted.join('、'):''}</small>`);
        }).join('')}</div>${button('leave','现在撤离','green')}`);
      delete run.report;search(run);break;
    case 'route': if(!forks(run).includes(Number(id))) return;
      delete run.report;search(run,Number(id));break;
    case 'boss':
      return modal('港口主机 · 可选挑战',`<div class="item">${sprite({defId:'core'})}<div>专属核心 · 2 格　赏金 +750<small>击败后请先拾取核心，再撤离。</small></div></div>
        <p>主机有两个阶段，每阶段都需要确认交战。第一阶段生命 ${rival({...run,enemy:'core',boss:1}).hp}，第二阶段生命 ${rival({...run,enemy:'core',boss:2}).hp}。第二阶段主机速度提升至 18。</p>
        <p>当前生命 ${run.hp}。两阶段共用一次补给机会，干扰器可封锁两阶段技能。护盾仅在选用的阶段生效。</p>
        <p>开始后只能交战或紧急撤离，失败会失去背包与赏金。</p>
        <div class="actions">${button('leave','正常撤离','green')}${button('challenge','确认挑战','primary')}</div>`);
    case 'challenge': challenge(run);break;
    case 'expandBag':{
      document.body.classList.toggle('packingMode');
      setExpandLabel();
      window.scrollTo(0,0);
      document.activeElement?.blur();
      return;
    }
    case 'back':
      if(!item||!canReturn(run,item))return notify(item?.fixed?'请先取消固定':'仅能放回本站拾取的物资');
      run.bag.splice(run.bag.indexOf(item),1);
      delete item.pos;delete item.foundAt;delete run.undo;
      run.field.push(item);
      notify(item.name+' 已放回现场');
      break;
    case 'take':{
      if(!run.field.includes(item))return;
      const packed=insert(run,item);
      if (!packed) {
        exchanging = item;
        suggestions=replacements(run,item);
        removed = new Set();
        return exchange(run);
      }
      pickup(run,item,packed);
      break;
    }
    case 'suggest':
      removed=new Set(suggestions[id].items.map(i=>i.uid));
      return exchange(run);
    case 'toggle':
      if(item.fixed) return;
      if (removed.has(id)) removed.delete(id);
      else removed.add(id);
      return exchange(run);
    case 'swap':
      run.bag = run.bag.filter(entry=>!removed.has(entry.uid));
      pickup(run,exchanging);
      break;
    case 'inspect':case 'view':
      if(!item)return;
      return itemView(run,item);
    case 'flip':{
      if(!item)return;
      const reason=turnLimit(item);
      if(reason)return feedback(reason);
      if(run.field.includes(item))item.vertical=!item.vertical;
      else{
        const target=rotation(run,item);
        if(!target)return feedback('没有空位可旋转，请先移动其他物品');
        run.undo=layout(run);
        Object.assign(item,target);
      }
      hands.remember(id);
      const again=dialog.open&&dialog.dataset.item===id;
      save();render('flip');
      const info=item.name+' · '+footprint(item).join('×');
      if(again)itemView(run,item,info);
      else notify(info);
      return;
    }
    case 'pin': item.fixed=!item.fixed; delete run.undo; break;
    case 'move': case 'rotate':
      if(item.fixed)return;
      moving=item;
      rotated=action==='rotate'?!item.vertical:!!item.vertical;
      return movingView(run);
    case 'turn':
      if(!moving||turnLimit(moving))return;
      rotated=!rotated; return movingView(run);
    case 'cell':
      if (!dialog.open||!moving||!dialog.querySelector('.placing'))return;
      if (!place(run,moving,Number(id),rotated)) return movingView(run,'此处放不下，换个格位或旋转');
      break;
    case 'sort': {
      moving=null;
      const proposal=arrange(run);
      if (!proposal) return;
      return modal('整理预览',board({...run,bag:proposal})+button('apply-sort','确认整理','primary'));
    }
    case 'apply-sort': run.undo=layout(run); run.bag=arrange(run);break;
    case 'undo':
      if (run.undo) for (const i of run.bag) Object.assign(i,run.undo[i.uid]);
      delete run.undo; break;
    case 'meds': return modal('随身补给',`<p>生命 ${run.hp} / ${attributes(run).max} · 每站一次</p><div class="actions">${medical(run)}</div>`);
    case 'use':
      useSupply(run,item);
      delete run.undo;
      if (run.phase==='field') notify(run.effect);
      break;
    case 'prepare': return prepare();
    case 'buy': buyWrap(state);break;
    case 'carry': {
      const i=state.stock.find(t=>t.uid===id);
      if(!i||i.locked||run.practice||run.legacy||run.turn!==1)return;
      const packed=insert(run,{...i,brought:true});
      if (!packed) return prepare('空间不足，请整理背包');
      state.stock.splice(state.stock.indexOf(i),1);
      run.bag=packed;delete run.undo;break;
    }
    case 'return':
      run.bag.splice(run.bag.indexOf(item),1);
      delete item.pos;delete item.brought;delete item.fixed;
      state.stock.push(item);delete run.undo;break;
    case 'backup': return download(state,'fogport-save');
    case 'restore': return importSave();
    case 'previous':
      try { return proposeSave(localStorage.getItem(key+'.previous')); }
      catch { return modal('无法恢复','<p>没有可用备份。</p>'); }
    case 'accept':
      if (!pendingSave) return;
      try {
        if(recovery) {
          const broken=localStorage.getItem(key);
          if(broken) localStorage.setItem(key+'.damaged',broken);
        } else localStorage.setItem(key+'.previous',JSON.stringify(state));
        previous=!!localStorage.getItem(key+'.previous');
        transient=false;
        recovery=false;
      } catch { return modal('恢复失败','<p>存储空间不足，请先导出当前存档。</p>') }
      state=pendingSave;
      pendingSave=null;
      break;
    case 'drop':
      if(!item||item.fixed||!run.bag.includes(item))return;
      return modal('确认丢弃',line(item,'',run.market)+`<p>丢弃后无法找回。${canReturn(run,item)?'想腾位置也可以先放回现场。':''}</p>
        <div class="actions">${button('close','取消')}${canReturn(run,item)?button('back:'+id,'放回现场','green'):''}${button('discard:'+id,'永久丢弃','danger')}</div>`);
    case 'discard':
      if(!item||item.fixed||!run.bag.includes(item))return;
      delete run.undo;run.bag.splice(run.bag.indexOf(item),1);break;
    case 'choose': run.card=run.choices.find(card=>card.id===id); delete run.choices; break;
    case 'card':
      if(run.boss===3&&run.card.id==='reroll')return notify('核心已掉落，无法刷新现场');
      if (['compact','narrow'].includes(run.card.id)) return chooseTarget(run);
      tactic(run);
      break;
    case 'target': delete run.undo;tactic(run,item); notify('战术卡已生效'); break;
    case 'fight': case 'shield': {
      const guard=action==='shield';
      const isAuto=turnBased(run);
      const loss=isAuto?0:damage(run,guard);
      const enemy=enemies[run.enemy]||enemies.legacy;
      const stolen=marked(run);
      const bounty=reward(run);
      const before=run.hp;
      const battle=fight(run,guard);
      const impact=battle?'第 '+battle.rounds+' 回合 · 生命 '+before+' → '+run.hp:loss?'生命 −'+(before-run.hp):'伤害已抵消';
      const result=!run.hp?'行动失败':run.phase==='enemy'?'进入第二阶段':'赏金 +'+bounty;
      run.report=`${enemy.name} · ${impact} · ${result}${run.hp&&stolen?' · 失去'+stolen.name:''}`;
      busy=true;
      const complete=()=>{
        if(!busy)return;
        busy=false;
        if(state.run!==run)return;
        if(run.hp&&!run.choices&&run.phase!=='enemy')notify(run.report);
        render('combat');
      };
      const reduce=state.reduced||matchMedia('(prefers-reduced-motion: reduce)').matches;
      if(battle){
        dialog.querySelector('.options').innerHTML=button('skip','跳过演出');
        labelKeys(dialog);
        playRounds(dialog,run,run.battles.at(-1),state.speed,reduce,complete,beep);
        break;
      }
      const infoHeight=dialog.querySelector('.battleInfo').offsetHeight;
      dialog.querySelector('.options').innerHTML=button('skip','跳过演出');
      const scene=dialog.querySelector('.duel');
      labelKeys(dialog);
      scene.style.setProperty('--duration',1.8/state.speed+'s');
      if(run.phase==='enemy')scene.classList.add('nextWave');
      scene.querySelector('.vitals strong').textContent=run.hp;
      scene.querySelector('.vitals i').style.width=run.hp*100/attributes(run).max+'%';
      scene.querySelector('.battleResult').textContent=!run.hp?'行动失败':run.phase==='enemy'?'主机重启':'击破 +'+bounty;
      dialog.querySelector('.battleInfo').outerHTML=`<div class="combatLog" style="min-height:${infoHeight}px" role="status">${run.report}</div>`;
      dialog.scrollTop=0;
      scene.classList.add('action',guard?'shielded':'hit');
      if(!run.hp) scene.classList.add('failed');
      scene.querySelector('.damage').textContent=(guard?'护盾 · ':'')+(loss?'−'+(before-run.hp):'完全吸收');
      const timer=setTimeout(complete,reduce?40:1800/state.speed);
      dialog.querySelector('[data-do="skip"]').onclick=()=>{clearTimeout(timer);complete()};
      break;
    }
    case 'escape': extract(run,true); break;
    case 'leave':
      if (!run.bag.length && run.field.length) return modal('空包撤离？','<p>现场物资将全部丢失。</p>'+button('empty','确认撤离','primary'));
      extract(run); break;
    case 'empty': extract(run); break;
    case 'expand': {
      const parts=state.stock.filter(i=>!i.locked&&i.defId==='stable-part').slice(0,2);
      if (!state.pack && state.cash>=2400 && parts.length===2) {
        state.cash-=2400;expense(state,2400);
        state.pack=1;
        state.stock=state.stock.filter(i=>!parts.includes(i));
        notify('背包扩容 · 下局启用');
      }
      break;
    }
    case 'upgrade':
      if (state.level<3 && state.cash>=1500*(state.level+1)) {
        expense(state,1500*(state.level+1));
        state.cash -= 1500*(state.level+1);
        state.level++;
      }
      break;
    case 'stock-sell': case 'stock-identify':
      trade(state,true,action.slice(6),state.stock.find(entry=>entry.uid===id));
      break;
    case 'identify': case 'sell': case 'store': trade(state,false,action,item); break;
    case 'liquidate': case 'keep':
      for (const entry of [...run.bag]) {
        if(state.wanted.includes(entry.defId)){trade(state,false,'store',entry);continue}
        if (action==='liquidate' && !entry.supply && !entry.known) trade(state,false,'identify',entry);
        trade(state,false,action==='keep'||entry.supply?'store':'sell',entry);
      }
      break;
    case 'replay':
      trial(state);
      break;
    case 'new': return modal('选择鉴定费率',`<div class="options">${['A','B'].map(v=>button('start:'+v,feeLabel(v),v==='A'?'primary':'')).join('')}</div>`);
    case 'start': deploy(state,id); break;
    default: return;
  }
  if (state.run === run && ['summary','market'].includes(run.phase) && !run.bag.length) finish(state);
  save();
  if (!busy) render(action);
  if (['carry','return','buy'].includes(action)) prepare();
  if (action==='want') modal('藏身处',home(state,station,'最多三项'));
  if (action==='speed'||action==='motion') return help();
  if (upgradingHome) return modal('藏身处',home(state,3,'升级完成 · 下局生效'));
  if (action==='lock'||action.startsWith('stock-') || action==='upgrade'||action==='expand') stock();
  if (['start','replay','leave','empty','escape'].includes(action)) window.scrollTo(0,0);
}

function sync() {
  if (transient) return false;
  let current;
  try {current=localStorage.getItem(key)}catch{transient=true;return false}
  if (!current || current === snapshot) return false;
  try {state=migrate(JSON.parse(current))} catch {return true}
  snapshot = current;
  render();
  return true;
}
try {
  previous=!!localStorage.getItem(key+'.previous');
  const raw=localStorage.getItem(key) || localStorage.getItem(legacyKey);
  if (raw) state=migrate(JSON.parse(raw));
  if (!localStorage.getItem(key)) save();
  else snapshot=localStorage.getItem(key);
} catch { transient=true;recovery=true; }
render();
if(recovery) modal('存档未能载入',`<p>原进度已保留。当前页面临时可玩，关闭后不会保存。可从帮助导入备份。</p>
  ${button('restore','恢复存档')}${previous?button('previous','还原上次备份'):''}`);

function transaction(fn) {
  const commit=()=>{
    if (sync()) return;
    fn();
  };
  return navigator.locks ? navigator.locks.request(key,commit) : commit();
}
window.addEventListener('storage',event=>{if(event.key===key) sync()});
main.oninput = event => {
  if (!event.target.matches('input') || state.run.phase!=='summary') return;
  const note=event.target.value;
  transaction(()=>{
    if(state.run.practice||!state.history[0]) return;
    state.history[0].note=note;
    save();
  });
};
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-do]');
  if (!target || busy || target.dataset.do==='skip') return;
  const [action,id]=target.dataset.do.split(':');
  if(action==='fullscreen')return fullscreen(notify);
  transaction(()=>{
    if (!target.isConnected || busy) return;
    act(action,id);
    beep(['shield','fight'].includes(action)?95:action==='take'?840:440);
  });
});


function prepare(message='') {
  const run=state.run;
  const meds=state.stock.filter(i=>consumable(i)&&!i.locked);
  modal('出发整备',`<p>${message||'首站可调整随身补给，撤离可带回，失败会丢失。'}</p>
    <strong>背包 ${slots(run.bag)} / ${capacity(run)} 格</strong>
    ${run.bag.filter(i=>i.brought).map(i=>line(i,button('return:'+i.uid,'放回'),run.market)).join('')}
    <p>仓库补给 · ${state.cash} 金币</p>
    ${meds.map(i=>line(i,button('carry:'+i.uid,'携带','green'),run.market)).join('')}
    <div class="end">${button('buy','购买绷带 120','',state.cash<120)}${button('close','完成整备','primary')}</div>`);
}

function layout(run) {
  return Object.fromEntries(run.bag.map(i=>[i.uid,{pos:i.pos,vertical:!!i.vertical}]));
}

function setExpandLabel(){
  const label=main.querySelector('[data-do="expandBag"] span');
  if(!label)return;
  const expanded=document.body.classList.contains('packingMode');
  label.textContent=expanded?'收起':'放大';
  label.parentElement.setAttribute('aria-expanded',String(expanded));
}
function feedback(message){
  const status=dialog.open&&dialog.querySelector('.itemHint');
  if(status)status.textContent=message;
  else notify(message);
}
function itemView(run,item,message=''){
  inspected=item;
  const id=item.uid,bag=run.bag.includes(item),reason=turnLimit(item);
  const canUse=consumable(item)&&healAmount(run,item);
  const amount=price(item,run.market);
  const dims=footprint(item).join('×');
  modal(item.name,`<div class="inspectItem ${item.vertical?'upright':''}">
    ${sprite(item)}<div><small>${item.category||'补给'}　·　${dims}　·　${bag?'背包':'现场'}</small>
    <strong>${item.quality||'随身补给'}</strong>
    <span>${item.supply?'补给品 · 撤离后回仓':'盲卖 '+fmt(amount)+'　·　每格 '+fmt(Math.round(amount/effSize(item)))}</span></div></div>
    <p class="itemHint" role="status">${message||reason||'按 R 立即旋转，或选择格位手动放置'}</p>
    <div class="actions itemMenu">
    ${!bag?button('take:'+id,'装入背包','primary'):''}
    ${button('move:'+id,'移动','',item.fixed)}
    ${button('rotate:'+id,icon('spin')+'旋转','',!!reason)}
    ${bag?button('pin:'+id,item.fixed?'取消固定':'固定'):''}
    ${bag&&canUse?button('use:'+id,'使用 · +'+canUse+' 生命','green'):''}
    ${canReturn(run,item)?button('back:'+id,'放回现场','green'):''}
    ${bag?button('drop:'+id,'丢弃','danger',item.fixed):''}</div>`);
}

function place(run,item,pos,vertical) {
  const plan=proposal(run,item,pos,vertical);
  if(!plan)return false;
  const pickup=run.field.includes(item);
  if (pickup) {
    run.field.splice(run.field.indexOf(item),1);
    item.foundAt=run.turn;
    run.bag.push(item);
    delete run.undo;
  } else {
    run.undo=layout(run);
    if(plan.swap)plan.swap.pos=item.pos;
  }
  Object.assign(item,{pos,vertical});
  hands.remember(item.uid);
  return true;
}
function movingView(run,warning='') {
  const copy={...run,bag:run.bag.filter(i=>i.uid!==moving.uid)};
  const can=Array.from({length:capacity(run)},(_,p)=>fits(run,moving,p,rotated));
  modal('放置'+moving.name,`<div class="placing">
    <div class="moveHead ${rotated?'upright':''}">${sprite(moving)}<strong>${footprint(moving,rotated).join('×')}</strong>
    ${turnLimit(moving)?'':button('turn',icon('spin')+'旋转 R')}</div>
    <p class="itemHint" role="status">${warning||(can.some(Boolean)?'点击高亮格作为物品左上角':'当前方向放不下，请旋转或先整理背包')}</p>
    ${board(copy)}</div>`);
  for(const b of dialog.querySelectorAll('.slot')){
    if(!b.classList.contains('empty'))b.disabled=true;
    else b.classList.toggle('valid',can[Number(b.dataset.do.split(':')[1])]);
  }
}
function commit(action,id,pos,vertical){
  const r=state.run;
  transaction(()=>{
    if(busy||r!==state.run||r.phase!=='field')return;
    if(dialog.open&&!(action==='flip'&&dialog.dataset.item===id))return;
    if(action!=='place')return act(action,id);
    const item=[...r.field,...r.bag].find(i=>i.uid===id);
    if(!item||!place(r,item,pos,vertical))return notify('位置冲突，已保留原位');
    save();render('place');beep(840);
  });
}
hands=packing({main,dialog,run:()=>state.run,commit,notify});
shortcuts(dialog,notify);
document.addEventListener('keydown',e=>{
  if(!dialog.open||e.isComposing||e.repeat||e.ctrlKey||e.altKey||e.metaKey||
    e.key.toLowerCase()!=='r'||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(dialog.dataset.item){
    e.preventDefault();commit('flip',dialog.dataset.item);
  }else if(dialog.querySelector('.placing')){
    e.preventDefault();
    if(turnLimit(moving))return feedback(turnLimit(moving));
    rotated=!rotated;movingView(state.run);
  }
});

function download(data,name) {
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download=name+'.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}

let pendingSave;
function importSave(){
  const picker=document.createElement('input');
  picker.type='file';
  picker.accept='.json';
  picker.onchange=async()=>{
    try {
      const raw=await picker.files[0].text();
      proposeSave(raw);
    } catch { modal('无法恢复','<p>文件无效或不兼容，请使用完整存档。</p>') }
  };
  picker.click();
}
function proposeSave(raw) {
      if(!raw || raw.length>8000000) throw Error();
      const data=JSON.parse(raw,(key,val)=>{
        if (['__proto__','constructor','prototype'].includes(key)) throw Error();
        if (key==='note' && typeof val!=='string') throw Error();
        if (key!=='note' && typeof val==='string' && /[<>"&]/.test(val)) throw Error();
        return val;
      });
      if (!Number.isFinite(data.cash) || !Array.isArray(data.history) || !Array.isArray(data.collection) ||
          !['summary','field','market','enemy'].includes(data.run.phase)) throw Error();
      const candidate=migrate(data);
      marketPage(candidate);
      home(candidate,0,'');
      field(candidate.run,candidate.wanted);
      if (candidate.run.phase==='market') market(candidate.run);
      pendingSave=candidate;
      modal('恢复存档',`<p>此存档有 ${data.cash} 金币、${data.stock.length} 件库存。恢复将替换当前进度，并保留替换前的备份。</p>${button('accept','确认恢复','primary')}`);
}

function tradeAction(action,id) {
  const book=state.book;
  let message='';
  if(action!=='execute') view.confirm=action==='review';
  switch(action) {
    case 'market': view.id=null;view.filter=0;view.selected.clear();break;
    case 'filter':view.filter=Number(id);break;
    case 'ticker':view.id=id;view.selected.clear();break;
    case 'days':view.days=Number(id);break;
    case 'palette':book.green=!book.green;break;
    case 'watch':
      if(book.watch.includes(view.id)) book.watch=book.watch.filter(i=>i!==view.id);
      else book.watch.push(view.id);
      break;
    case 'target-price': {
      const target=Number(dialog.querySelector('input[type=number]').value);
      if (!Number.isInteger(target)||target<1) return;
      book.targets[view.id]=target;
      break;
    }
    case 'clear-price': delete book.targets[view.id];break;
    case 'pick':
      if(view.selected.has(id)) view.selected.delete(id);
      else view.selected.add(id);
      break;
    case 'portion': {
      const ids=state.stock.filter(i=>!i.locked&&!i.supply&&i.defId===view.id).map(i=>i.uid);
      view.selected=new Set(id==='half'?ids.slice(0,Math.ceil(ids.length/2)):ids);
      break;
    }
    case 'execute': {
      if(!view.confirm || state.run.practice) return;
      const sold=state.stock.filter(i=>i.defId===view.id&&view.selected.has(i.uid));
      const earned=sellStock(state,sold);
      if(!earned) return;
      message='成交 '+sold.length+' 件 · 金币 +'+earned;
      view.confirm=false; view.id=null; view.selected.clear();
      break;
    }
  }
  const offset=dialog.open?dialog.scrollTop:0;
  if(['palette','watch','target-price','clear-price','execute'].includes(action)){
    save();render();
  }
  modal('雾港交易所',marketPage(state,message));
  dialog.scrollTop=['ticker','market','execute'].includes(action)?0:offset;
  const range=dialog.querySelector('input[type=range]');
  if(range) range.oninput=()=>{
    const point=book.points.slice(-view.days)[range.value];
    dialog.querySelector('output').textContent='第 '+point.period+' 期 · '+quote(byId(view.id),point);
  };
}

document.addEventListener('visibilitychange',()=>{
  document.body.classList.toggle('paused',document.hidden);
  if (document.hidden) audio?.suspend();
  else if(state.sound) audio?.resume();
});
