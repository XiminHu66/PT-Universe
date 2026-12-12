import {ports} from './routes.js?v=13';
import { ITEM_DEFS,fmt } from './engine.js?v=13';
import { price,atPrice,quote,byId } from './economy.js?v=13';
import { button,sprite } from './ui.js?v=13';

const filters=['全部','自选','持有','涨幅','跌幅','成交'];
export const view={filter:0,id:null,days:10,selected:new Set(),confirm:false};
const delta=(book,d)=>{
  const old=quote(d,book.points.at(-2)??book);
  return 100*(quote(d,book)/old-1);
};
const trend=(n)=>`<span class="${n>0?'up':n<0?'down':''}">${n>0?'+':''}${n.toFixed(2)}%</span>`;
const holdings=(state,id)=>state.stock.filter(i=>!i.supply&&i.defId===id);

function chart(book,d,small=false,items=[]) {
  const all=book.points.map(point=>quote(d,point));
  const prices=all.slice(-(small?10:view.days));
  const start=all.length-prices.length;
  const series=small?prices:all.slice(Math.max(0,start-9));
  const low=Math.min(...series),high=Math.max(...series);
  const x=i=>prices.length===1?150:5+290*i/(prices.length-1);
  const y=p=>high===low?50:88-76*(p-low)/(high-low);
  const line=(length,color)=>{
    const coords=[];
    for(let i=0;i<prices.length;i++){
      const stop=i+start+1;
      if(stop<length)continue;
      const p=all.slice(stop-length,stop).reduce((a,b)=>a+b,0)/length;
      coords.push(x(i)+','+Math.min(96,Math.max(4,y(p))));
    }
    return `<polyline points="${coords.join(' ')}" stroke="${color}" stroke-width="${small?6:length===1?2:1}" fill="none"/>`;
  };
  const dots=prices.map((p,i)=>{
    const t=book.points[start+i].period;
    const sold=book.trades.some(tr=>tr.id===d.id && tr.period===t);
    const entry=!small&&(items.some(i=>i.entry===t)||book.trades.some(tr=>tr.id===d.id&&tr.entry===t));
    const mark=entry?`<circle cx="${x(i)}" cy="${y(p)}" r="5" stroke="#6df3c9" stroke-width="1.5" fill="none"><title>第 ${t} 期入仓</title></circle>`:'';
    return mark+`<circle cx="${x(i)}" cy="${y(p)}" fill="${sold?'#ffb349':'#78dbff'}" r="${small?5:sold?4:2.5}"><title>第 ${t} 期 · ${p}${sold?' · 已卖出':''}</title></circle>`;
  }).join('');
  return `<svg class="plot" viewBox="0 0 300 100" aria-label="参考价 ${prices.join('，')}">
    ${line(1,'#78dbff')}${small?'':line(5,'#ffbc52')+line(10,'#ce9aff')}${dots}</svg>`;
}

