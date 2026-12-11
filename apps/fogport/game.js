import { BAG_SLOTS, ITEM_DEFS, effSize, fmt } from './engine.js';
import { slots, start, search, tactic, extract, fight, trade, finish, sites } from './run.js';
import { header, icon, button, sprite, line, field, tradeLine, ledger, feeLabel } from './ui.js';

const key = 'pt.fogport.v1';
const dialog = document.querySelector('dialog');
const main = document.querySelector('main');
const toast = document.querySelector('#toast');
let state = { cash:0, stock:[], history:[], collection:[], level:0, sound:true, run:start(162,'A',0) };
let snapshot;
let transient = false;
let toastTimer;
let audio;
let exchanging;
let removed;
let busy = false;

function notify(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>toast.classList.remove('show'),2200);
}
function beep(hz = 520) {
  if (!state.sound || !window.AudioContext) return;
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
    snapshot = JSON.stringify(state);
    localStorage.setItem(key,snapshot);
  } catch { transient = true; }
}

function modal(title, body, locked=false) {
  dialog.innerHTML = `<h2 id="modal-title">${title}${locked?'':`<button data-do="close" aria-label="关闭">${icon('close')}</button>`}</h2>${body}`;
  dialog.dataset.locked = String(locked);
  if (!dialog.open) dialog.showModal();
}
dialog.oncancel = event => {
  if (dialog.dataset.locked === 'true') event.preventDefault();
};
dialog.onclick = event => {
  if (event.target === dialog && dialog.dataset.locked !== 'true') dialog.close();
};

function encounter(run) {
  const dmg = run.damage;
  modal('遭遇巡逻机',`<div class="enemy">${sprite(14)}</div>
    <p>生命 ${run.hp} / 100　·　击败后带回赏金 +${run.turn*50}</p>
    <p>交战自动进行。生命归零会丢失本局物资和赏金。</p>
    <div class="options">
    ${button('fight',`直接交战　−${dmg} 生命${dmg>=run.hp?'（致命）':''}`,'primary')}
    ${button('shield',run.shield?`护盾交战　−${Math.max(0,dmg-40)} 生命${dmg-40>=run.hp?'（致命）':''}`:'护盾已消耗','green',!run.shield)}
    ${button('escape','紧急撤离'+(run.bag.length?' · 丢弃'+run.bag.at(-1).name:''))}</div>`,true);
}

function market(run) {
  return `<section class="sheet"><h1>撤离成功</h1><p>${run.outcome}　·　第 ${run.turn} 轮　·　${feeLabel(run.version)}</p>
    ${run.lost?`<p>紧急撤离时丢失了${run.lost}。</p>`:''}
    <p>鉴定后可按真价出售，费用按真价扣除。盲卖按估值中点的 65% 收购。留仓物品可在仓库处理。</p>
    ${run.bag.map(item=>tradeLine(item)).join('')}
    ${ledger(run)}
    <div class="end">${button('keep','剩余全部留仓')}${button('liquidate','全部鉴定并出售','primary')}</div>
    </section>`;
}

function summary(run) {
  const opposite = run.version==='A'?'B':'A';
  return `<section class="sheet"><h1>${run.outcome}</h1>
    <p>${sites[run.turn-1]}　·　第 ${run.turn} 轮　·　${feeLabel(run.version)}　·　种子 ${run.seed}</p>
    ${ledger(run)}
    ${run.lost?`<p>丢失　${run.lost}</p>`:''}
    ${run.sold.length?`<p>卖出　${run.sold.map(item=>item.name+' +'+item.price).join('、')}</p>`:''}
    ${run.stored.length?`<p>留仓　${run.stored.join('、')}</p>`:''}
    <label>行动笔记<input maxlength="100" placeholder="这局最纠结的决定是什么？"></label>
    <div class="end">${button('replay','同种子重玩 · '+feeLabel(opposite))}
    ${button('new','开始新局','primary')}</div></section>`;
}

