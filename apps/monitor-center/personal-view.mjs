export const NOAASite = 'https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=9447427'
export const WSDOTSite = 'https://wsdot.com/Travel/Real-time/Map/'
export const VisaSite = 'https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin.html'
const TZ = 'America/Los_Angeles'
const fmt = new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const date = new Intl.DateTimeFormat('zh-CN',{timeZone:TZ,month:'2-digit',day:'2-digit'})
export const validAt=at=>Number.isSafeInteger(at)&&at>0&&at<8640000000000000
export const pacific=at=>validAt(at)?fmt.format(at):'未知时间'
export function weekendLabel(start,end){
 return validAt(start)&&validAt(end)&&end>start?date.format(start)+'–'+date.format(end-1)+' · 美西':''
}
export function sourceURL(value, fallback){
 try{
  const u=new URL(value),h=u.hostname
  if(u.protocol==='https:'&&!u.username&&!u.password&&(
   fallback===VisaSite?h==='travel.state.gov':h==='wsdot.wa.gov'||h.endsWith('.wsdot.wa.gov')||h==='wsdot.com'||h.endsWith('.wsdot.com')
  ))return u.href
 }catch{}
 return fallback
}
export function trafficDisplay(traffic,now=Date.now()){
 if(!traffic||!validAt(traffic.windowEnd))return {...traffic,state:traffic?.status==='unavailable'?'unavailable':'pending',events:[]}
 let state=traffic.status==='stale'?'stale':traffic.status==='ok'&&validAt(traffic.observedAt)&&Array.isArray(traffic.events)?'ok':'unavailable'
 if(now>=traffic.windowEnd)state='expired'
 const events=['ok','stale'].includes(state)&&Array.isArray(traffic.events)?traffic.events.filter(e=>typeof e?.title==='string'&&(!validAt(e.endAt)||e.endAt>now)):[]
 return {...traffic,state,events}
}
export function visaDate(value){
 if(value==='C')return '无截止日（C）'
 if(value==='U')return '不可用（U）'
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return value
 return '待核实'
}
export function tideEndpoint(now=Date.now()){
 const utcDay=value=>new Date(value).toISOString().slice(0,10).replace(/-/g,'')
 const q=new URLSearchParams({begin_date:utcDay(now),end_date:utcDay(now+172800000),station:'9447427',product:'predictions',datum:'MLLW',time_zone:'gmt',interval:'hilo',units:'english',application:'PTMonitor',format:'json'})
 return 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?'+q
}
export function decodeTides(data,now=Date.now()){
 const rows=(Array.isArray(data?.predictions)?data.predictions:[]).flatMap(entry=>{
  const {t,v,type}=entry||{}
  if(!['H','L'].includes(type)||typeof t!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(t)||!/^-?\d+(?:\.\d+)?$/.test(String(v)))return []
  const at=Date.parse(t.replace(' ','T')+':00Z'),height=Number(v)
  return validAt(at)&&at>=now-60000&&Math.abs(height)<100?[{at,height,type}]:[]
 }).sort((a,b)=>a.at-b.at)
 if(!rows.some(r=>r.type==='H')||!rows.some(r=>r.type==='L'))throw Error('NOAA 未返回完整高潮和低潮预报')
 return {checkedAt:now,rows:rows.slice(0,12)}
}
export function nextTides(data,now=Date.now()){
 if(!validAt(data?.checkedAt)||now<data.checkedAt||now-data.checkedAt>=43200000||!Array.isArray(data.rows))return []
 return ['H','L'].map(type=>data.rows.find(r=>r?.type===type&&validAt(r.at)&&r.at>=now&&Number.isFinite(r.height))).filter(Boolean)
}
