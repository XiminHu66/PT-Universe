import {ITEM_DEFS} from './engine.js?v=11';
import {ranks,tier,ports} from './routes.js?v=11';
import {tasks,scrapTable} from './journal.js?v=11';
import {button,sprite} from './ui.js?v=11';

const parts={metal:'金属',chip:'电子件',cloth:'织物',drug:'医疗材料'};
const uses={'stable-part':'背包扩容','servo-motor':'医疗、背包、终端','power-cell':'护盾电容','med-kit':'恢复 50 生命','circuit-board':'行情终端'};
export function guide(s,filter){
 const all=Object.values(s.journal);
 const count=k=>all.filter(i=>i[k]!=null).length;
 const quest=tasks[s.quest];
 const cards=ITEM_DEFS.map(d=>{
   const a=s.journal[d.id]||{};
   if(filter==='new'&&a.known!=null||filter==='stock'&&!s.stock.some(i=>!i.supply&&i.defId===d.id))return '';
   const part=scrapTable[d.id];
   const where=d.id==='core'?'封锁区 · 主机专属':ports.filter(p=>p[1].includes(d.category)).map(p=>p[0]).join('、');
   const steps=['seen','home','known'].map((k,i)=>'<span class="'+(a[k]!=null?'done':'')+'">'+['发现','带回','鉴定'][i]+(a[k]!=null?' ✓':'')+'</span>');
   return `<div class="entry rank${tier(d)}">
     <div>${sprite({defId:d.id})}<strong>${d.name}</strong> <span class="grade">${ranks[tier(d)]}</span></div>
     <small>${d.size===4?'2×2':d.size+'×1'} · ${where||'全区'}<br>${uses[d.id]||'交易'}${part?' · 拆解 '+parts[part[0]]+' ×'+part[1]:''}</small>
     <div>${steps.join(' ')}　最高 ${a.high||'—'}</div>
     ${a.seen!=null?`<small>初见 ${a.seen} 期　首带 ${a.home??'—'}　首鉴 ${a.known??'—'}</small>`:''}</div>`;
 }).join('');
 return `<strong>${quest?'任务 '+(s.quest+1)+' / 4　'+quest[0]+'　+'+quest[2]:'四项任务完成 · 已佩戴金色港徽'}</strong>
  <p>${quest?.[1]||'继续探索，集齐全套鉴定记录。'} 每局最多完成一项。试算不计入进度。</p>
  <div class="actions">${button('guide:all','发现 '+count('seen')+'/30',filter==='all'?'primary':'')}${button('guide:new','未鉴定 '+(30-count('known')),filter==='new'?'primary':'')}${button('guide:stock','仓库持有',filter==='stock'?'primary':'')}</div>
  <p>带回 ${count('home')}　鉴定 ${count('known')} · 品相只提供线索，不能保证成交价。</p>
  <div class="atlas">${cards||'这个分类暂时没有物品。'}</div>`;
}
