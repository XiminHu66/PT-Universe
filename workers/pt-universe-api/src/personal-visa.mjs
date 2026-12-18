// Bounded static reader for the U.S. Department of State's public Visa Bulletin.
// Called by the existing private sampler. No browser, credentials, retries or persistence here.
const ROOT='https://travel.state.gov'
const PATH='/content/travel/en/legal/visa-law0/visa-bulletin'
export const VISA_BULLETIN_INDEX=ROOT+PATH+'.html'
const MAX_BYTES=300000, TIMEOUT=8000
const monthNames=['january','february','march','april','may','june','july','august','september','october','november','december']
const fail=reason=>Object.assign(Error(reason),{reason})
const yymm=(y,m)=>y+'-'+String(m).padStart(2,'0')

function paper(href){
 if(typeof href!=='string'||href.length>250)return null
 const path=href.startsWith(ROOT)?href.slice(ROOT.length):href
 if(!path.startsWith(PATH+'/'))return null
 const match=/^(20\d\d)\/visa-bulletin-for-([a-z]+)-(20\d\d)\.html$/.exec(path.slice(PATH.length+1))
 if(!match)return null
 const m=1+monthNames.indexOf(match[2]),y=Number(match[3])
 if(!m||Number(match[1])!==y+(m>=10?1:0))return null
 return {month:yymm(y,m),url:ROOT+path}
}