function details(state,d) {
  const book=state.book;
  const items=holdings(state,d.id);
  const selected=items.filter(i=>view.selected.has(i.uid)&&!i.locked);
  const income=selected.reduce((n,i)=>n+price(i,book),0);
  const dif=selected.reduce((n,i)=>n+price(i,book)-atPrice(i,i.entryIndex??100),0);
  const quotes=book.points.slice(-view.days).map(p=>quote(d,p));
  const trade=state.run.practice?'试算中暂停交易':`
    ${items.length?`<div class="actions">${button('portion:half','先卖一半')}${button('portion:all','全部可售')}</div>`:'<p>撤离时选择留仓，便可在这里分批出售。</p>'}
    ${items.map(i=>`<div class="item">${sprite(i)}<div>${i.known?'已鉴定':'盲卖'} · ${price(i,book)}
      <small>${i.quality} · 第 ${i.entry??0} 期入仓 · 等待差额 ${price(i,book)-atPrice(i,i.entryIndex??100)}</small></div>
      <div class="actions">${button('pick:'+i.uid,i.locked?'已锁定':view.selected.has(i.uid)?'已选 ✓':'选择',view.selected.has(i.uid)?'green':'',i.locked)}</div></div>`).join('')}
    ${selected.length?`<div class="end">共 ${selected.length} 件 · 剩 ${items.length-selected.length} 件 · 等待差额 ${dif}
      ${button(view.confirm?'execute':'review',(view.confirm?'确认到账 ':'卖出预览 ')+income,'primary')}</div>`:''}`;
  return `<div class="actions">${button('market','‹ 行情')}${button('watch',book.watch.includes(d.id)?'★ 已自选':'☆ 加自选','green',state.run.practice)}
    ${[5,10,30].map(n=>button('days:'+n,n+' 局',view.days===n?'primary':'')).join('')}</div>
    <div class="item">${sprite(d.id===undefined?0:{defId:d.id})}<strong>${d.name}</strong> <b>${quote(d,book)}</b> ${trend(delta(book,d))}</div>
    <small>${d.id==='core'?'封锁区 · 主机专属':'常见于 '+ports.filter(p=>p[1].includes(d.category)).map(p=>p[0]).join('、')}　·　持有 ${items.length} 件</small>
    <div class="graph">${chart(book,d,false,items)}
     <small>${quotes.length} 期 · 低 ${Math.min(...quotes)}　高 ${Math.max(...quotes)}　蓝线 参考价　<b>MA5</b>　<span style="color:#ce9aff">MA10</span>　绿圈 入仓　橙点 成交</small>
     <input type="range" min="0" max="${quotes.length-1}" value="${quotes.length-1}" aria-label="查看往期价格">
     <output>第 ${book.period} 期 · ${quotes.at(-1)}</output></div>
    ${state.terminal?`<div class="actions"><input aria-label="目标参考价" type="number" min="1" placeholder="目标参考价" value="${book.targets[d.id]??''}">${button('target-price','设提醒')}${button('clear-price','清除')}</div>`:'<small>升级藏身处行情终端可设置目标价提醒。</small>'}
    <p>${book.events.filter(e=>e.category===d.category).map(e=>e.name+' · '+(e.points>0?'+':'')+e.points+'% · 剩 '+e.remaining+' 期').join(' ')} 参考价按标准品计算，实际成交看品相。均线满周期显示。</p>${trade}`;
}

export function marketPage(state,message='') {
  const book=state.book;
  if (view.id) return details(state,byId(view.id));
  const owned=state.stock.filter(i=>!i.supply);
  const total=owned.reduce((n,i)=>n+price(i,book),0);
  const change=owned.reduce((n,i)=>n+price(i,book)-price(i,book.points.at(-2)??book),0);
  const locked=owned.filter(i=>i.locked).reduce((n,i)=>n+price(i,book),0);
  const defs=ITEM_DEFS.filter(d=>view.filter===1?book.watch.includes(d.id):view.filter===2?holdings(state,d.id).length:true);
  if([3,4].includes(view.filter)) defs.sort((a,b)=>(view.filter===3?1:-1)*(delta(book,b)-delta(book,a)));
  const trades=book.trades.map(t=>`<p>${t.name} · 第 ${t.entry} → ${t.period} 期　持有 ${t.period-t.entry} 局　成交 ${t.amount}　等待差额 ${t.diff}</p>`).join('');
  const rows=defs.map(d=>{
    const items=holdings(state,d.id);
    return button('ticker:'+d.id,`${sprite({defId:d.id})}<span>${book.watch.includes(d.id)?'★ ':''}${d.name}
       <small>${items.length?'持有 '+items.length+' · 估值 '+items.reduce((n,i)=>n+price(i,book),0):d.category}</small></span>
       ${chart(book,d,true)}<b>${quote(d,book)}</b>${trend(delta(book,d))}`,'ticker');
  }).join('');
  return `<div class="ledger"><span>第 ${book.period} 期<b>${fmt(state.cash)} 金币</b></span><span>库存估值<b>${fmt(total)}</b></span>
    <span>本期变化<b>${change>=0?'+':''}${change}</b></span><span>锁定<b>${locked}</b></span></div>
    <small>每局结算更新 · 参考价按标准品计算　${button('palette',book.green?'绿涨红跌':'红涨绿跌')}</small>
    <p class="result">${message} ${book.alerts.join(' · ')} ${book.events.map(e=>e.name+' · '+e.category+(e.points>0?'+':'')+e.points+'% × '+e.remaining+'期').join('　')}</p>
    <div class="actions">${filters.map((name,i)=>button('filter:'+i,name,view.filter===i?'primary':'')).join('')}</div>
    ${(view.filter===5?trades:rows)||'<p>暂无记录。点开商品可加入自选。</p>'}`;
}
