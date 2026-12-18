// Conservative summaries of WSDOT's public headline text; derived from the existing fetch.
const PRIMARY=['I-405','I-90','I-5']
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const CN='日一二三四五六'
const RANK={full:5,ramp:4,lane:3,construction:2,notices:1}
const DIRECTION={northbound:'NB',southbound:'SB',eastbound:'EB',westbound:'WB'}
const PT=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',hourCycle:'h23'})
const HOUR=3600000
const e=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
function localToUtc(day,h,m){
 const wall=day+(h*60+m)*60000,guess=wall+8*HOUR
 const x=Object.fromEntries(PT.formatToParts(guess).map(f=>[f.type,+f.value]))
 return guess-(Date.UTC(x.year,x.month-1,x.day,x.hour,x.minute)-wall)
}
function datePart(s,anchor){
 const d=/\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),?\s+([A-Za-z]{3,9})\.?\s*(\d{1,2})(?!\d)(?:,?\s+(20\d\d)\b)?/i.exec(s)
 if(!d)return null
 const wd=DAYS.findIndex(x=>x.toLowerCase()===d[1].toLowerCase()),m=MONTHS.indexOf(d[2].toLowerCase().slice(0,3)),n=+d[3]
 if(m<0||n<1||n>31)return null
 const y=new Date(anchor).getUTCFullYear(),years=d[4]?[+d[4]]:[y-1,y,y+1]
 const opts=years.map(a=>Date.UTC(a,m,n)).filter(t=>new Date(t).getUTCMonth()===m).sort((a,b)=>Math.abs(a-anchor)-Math.abs(b-anchor))
 const best=opts[0]
 if(!Number.isFinite(best)||new Date(best).getUTCDay()!==wd)return null
 return {day:best,wd,index:d.index,end:d.index+d[0].length}
}
function clockMatches(s){
 return [...s.matchAll(/\b(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap])\.?m\.?/gi)].map(m=>{
  const h=+m[1]%12+(m[3].toLowerCase()==='p'?12:0),min=+(m[2]||0)
  return {h,min,index:m.index,end:m.index+m[0].length,hhmm:String(h).padStart(2,'0')+':'+String(min).padStart(2,'0')}
 })
}
function timing(title,anchor,w){
 // Avoid attaching one time to a sequence of multiple schedules or mistaking a milepost for a time.
 if(/\b(?:again|each night|every night|nightly|daily|periodically|tentatively|weather permitting)\b/i.test(title))return {}
 const first=datePart(title,anchor)
 if(!first)return {}
 const next=datePart(title.slice(first.end),anchor)
 if(!next||next.day<first.day||next.day-first.day>8*86400000||datePart(title.slice(first.end+next.end),anchor))return {}
 const before=clockMatches(title.slice(0,first.index)),between=clockMatches(title.slice(first.end,first.end+next.index))
 let start,end
 if(before.length===1&&between.length===1&&/\b(?:to|through|until)\b|[–—-]/i.test(title.slice(first.end,first.end+next.index))){[start]=before;[end]=between}
 else if(before.length===2&&!between.length&&/\bovernight\b/i.test(title)&&/^(?:\s*[–—-]\s*|\s+to\s+)$/.test(title.slice(before[0].end,before[1].index))){[start,end]=before}
 else return {}
 const lower=w.windowStart-12*HOUR,upper=w.windowEnd+12*HOUR
 const startAt=localToUtc(first.day,start.h,start.min),endAt=localToUtc(next.day,end.h,end.min)
 if(endAt<=startAt||startAt<lower||startAt>=w.windowEnd||endAt<=w.windowStart||endAt>upper)return {}
 return {startAt,endAt,timingLabel:'周'+CN[first.wd]+' '+start.hhmm}
}
function inferKind(row){
 if(row.kind!=='closure')return 'construction'
 // Match the actual object being closed; a bridge ramp or an I-5 ramp is never classified as a mainline closure.
 const lead=row.title.split(/[;]|\.(?=\s+[A-Z][a-z]{2,}\s)/)[0],route=e(row.road)
 if(new RegExp('(?:full(?:-weekend|[- ]length)? closure (?:of|on) (?:the )?(?:(?:north|south|east|west)bound )?'+route+'\\b(?!\\s+(?:off|on)[- ]?ramps?|\\s+(?:express|toll) lanes)|all\\s+(?:(?:north|south|east|west)bound )?lanes\\s+(?:of|on)\\s+(?:(?:north|south|east|west)bound )?'+route+'\\b(?!\\s+(?:off|on)[- ]?ramps?))','i').test(lead)&&
 !/\b(?:ramps?|collector-distributor|express lanes|toll lanes)\b/i.test(lead))return 'full'
 // Multi-alert sentence sometimes adds a secondary ramp alongside the first (lane) closure.
 if(!/\b(?:ramps?|collector-distributor|express lanes|toll lanes)\b/i.test(lead)&&
   new RegExp(route+'\\b.{0,36}\\b(?:fully|completely|entirely)\\s+closed\\b','i').test(lead))return 'full'
 const core=lead.split(/\b(?:also|additionally)\b/i)[0]
 const firstRamp=core.search(/\b(?:on|off)[- ]?ramps?\b|\bramps?\b/i)
 const firstLane=core.search(/\b(?:lanes?|collector-distributor)\b/i)
 if(firstRamp>=0&&(firstLane<0||firstRamp<firstLane))return 'ramp'
 if(firstLane>=0)return 'lane'
 return 'notices'
}
function segment(title,road){
 const named=/\b(Factoria Boulevard|Coal Creek Parkway|Ship Canal Bridge|Mercer Island|East Channel Bridge|Lake Washington Boulevard|Montlake Boulevard|Southcenter Boulevard|Sunset Boulevard|Talbot Road|Floating Bridge|Bellevue Way|Snoqualmie Pass|Northgate(?: Way)?|Roanoke Street|Ballard Bridge|Battery Street Tunnel)\b/i.exec(title)
 const streets=[]
 for(const m of title.matchAll(/\b(Northeast|Northwest|Southeast|Southwest|North|South|East|West|N\.?E\.?|S\.?E\.?|N\.?W\.?|S\.?W\.?)\s+(\d{1,3})(st|nd|rd|th)\b/gi)){
  const dir=m[1].toLowerCase().replaceAll('.','')
  const prefix={northeast:'NE',northwest:'NW',southeast:'SE',southwest:'SW',north:'N',south:'S',east:'E',west:'W'}[dir]||dir.toUpperCase()
  const s=prefix+' '+m[2]+m[3].toLowerCase();if(!streets.includes(s))streets.push(s)
 }
 if(streets.length>1){const [a,b]=streets;if(a.split(' ')[0]===b.split(' ')[0])return a+'–'+b.split(' ')[1];return a+'–'+b}
 if(streets.length)return streets[0]
 if(named)return named[0].replace(' Boulevard',' Blvd').replace(' Parkway',' Pkwy')
 const marker=/\bmilepost(?:s)?\s+(\d+(?:\.\d+)?)(?:\s*(?:to|[-–]|and)\s*(?:milepost\s+)?(\d+(?:\.\d+)?))?/i.exec(title)
 if(marker)return 'MP '+marker[1]+(marker[2]?'–'+marker[2]:'')
 const cross=[...title.matchAll(/\b(?:I|SR)[- ]\d{1,3}\b/gi)].map(x=>x[0].toUpperCase().replace(' ','-')).find(x=>x!==road)
 return cross?'接 '+cross:null
}
export function deriveRoadGlance(events,w,now,{partial=false}={}){
 const all=events.map(row=>{
  const kind=inferKind(row),direction=DIRECTION[String(row.direction||'').toLowerCase()]||null
  return {road:row.road,kind,direction,segment:segment(row.title,row.road),title:row.title,
   updatedAt:row.updatedAt,timingLabel:null,...timing(row.title,row.updatedAt||now,w)}
 }).filter(x=>!x.endAt||x.endAt>now)
 const compare=(a,b)=>RANK[b.kind]-RANK[a.kind]||Boolean(b.timingLabel)-Boolean(a.timingLabel)||
  (a.startAt||Infinity)-(b.startAt||Infinity)||b.updatedAt-a.updatedAt
 const routes=PRIMARY.map(road=>{
  const matches=all.filter(x=>x.road===road).sort(compare)
  return matches.length?{...matches[0],count:matches.length}:{road,kind:partial?'unknown':'none',direction:null,segment:null,timingLabel:null,count:0}
 })
 const other=all.filter(x=>!PRIMARY.includes(x.road)&&x.kind==='full').sort(compare)[0]
 return {routes,other:other?{...other,count:1}:null}
}