export function findLatestVisaBulletin(html,now=Date.now()){
 if(typeof html!=='string'||html.length>MAX_BYTES)throw fail('response_too_large')
 const time=new Date(now),m=time.getUTCMonth()+1
 // Allow next month's actual link, but never accept an unrelated future archive.
 const max=m===12?yymm(time.getUTCFullYear()+1,1):yymm(time.getUTCFullYear(),m+1)
 let latest=null
 const anchors=/<a\b[^<>]{0,1200}?\bhref\s*=\s*(["'])([^"'<>]{1,250})\1/gi
 for(const a of html.matchAll(anchors)){
  if(!a[2].includes('/visa-bulletin-for-'))continue
  const p=paper(a[2])
  if(p&&p.month<=max&&(!latest||p.month>latest.month))latest=p
 }
 if(!latest)throw fail('index_unrecognized')
 return latest
}

const text=s=>s.replace(/<[^>]{1,500}>/g,' ').replace(/&(?:nbsp|#160|#xa0);/gi,' ')
 .replace(/&(?:ndash|mdash|#8211|#8212|#x2013|#x2014);/gi,'-').replace(/\s+/g,' ').trim()
const tight=s=>text(s).toUpperCase().replace(/[^A-Z0-9]/g,'')
function cutoff(s){
 const t=text(s).toUpperCase().replace(/\s/g,'')
 if(t==='C'||t==='U')return t
 const field=/^(\d{1,2})([A-Z]{3})(\d{2}|20\d{2})$/.exec(t)
 if(!field)throw fail('cutoff_unrecognized')
 const d=Number(field[1]),m=1+monthNames.findIndex(k=>k.slice(0,3).toUpperCase()===field[2])
 const yy=Number(field[3]),y=field[3].length===2?(yy>=90?1900:2000)+yy:yy
 const date=new Date(Date.UTC(y,m-1,d))
 if(!m||!d||date.getUTCMonth()!==m-1||date.getUTCDate()!==d)throw fail('cutoff_unrecognized')
 return date.toISOString().slice(0,10)
}
function firstChina(table){
 let index=-1,found=null
 for(const row of table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)){
  const cells=[...row[1].matchAll(/<(td|th)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)]
  if(!cells.length)continue
  const family=tight(cells[0][3])
  if(family==='EMPLOYMENTBASED'){
   if(index>=0||cells.some(x=>/\b(?:rowspan|colspan)\s*=/i.test(x[2])))throw fail('table_unrecognized')
   const headers=cells.map(x=>tight(x[3]))
   index=headers.indexOf('CHINAMAINLANDBORN')
   if(index<1||headers.lastIndexOf('CHINAMAINLANDBORN')!==index)throw fail('table_unrecognized')
  }else if(index>=0&&family==='1ST'){
   if(!cells[index]||found||cells.some(x=>/\b(?:rowspan|colspan)\s*=/i.test(x[2])))throw fail('table_unrecognized')
   found=cutoff(cells[index][3])
  }
 }
 if(!found)throw fail('table_unrecognized')
 return found
}

export function parseVisaBulletin(html,expected){
 if(typeof html!=='string'||html.length>MAX_BYTES)throw fail('response_too_large')
 const m=/^(20\d\d)-(0[1-9]|1[0-2])$/.exec(expected)
 if(!m)throw fail('title_mismatch')
 const titles=[...html.matchAll(/<h1\b[^>]*>([^<]{1,160})<\/h1\s*>/gi)].map(x=>text(x[1]).toLowerCase()).filter(x=>x.startsWith('visa bulletin for '))
 if(titles.length!==1||titles[0]!=='visa bulletin for '+monthNames[Number(m[2])-1]+' '+m[1])throw fail('title_mismatch')
 const headings=[]
 const markers={
  'AFINALACTIONDATESFOREMPLOYMENTBASEDPREFERENCECASES':'finalAction',
  'BDATESFORFILINGOFEMPLOYMENTBASEDVISAAPPLICATIONS':'datesForFiling'
 }
 for(const p of html.matchAll(/<(p|h[2-5])\b[^>]{0,240}>([\s\S]{0,360}?)<\/\1\s*>/gi)){
  const key=markers[tight(p[2])]
  if(key)headings.push({key,end:p.index+p[0].length})
 }
 if(headings.length!==2||headings[0].key!=='finalAction'||headings[1].key!=='datesForFiling')throw fail('table_unrecognized')
 const lower=html.toLowerCase(),out={}
 for(let i=0;i<headings.length;i++){
  const h=headings[i],start=lower.indexOf('<table',h.end),end=lower.indexOf('</table>',start)
  if(start<0||end<0||start-h.end>7000||end-start>24000||(i===0&&end>=headings[1].end))throw fail('table_unrecognized')
  out[h.key]=firstChina(html.slice(start,end))
 }
 return out
}

function validHeader(s){return typeof s==='string'&&s.length<=200&&/^[\x20-\x7e]+$/.test(s)?s:null}
function headersFor(r,prior){
 return {etag:validHeader(r.headers.get('etag'))||prior?.etag||null,modified:validHeader(r.headers.get('last-modified'))||prior?.modified||null}
}
async function fetchHtml(url,prior,fetcher){
 const headers={accept:'text/html'}
 const etag=validHeader(prior?.etag),modified=validHeader(prior?.modified)
 if(etag)headers['if-none-match']=etag
 if(modified)headers['if-modified-since']=modified
 const r=await fetcher(url,{method:'GET',headers,signal:AbortSignal.timeout(TIMEOUT),redirect:'manual'})
 if(r.status===304&&(etag||modified))return {unchanged:true,validators:headersFor(r,prior)}
 if(r.status!==200){await r.body?.cancel();throw fail('http_'+r.status)}
 const type=r.headers.get('content-type')
 if(type&&!/^(text\/html|application\/xhtml\+xml)\b/i.test(type)){await r.body?.cancel();throw fail('non_html')}
 if(Number(r.headers.get('content-length'))>MAX_BYTES){await r.body?.cancel();throw fail('response_too_large')}
 if(!r.body)throw fail('empty_response')
 const reader=r.body.getReader(),decoder=new TextDecoder(),chunks=[]
 let size=0
 try{
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>MAX_BYTES){await reader.cancel();throw fail('response_too_large')}
   chunks.push(decoder.decode(value,{stream:true}))
  }
  chunks.push(decoder.decode())
 }finally{reader.releaseLock()}
 return {html:chunks.join(''),validators:headersFor(r,null)}
}
const isValue=x=>typeof x==='string'&&(/^[CU]$/.test(x)||/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x)
function retained(previous,now){
 const p=paper(previous?.url)
 if(!p||p.month!==previous.month||!isValue(previous.finalAction)||!isValue(previous.datesForFiling)||
  !Number.isSafeInteger(previous.observedAt)||previous.observedAt<=0||previous.observedAt>now+60000)return null
 return {...p,finalAction:previous.finalAction,datesForFiling:previous.datesForFiling,
  digest:[p.month,previous.finalAction,previous.datesForFiling].join(':'),observedAt:previous.observedAt,
  _cache:{index:previous._cache?.index,detail:previous._cache?.detail}}
}

// A/B cutoff dates remain separate; the values are not an eligibility or filing-chart determination.
export async function refreshVisaBulletin(previous,{now=Date.now(),fetcher=fetch}={}){
 const checkedAt=now,last=retained(previous,now)
 try{
  const index=await fetchHtml(VISA_BULLETIN_INDEX,last?._cache.index,fetcher)
  const upcoming=index.unchanged?last:findLatestVisaBulletin(index.html,now)
  if(!upcoming||last&&upcoming.month<last.month)throw fail('index_regressed')
  const same=upcoming.url===last?.url
  const detail=await fetchHtml(upcoming.url,same?last._cache.detail:null,fetcher)
  const row=detail.unchanged?{finalAction:last.finalAction,datesForFiling:last.datesForFiling}:parseVisaBulletin(detail.html,upcoming.month)
  return {month:upcoming.month,...row,url:upcoming.url,digest:[upcoming.month,row.finalAction,row.datesForFiling].join(':'),
   observedAt:detail.unchanged?last.observedAt:now,checkedAt,status:'ok',
   _cache:{index:index.validators,detail:detail.validators}}
 }catch(e){
  return {...last,checkedAt,status:last?'stale':'unavailable',reason:e?.reason||'network_unavailable'}
 }
}

