import {stamp} from './journal.js?v=11';
import { ITEM_DEFS, mulberry32 } from './engine.js?v=11';

export const byId=id=>ITEM_DEFS.find(d=>d.id===id);
const events=[
  ['能源','电网检修',1],['医疗','救援船靠港',-1],['收藏','收藏商到访',1],
  ['电子','通信站扩建',1],['零件','配件到货',-1],['仪器','检测站招标',1],
  ['补给','远航备货',1],['情报','海关悬赏',1],['样本','实验室停工',-1]
];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export const indexOf=(book,id)=>book?.prices[id]??100;
export const basePrice=item=>item.known?item.trueValue:(item.estLow+item.estHigh)*0.325;
export const atPrice=(item,index)=>item.supply?0:Math.round(basePrice(item)*index/100);
export const price=(item,book)=>atPrice(item,indexOf(book,item.defId));
export const quote=(item,book)=>Math.round(item.anchor*indexOf(book,item.id)/100);

export function newBook(seed) {
  const prices=Object.fromEntries(ITEM_DEFS.map(d=>[d.id,100]));
  return {seed,period:0,prices,points:[{period:0,prices}],events:[],watch:[],targets:{},alerts:[],trades:[],income:0};
}

export function closeBook(book) {
  const random=mulberry32(book.seed ^ Math.imul(book.period+1,2654435761));
  const move=range=>(random()*2-1)*range;
  const common=move(0.01);
  const changes={};
  const active=book.events.filter(e=>e.remaining>1).map(e=>({...e,remaining:e.remaining-1}));
  if (active.length<2 && random()<0.2) {
    const [category,name,sign]=events[Math.floor(random()*events.length)];
    if(!active.some(e=>e.category===category)) active.push({
      category,name,remaining:1+Math.floor(random()*3),points:sign*(4+Math.floor(random()*5))
    });
  }
  const prices={};
  book.alerts=[];
  for(const d of ITEM_DEFS) {
    changes[d.category] ??= move(0.02);
    const event=active.find(e=>e.category===d.category);
    const old=indexOf(book,d.id);
    const volatility=d.spread<=0.25?0.02:d.spread>=0.8?0.09:0.05;
    const delta=common+changes[d.category]+move(volatility)+(event?.points||0)/100+0.08*(100-old)/100;
    const next=Math.round(clamp(old*(1+clamp(delta,-0.15,0.15)),60,180)*100)/100;
    prices[d.id]=next;
    const target=book.targets[d.id];
    const from=quote(d,book);
    const to=Math.round(d.anchor*next/100);
    if (target && ((from<target && to>=target)||(from>target && to<=target))) {
      book.alerts.push(d.name+(to>from?' 上穿 ':' 下穿 ')+target);
    }
  }
  book.prices=prices;
  book.events=active;
  book.period++;
  book.points.push({period:book.period,prices});
  book.points=book.points.slice(-60);
}

export function sellStock(state,items) {
  const book=state.book;
  if (state.run.practice||!items.length || new Set(items).size!==items.length ||
      items.some(i=>i.supply||i.locked||!state.stock.includes(i))) return;
  const sold=new Set(items);
  let income=0;
  for (const item of items) {
    const payout=price(item,book);
    stamp(state,item,'home',payout);
    income+=payout;
    book.trades.unshift({name:item.name,id:item.defId,period:book.period,entry:item.entry??0,
      reference:quote(byId(item.defId),book),amount:payout,diff:payout-atPrice(item,item.entryIndex??100)});
  }
  book.trades.length=Math.min(80,book.trades.length);
  state.cash+=income;
  book.income+=income;
  state.stock=state.stock.filter(i=>!sold.has(i));
  return income;
}