function render() {
  const run = state.run;
  if (dialog.open) dialog.close();
  document.querySelector('header').innerHTML = header(state);
  const page = run.phase==='market'?market(run):run.phase==='summary'?summary(run):field(run);
  main.innerHTML = page + `<footer>${transient?'浏览器存储不可用 · 仅本页有效':'本地自动存档'}　·　${feeLabel(run.version)}　·　种子 ${run.seed}</footer>`;
  if (run.phase === 'summary') main.querySelector('input').value = state.history[0].note || '';
  if (run.phase === 'enemy') encounter(run);
  else if (run.choices && run.phase==='field') {
    modal('选择一张战术卡',`<p>本局可使用一次，选择后在行动栏使用。</p><div class="options">
      ${run.choices.map(card=>button('choose:'+card.id,card.name+'<small>'+card.desc+'</small>')).join('')}</div>`,true);
  }
}
function stock() {
  const price = 1500*(state.level+1);
  modal('仓库',`<p>余额 ${fmt(state.cash)}　·　已鉴定 ${state.collection.length} / ${ITEM_DEFS.length} 种</p>
    <div class="upgrade">护甲 Lv.${state.level} · 下局起每场减伤 ${state.level*5}
    ${state.level<3?button('upgrade','升级 +5　'+fmt(price),'',state.cash<price):'已满级'}</div>
    <p>留仓物资 · ${state.stock.length} 件　鉴定费按带回时的档位收取。</p>
    ${state.stock.map(item=>tradeLine(item,true)).join('')||'<p>撤离后选择「留仓」，就可以在这里鉴定或出售。</p>'}`);
}
function history() {
  modal('最近十局',state.history.map((entry,i)=>`<div class="record">
    <strong>${entry.outcome} · ${fmt(entry.profit)}</strong>
    <small>第 ${entry.turn} 轮　${entry.version} 档　盲卖 ${entry.blind} 件　种子 ${entry.seed}</small><p id="note${i}"></p></div>`).join('')||'<p>完成一局后可查看撤离记录。</p>');
  state.history.forEach((entry,i)=>document.querySelector('#note'+i).textContent=entry.note||'');
}
function help() {
  modal('雾港行动指南',`<p><b>搜</b>　每局最多探索六站，每站发现三件物资。点击装入背包，六格满了可以替换。品质描述仅作线索，真价要撤离后才知道。</p>
    <p><b>打</b>　搜索前查看遇敌率。交战自动结算，每局一次护盾抵消 40 点伤害。紧急撤离会丢弃最后装入的物品。第三站可选一张战术卡。</p>
    <p><b>撤</b>　随时带着背包和赏金离开。第六站整理完背包后点击撤离。生命归零则本局收益清零。</p>
    <p><b>估</b>　盲卖立即拿到报价，鉴定按真价收费，也可以把物资留到下局。仓库里可以升级护甲。鉴定费允许从未来收益抵扣。</p>
    <p>首局使用教学种子 162。结算后可选择新局，或以相同护甲、相同种子重玩另一档费率。战术卡和操作相同时掉落一致。</p>`);
}

function exchange(run) {
  const remaining = BAG_SLOTS - slots(run.bag.filter(item=>!removed.has(item.uid))) - effSize(exchanging);
  modal('替换背包物品',`<p>装入${exchanging.name}需要 ${effSize(exchanging)} 格。选择要丢弃的物品。</p>
    ${run.bag.map(item=>line(item,button('toggle:'+item.uid,removed.has(item.uid)?'取消丢弃':'选择丢弃',removed.has(item.uid)?'danger':''))).join('')}
    <div class="end">${button('swap',remaining<0?'还缺 '+(-remaining)+' 格':'确认替换 · 剩余 '+remaining+' 格','primary',remaining<0)}</div>`);
}
function pickup(run,item) {
  run.bag.push(item);
  run.field.splice(run.field.indexOf(item),1);
  notify(item.name+' 已装入背包');
}
function chooseTarget(run) {
  const targets = [...run.bag,...run.field].filter(item=>run.card.id==='narrow'||effSize(item)>1);
  modal(run.card.name,targets.map(item=>line(item,button('target:'+item.uid,run.bag.includes(item)?'对背包使用':'对现场使用'))).join('')||'<p>暂无占两格以上的物品，稍后再用。</p>');
}

