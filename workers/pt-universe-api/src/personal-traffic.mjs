import {deriveRoadGlance} from './personal-traffic-glance.mjs'
// WSDOT public Travel Center layers. Their dates are prose, not structured timestamps.
const SERVICE='https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoRoadAlerts/FeatureServer/'
export const WSDOT_MAP='https://wsdot.com/Travel/Real-time/Map/'
const ROUTES=['I-5','I-90','I-405','SR-99','SR-520','SR-522']
const PT='America/Los_Angeles', DAY=86400000, HOUR=3600000
const fmt=new Intl.DateTimeFormat('en-US',{timeZone:PT,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23',minute:'2-digit'})
const p=t=>Object.fromEntries(fmt.formatToParts(t).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]))
const localDay=t=>{const x=p(t);return Date.UTC(x.year,x.month-1,x.day)}
function midnight(day){
 let t=day+8*HOUR
 const x=p(t)
 return t-(Date.UTC(x.year,x.month-1,x.day,x.hour,x.minute)-day)
}
export function weekend(now=Date.now()){
 const today=localDay(now),d=new Date(today).getUTCDay()
 const sat=today+(d===0?-1:(6-d))*DAY
 return {startDay:sat,endDay:sat+2*DAY,windowStart:midnight(sat),windowEnd:midnight(sat+2*DAY),day:d}
}
export function trafficDue(before,now){
 const w=weekend(now)
 return before?.windowStart!==w.windowStart||
  !Number.isFinite(before?.checkedAt)||now-before.checkedAt>=(w.day===0||w.day>=5?6:24)*HOUR
}
function dataUrl(layer){
 const url=new URL(SERVICE+layer+'/query')
 url.search=new URLSearchParams({
  where:"Road IN ("+ROUTES.map(r=>"'"+r+"'").join(',')+") AND EventCategoryDescription IN ('Construction','Maintenance','Road Closure','Road Closed','Closure')",
  geometry:'-122.47,47.27,-121.89,47.89',geometryType:'esriGeometryEnvelope',spatialRel:'esriSpatialRelIntersects',inSR:'4326',
  outFields:'OBJECTID,EventCategoryDescription,EventCategoryTypeDescription,Road,RoadDirection,HeadlineMessage,LastModifiedDate,RoadClosedFlag',
  returnGeometry:'false',orderByFields:'LastModifiedDate DESC',resultRecordCount:'120',f:'json'
 })
 return url.href
}
async function load(layer,fetcher){
 const res=await fetcher(dataUrl(layer),{headers:{accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8500)})
 if(res.status!==200){await res.body?.cancel();throw Error('upstream')}
 const reader=res.body?.getReader()
 if(!reader)throw Error('empty')
 const dec=new TextDecoder(),parts=[];let bytes=0
 try{
  for(;;){
   const chunk=await reader.read()
   if(chunk.done)break
   bytes+=chunk.value.byteLength
   if(bytes>128000)throw Error('size')
   parts.push(dec.decode(chunk.value,{stream:true}))
  }
 }finally{if(bytes>128000)await reader.cancel().catch(()=>{});reader.releaseLock()}
 const j=JSON.parse(parts.join('')+dec.decode())
 if(!Array.isArray(j.features)||j.features.length>120)throw Error('shape')
 return {rows:j.features.map(x=>x.attributes),limited:j.exceededTransferLimit===true}
}
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
const DATE=/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(\d{1,2})(?![\d:])(?:,?\s+(20\d\d)\b)?/gi
function clean(s){return String(s??'').replace(/<[^>]{0,70}>/g,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim()}
function calendarDays(title,anchor,w){
 const yr=new Date(anchor).getUTCFullYear(),out=[]
 for(const m of title.matchAll(DATE)){
  const mo=MONTHS.indexOf(m[1].toLowerCase().slice(0,3)),d=Number(m[2])
  const years=m[3]?[+m[3]]:[yr-1,yr,yr+1]
  const dates=years.map(y=>Date.UTC(y,mo,d)).filter(t=>new Date(t).getUTCMonth()===mo)
  dates.sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))
  if(dates.length)out.push({day:dates[0],pos:m.index,end:m.index+m[0].length})
 }
 if(out.some(x=>x.day>=w.startDay&&x.day<w.endDay))return 'dated'
 for(let i=1;i<out.length;i++){
  const a=out[i-1],b=out[i],between=title.slice(a.end,b.pos)
  if(b.day>a.day&&b.day-a.day<=45*DAY&&a.day<w.endDay&&b.day>=w.startDay&&between.length<70&&
    /\b(?:through|until|to)\b|[–—]/i.test(between)&&!/[;!?]|\.(?=\s+[A-Z][a-z]{2,}\s+[a-z]{2,})/.test(between))return 'dated'
 }
 if(out.some(x=>x.day===w.startDay-DAY)&&/\b(?:overnight|nightly)\b/i.test(title)&&
  (out.length===1||out.every(x=>x.day===w.startDay-DAY)))return 'verify'
 if(!out.length&&/\b(?:weekends?|saturdays?|sundays?|every night|nightly|until further notice)\b/i.test(title))return 'verify'
 return null
}
export function normalizeTraffic(rows,w,now){
 const unique=new Map()
 for(const row of rows){
  if(!row||!ROUTES.includes(row.Road)||!Number.isSafeInteger(row.OBJECTID)||!Number.isFinite(row.LastModifiedDate)||row.LastModifiedDate>now+DAY)continue
  const title=clean(row.HeadlineMessage).slice(0,420)
  if(!title||/\b(?:has|have) reopened\b|\b(?:all lanes|roadway) (?:are|is) now open\b/i.test(title))continue
  const timing=calendarDays(title,row.LastModifiedDate,w)
  if(!timing)continue
  const closure=Number(row.RoadClosedFlag)===1||/\b(?:close(?:d|s)?|closure[s]?)\b/i.test(title)
  const normalized=title.toLowerCase()
  const event={id:String(row.OBJECTID),road:row.Road,direction:clean(row.RoadDirection).slice(0,20),title,kind:closure?'closure':'construction',timing,startAt:null,endAt:null,updatedAt:row.LastModifiedDate,url:WSDOT_MAP}
  const prev=unique.get(normalized)
  if(!prev||event.updatedAt>prev.updatedAt)unique.set(normalized,event)
 }
 return [...unique.values()].sort((a,b)=>(b.timing==='dated')-(a.timing==='dated')||(b.kind==='closure')-(a.kind==='closure')||b.updatedAt-a.updatedAt||a.id.localeCompare(b.id))
}
export async function refreshTraffic(previous,{now=Date.now(),fetcher=fetch}={}){
 const w=weekend(now),base={windowStart:w.windowStart,windowEnd:w.windowEnd,url:WSDOT_MAP,checkedAt:now}
 try{
  // Do not overlap two outward streams with the existing provider batch.
  const point=await load(0,fetcher),line=await load(1,fetcher)
  const all=normalizeTraffic([...point.rows,...line.rows],w,now)
  return {...base,status:'ok',observedAt:now,events:all.slice(0,20),total:all.length,partial:point.limited||line.limited,glance:deriveRoadGlance(all,w,now,{partial:point.limited||line.limited})}
 }catch{
  return {...base,...(previous?.windowStart===w.windowStart&&previous?.observedAt?{status:'stale',observedAt:previous.observedAt,events:previous.events,total:previous.total,partial:previous.partial,glance:previous.glance}:{status:'unavailable',observedAt:null,events:[],total:0,partial:false})}
 }
}
