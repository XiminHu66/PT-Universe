import { ITEM_DEFS, fmt } from './engine.js';
import { button, art, sprite } from './ui.js?v=6';

const materials={cloth:'织物',metal:'金属',chip:'电子件',drug:'医疗材料'};
const icons={cloth:3,metal:4,chip:5,drug:6};
export const salvage={
  'ration-case':['cloth',4], 'stable-part':['metal',1], 'drone-frame':['metal',4],
  'circuit-board':['chip',2], 'cipher-module':['chip',3], 'med-kit':['drug',2]
};
const stations=['工作台','医务角','货架','防护区','行情终端'];
const recipes={
  bench:{station:0,name:'二级工作台',cash:1800,cost:{metal:2,chip:1},need:s=>!s.bench},
  clinic:{station:1,name:'启用医务角',cash:800,cost:{cloth:2,drug:1},need:s=>!s.clinic},
  care:{station:1,name:'强化治疗 · 绷带 +5',cash:2500,cost:{drug:2,'servo-motor':1},need:s=>s.clinic===1},
  shelf:{station:2,name:'预留方案 · 标记三类缺料',cash:1200,cost:{metal:3},need:s=>!s.shelf},
  terminal:{station:4,name:'高级终端 · 目标价提醒',cash:1600,cost:{'circuit-board':1,'servo-motor':1},need:s=>!s.terminal},
  modular:{station:3,name:'模块背包 · 两个药袋',cash:4800,cost:{'servo-motor':2,cloth:4},need:s=>s.pack===1,requires:'bench'},
  wrap:{station:1,name:'绷带',cash:20,cost:{cloth:1},size:1},
  'med-kit':{station:1,name:'急救包',cash:50,cost:{cloth:1,drug:1},size:1,requires:'clinic'},
  capacitor:{station:0,name:'护盾电容',cash:60,cost:{'power-cell':1,chip:1},size:1},
  jammer:{station:0,name:'干扰器',cash:80,cost:{chip:2,metal:1},size:2,requires:'bench'}
};
export const facilities=s=>[s.bench?2:1,s.clinic||0,s.shelf||0,s.level,s.terminal||0];
const stockOf=(state,id)=>state.stock.filter(i=>i.defId===id&&!i.supply&&!i.locked);
const available=(state,id)=>materials[id]?state.materials[id]||0:stockOf(state,id).length;
const title=id=>materials[id]||ITEM_DEFS.find(d=>d.id===id).name;
function canMake(state,rec) {
  return (!rec.need||rec.need(state)) && (!rec.requires||state[rec.requires]) &&
    state.cash>=rec.cash && Object.entries(rec.cost).every(([id,n])=>available(state,id)>=n);
}

export function make(state,id) {
  const rec=recipes[id];
  if (!rec || !canMake(state,rec)) return;
  for (const [part,n] of Object.entries(rec.cost)) {
    if (materials[part]) state.materials[part]-=n;
    else {
      const used=stockOf(state,part).slice(0,n);
      state.stock=state.stock.filter(i=>!used.includes(i));
    }
  }
  state.cash-=rec.cash;
  if (rec.size) state.stock.unshift({
    uid:crypto.randomUUID(),defId:id,name:rec.name,size:rec.size,category:'自制',
    sizeDiscount:0,supply:true,quality:'自用补给'
  });
  else if (id==='modular') state.pack=2;
  else if (id==='care') state.clinic=2;
  else state[id]=1;
  return rec.name+(rec.size?'已入库':'已升级');
}

export function breakdown(state,i) {
  if (!state.stock.includes(i)||i.supply||i.locked||!salvage[i.defId]) return;
  const [part,n]=salvage[i.defId];
  state.stock.splice(state.stock.indexOf(i),1);
  state.materials[part]=(state.materials[part]||0)+n;
  return title(part)+' +'+n;
}

export function upgradeButtons(s) {
  return `${s.pack?'':button('expand','加固背包 · 2,400 + 紧固零件 ×2','',s.cash<2400||stockOf(s,'stable-part').length<2)}
    ${s.level<3?button('upgrade','护甲 Lv.'+(s.level+1)+' · '+fmt(1500*(s.level+1)),'',s.cash<1500*(s.level+1)):'护甲已满级'}`;
}

export function home(state,station,report) {
  const levels=facilities(state);
  const recipesHere=Object.entries(recipes).filter(([,rec])=>rec.station===station&&(!rec.need||rec.need(state)));
  const scrap=state.stock.filter(i=>!i.supply && salvage[i.defId]);
  return `<div class="baseArt"><div>${stations.map((label,i)=>button('room:'+i,label+' Lv.'+levels[i],station===i?'primary':'')).join('')}</div></div>
   <div class="materials">${Object.keys(materials).map(id=>`<span>${art(icons[id])}${title(id)} <b>${available(state,id)}</b></span>`).join('')}<b>${fmt(state.cash)} 金币</b></div>
   <h3>${stations[station]}　<small class="result" role="status">${report}</small></h3>
   ${station===3?`<p>当前背包 ${['3×2','4×2','4×2 + 两个药袋'][state.pack]} · 护甲减伤 ${state.level*5}，升级下局生效</p><div class="actions">${upgradeButtons(state)}</div>`:''}
   ${station===4?button('market','查看行情','green'):''}
   ${station===1?`<p>绷带恢复 ${state.clinic===2?30:25}，急救包恢复 50。治疗升级下局生效。</p>`:''}
   ${station===2?`<p>仓库中锁定的物品会跳过拆解、设施扣料和批量卖出。${state.shelf?'选三种需求，在搜索时高亮。':''}</p>
     ${state.shelf?ITEM_DEFS.map(d=>button('want:'+d.id,d.name,state.wanted.includes(d.id)?'green':'')).join(' '):''}${button('stock','进入仓库')}`:''}
   ${recipesHere.map(([id,rec])=>{
      const cost=Object.entries(rec.cost).map(([k,n])=>title(k)+' '+available(state,k)+'/'+n).join(' · ');
      const need=rec.requires&&!state[rec.requires]?(rec.requires==='bench'?'需二级工作台':'需医务角'):'';
      return `<div class="item">${rec.size?sprite({supply:true,defId:id}):art(7)}<div><strong>${rec.name}</strong>
        <small>${cost}　${need}</small></div><div class="actions">${button('make:'+id,(rec.size?'制作 ':'升级 ')+fmt(rec.cash),'green',!canMake(state,rec))}</div></div>`;
   }).join('')}
   ${station===0?`<h3>拆解台</h3><p>口粮 → 织物 · 零件、机架 → 金属 · 电路板、模块 → 电子件 · 野外急救包 → 医疗材料</p>
     ${scrap.map(i=>{
       const [part,n]=salvage[i.defId];
       return `<div class="item">${sprite(i)}<div>${i.name}<small>${title(part)} ×${n}</small></div><div class="actions">${button('scrap:'+i.uid,i.locked?'已锁定':'拆解','',i.locked)}</div></div>`;
     }).join('')||'<small>撤离时留仓，回来即可拆解。</small>'}`:''}`;
}