function act(action,id) {
  const run = state.run;
  const item = [...run.bag,...run.field].find(item=>item.uid===id);
  switch (action) {
    case 'help': return help();
    case 'history': return history();
    case 'stock': return stock();
    case 'close': return dialog.close();
    case 'field': return window.scrollTo({top:0,behavior:'smooth'});
    case 'sound': state.sound=!state.sound; break;
    case 'next': search(run); break;
    case 'take':
      if (effSize(item)+slots(run.bag)>BAG_SLOTS) {
        exchanging = item;
        removed = new Set();
        return exchange(run);
      }
      pickup(run,item);
      break;
    case 'toggle':
      if (removed.has(id)) removed.delete(id);
      else removed.add(id);
      return exchange(run);
    case 'swap':
      run.bag = run.bag.filter(entry=>!removed.has(entry.uid));
      pickup(run,exchanging);
      break;
    case 'view': return modal('背包物品',line(item,button('drop:'+id,'丢弃','danger'))+`<p>${item.quality} · 丢弃后无法找回。</p>`);
    case 'drop': run.bag.splice(run.bag.indexOf(item),1); break;
    case 'choose': run.card=run.choices.find(card=>card.id===id); delete run.choices; break;
    case 'card':
      if (['compact','narrow'].includes(run.card.id)) return chooseTarget(run);
      tactic(run);
      break;
    case 'target': tactic(run,item); notify('战术卡已生效'); break;
    case 'fight': case 'shield': {
      const before = run.hp;
      fight(run,action==='shield');
      busy = true;
      dialog.querySelector('.options').innerHTML = '<h3>自动交战中…</h3>';
      dialog.querySelector('.enemy').classList.add('clash');
      setTimeout(()=>{
        busy = false;
        if (state.run !== run) return;
        if (run.hp) notify(`击败巡逻机　生命 −${before-run.hp}　赏金 +${run.turn*50}`);
        render();
      },950);
      break;
    }
    case 'escape': extract(run,true); break;
    case 'leave':
      if (!run.bag.length && run.field.length) return modal('空包撤离？','<p>现场物资将全部丢失。</p>'+button('empty','确认撤离','primary'));
      extract(run); break;
    case 'empty': extract(run); break;
    case 'upgrade':
      if (state.level<3 && state.cash>=1500*(state.level+1)) {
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
        if (action==='liquidate' && !entry.known) trade(state,false,'identify',entry);
        trade(state,false,action==='keep'?'store':'sell',entry);
      }
      break;
    case 'replay': state.run=start(run.seed,run.version==='A'?'B':'A',run.level); break;
    case 'new': return modal('选择鉴定费率',`<div class="options">${['A','B'].map(v=>button('start:'+v,feeLabel(v),v==='A'?'primary':'')).join('')}</div>`);
    case 'start': state.run=start(crypto.getRandomValues(new Uint32Array(1))[0],id,state.level); break;
    default: return;
  }
  if (state.run === run && ['summary','market'].includes(run.phase) && !run.bag.length) finish(state);
  save();
  if (!busy) render();
  if (action.startsWith('stock-') || action==='upgrade') stock();
  if (['start','replay','leave','empty','escape'].includes(action)) window.scrollTo(0,0);
}

function sync() {
  if (transient) return false;
  const current = localStorage.getItem(key);
  if (!current || current === snapshot) return false;
  state = JSON.parse(current);
  snapshot = current;
  render();
  return true;
}
try {
  if (!sync()) save();
} catch { transient = true; }
render();
window.addEventListener('storage',event=>{if(event.key===key) sync()});
main.oninput = event => {
  if (event.target.matches('input') && !sync()) {
    state.history[0].note = event.target.value;
    save();
  }
};
document.addEventListener('click',event=>{
  const target = event.target.closest('[data-do]');
  if (!target || busy || sync()) return;
  const [action,id] = target.dataset.do.split(':');
  act(action,id);
  beep(['shield','fight'].includes(action)?95:action==='take'?840:440);
});
