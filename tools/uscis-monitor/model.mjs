// Pure functions. Never store an arbitrary response, letter, name or URL.
export const fields = {
  formType:'表格', submissionDate:'递交日', updatedAt:'更新日期', updatedAtTimestamp:'后台更新时间',
  closed:'已关闭', actionRequired:'需要操作', ackedByAdjudicatorAndCms:'系统确认标记',
  jurisdiction:'管辖代码', jurisdictionDescription:'管辖说明', location:'位置',
  currentActionCode:'状态代码', currentActionCodeDate:'状态时间', statusTitle:'案件状态',
  events:'事件', notices:'通知', evidenceRequests:'补件记录'
};
const groups = {
  details:['submissionDate','updatedAt','updatedAtTimestamp','closed','actionRequired','ackedByAdjudicatorAndCms','events','notices','evidenceRequests'],
  status:['jurisdiction','jurisdictionDescription','currentActionCode','currentActionCodeDate','statusTitle'],
  location:['location']
};
const lists = {
  events:['eventId','eventCode','eventTimestamp','eventDateTime','createdAtTimestamp','createdAt','updatedAtTimestamp','updatedAt'],
  notices:['letterId','actionType','generationDate','appointmentDateTime'],
  evidenceRequests:['evidenceRequestId','letterId','actionType','generationDate','expirationDate','responseDate','responseCount','isRespondedTo','isClosed']
};
const bool = new Set(['closed','actionRequired','ackedByAdjudicatorAndCms','isRespondedTo','isClosed']);
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
function requireValue(ok,msg) { if (!ok) throw Error(msg); }
export function receipt(s) {
  const id = String(s || '').trim().replace(/[\s-]/g,'').toUpperCase();
  requireValue(/^[A-Z]{3}[0-9]{10}$/.test(id),'收据号应为 3 个字母加 10 位数字。');
  return id;
}
export function calendar(s) {
  requireValue(typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0,10) === s,'请检查日期，格式为 YYYY-MM-DD。');
  return s;
}
function value(k,x) {
  if (x === null) return null;
  if (bool.has(k)) {
    requireValue(typeof x === 'boolean','布尔字段格式错误：'+k);
    return x;
  }
  if (Object.hasOwn(lists,k)) {
    requireValue(Array.isArray(x) && x.length<=1000,'列表格式异常：'+k);
    return x.map(item=>{
      requireValue(isObject(item),'无法解析记录：'+k);
      const row = {};
      for(const key of lists[k]) if(Object.hasOwn(item,key)) row[key]=value(key,item[key]);
      requireValue(Object.keys(row).length>0 && (k!=='events'||row.eventCode),'缺少记录标识或事件代码。');
      return row;
    }).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  }
  if(k==='responseCount') {
    requireValue(Number.isInteger(x) && x>=0,'补件次数无效。');
    return x;
  }
  requireValue(typeof x==='string'||(k.endsWith('Id')&&Number.isSafeInteger(x)),'字段类型错误：'+k);
  const s=String(x).trim();
  requireValue(s.length<=400 && !/[\u0000-\u001F]/.test(s),'字段过长或包含控制字符。');
  if(s && /Date$|Timestamp$|DateTime$|^updatedAt$|^createdAt$/.test(k)) {
    calendar(s.slice(0,10));
    requireValue(Number.isFinite(Date.parse(s)),'时间格式错误：'+k);
  }
  return s || null;
}
export function normalize(raw) {
  requireValue(isObject(raw),'请导入 JSON 对象。');
  const data = Object.hasOwn(raw,'data') ? raw.data : raw;
  if(data===null) return null;
  requireValue(isObject(data) && !raw.error && !data.cmsFailure,'接口错误，未更改本地记录。');
  const id=receipt(data.receiptNumber);
  const patch={};
  const sources=[];
  if(data.formType!=null) patch.formType=value('formType',data.formType);
  for(const [group,keys] of Object.entries(groups)) {
    let count=0;
    for(const k of keys) if(Object.hasOwn(data,k) && data[k]!=null) {
      const v=value(k,data[k]);
      if(v!==null) { patch[k]=v; count++; }
    }
    if(count) sources.push(group);
  }
  requireValue(sources.length,'没有可用的案件字段。空位置和缺失值不会覆盖旧数据。');
  return {id,patch,sources};
}
// Accept one object, a JSON array, or one complete JSON object per line.
export function decode(s) {
  const str=s.trim();
  requireValue(str.length && str.length<=4000000,'输入为空或超过 4 MB。');
  let data;
  try { data=JSON.parse(str); }
  catch {
    try { data=str.split(/\r?\n/).filter(x=>x.trim()).map(x=>JSON.parse(x)); }
    catch { throw Error('JSON 不完整。请复制整段返回内容，多个对象可用数组或每行一条。'); }
  }
  return Array.isArray(data)?data:[data];
}
export function batch(rows) {
  requireValue(rows.length>0&&rows.length<=50,'一次请导入 1 至 50 条结果。');
  const map=new Map();
  let skipped=0;
  for(const raw of rows) {
    const p=normalize(raw);
    if(!p){skipped++;continue;}
    const out=map.get(p.id)||{id:p.id,patch:{},sources:[]};
    for(const [k,v] of Object.entries(p.patch)) {
      requireValue(!Object.hasOwn(out.patch,k)||JSON.stringify(out.patch[k])===JSON.stringify(v),
        '同一案件有冲突的结果，请分批导入：'+fields[k]);
      out.patch[k]=v;
    }
    out.sources=[...new Set([...out.sources,...p.sources])];
    map.set(p.id,out);
  }
  requireValue(map.size,'接口返回 data: null，无法判断地点或登录状态。历史未改变。');
  return {items:[...map.values()],skipped};
}
export function describe(x) {
  return x==null?'未知':typeof x==='boolean'?(x?'是':'否'):Array.isArray(x)?String(x.length):String(x);
}
export function diff(before,after) {
  const changes=[];
  for(const [key,label] of Object.entries(fields)) {
    if(!Object.hasOwn(after,key)&&!Object.hasOwn(before,key))continue;
    const a=before[key], b=after[key];
    if(JSON.stringify(a)===JSON.stringify(b))continue;
    let note=describe(a)+' → '+describe(b);
    if(Array.isArray(b) && Array.isArray(a)) {
      if(a.length===b.length)note='内容变化（共 '+b.length+' 条）';
      if(key==='events'){
        const counts=new Map();
        for(const [list,sign] of [[a,-1],[b,1]]) for(const row of list)
          counts.set(row.eventCode,(counts.get(row.eventCode)||0)+sign);
        const delta=[...counts].filter(([,v])=>v).map(([k,v])=>k+' '+(v>0?'+':'')+v);
        if(delta.length)note+=' · '+delta.join(' / ');
      }
    }
    changes.push({key,text:label+'  '+note});
  }
  return changes;
}
export function advance(old,item,now) {
  const c=old||{id:item.id,alias:'',pd:'',history:[],seen:{}};
  requireValue(c.id===item.id,'收据号不一致。');
  const prev=c.history.at(-1)?.data||{};
  const next={...prev,...item.patch};
  requireValue(!prev.formType || next.formType===prev.formType,'同一收据号出现不同表格类型。');
  for(const [group,ts,day] of [['details','updatedAtTimestamp','updatedAt'],['status','currentActionCodeDate',null]]) {
    if(!item.sources.includes(group))continue;
    const a=prev[ts]||prev[day], b=item.patch[ts]||item.patch[day];
    if(group==='details' && a && !b && item.patch.events && prev.events)
      requireValue(prev.events.every(e=>!e.eventId||item.patch.events.some(x=>x.eventId===e.eventId)),
        '事件列表缺少原记录且没有更新时间，请导入完整案件详情。');
    if(a&&b) {
      const older=a.length===10 || b.length===10 ? b.slice(0,10)<a.slice(0,10) : Date.parse(b)<Date.parse(a);
      requireValue(!older,'导入记录早于现有记录，已取消整批更新。');
    }
    if(day&&item.patch[day]&&!item.patch[ts]&&prev[ts]&&item.patch[day]!==prev[ts].slice(0,10))
      delete next[ts];
  }
  const changes=diff(prev,next);
  const seen={...c.seen};
  for(const group of item.sources)seen[group]=now;
  const history=changes.length?[...c.history,{at:now,data:next}].slice(-100):c.history;
  return {record:{...c,history,seen,checked:now},changes,first:!c.history.length};
}
export function restore(input) {
  requireValue(input?.format==='pt-uscis/1'&&Array.isArray(input.cases)&&input.cases.length<=100,'备份格式不正确。');
  const ids=new Set();
  const time=t=>{requireValue(typeof t==='string'&&Number.isFinite(Date.parse(t)),'无效备份时间。');return new Date(t).toISOString();};
  return input.cases.map(c=>{
    requireValue(isObject(c),'无效案件备份。');
    const id=receipt(c.id);
    requireValue(!ids.has(id)&&Array.isArray(c.history)&&c.history.length<=100,'备份包含重复案件或过多快照。');
    ids.add(id);
    const history=c.history.map(h=>{
      requireValue(isObject(h)&&isObject(h.data),'无效快照。');
      const clean=normalize({...h.data,receiptNumber:id});
      requireValue(clean?.id===id,'快照归属错误。');
      return {at:time(h.at),data:clean.patch};
    });
    const seen={};
    for(const k of Object.keys(groups))if(c.seen?.[k])seen[k]=time(c.seen[k]);
    return {id,alias:String(c.alias||'').slice(0,32),pd:c.pd?calendar(c.pd):'',history,seen,checked:c.checked?time(c.checked):null};
  });
}
