import assert from 'node:assert/strict'
import test from 'node:test'
import {findLatestVisaBulletin,parseVisaBulletin,refreshVisaBulletin,VISA_BULLETIN_INDEX} from '../src/personal-visa.mjs'

const now=Date.parse('2026-12-18T20:00:00Z'),later=now+21600000
const dec=VISA_BULLETIN_INDEX.replace(/\.html$/,'/2027/visa-bulletin-for-december-2026.html')
const jan=VISA_BULLETIN_INDEX.replace(/\.html$/,'/2027/visa-bulletin-for-january-2027.html')
const nov=VISA_BULLETIN_INDEX.replace(/\.html$/,'/2027/visa-bulletin-for-november-2026.html')
const index=(...urls)=>'<h2>Current Visa Bulletin</h2>'+urls.map(x=>'<a href="'+x+'">Official archive</a>').join('')+'<p>Coming Soon</p>'
const table=(china)=>'<table><tbody><tr><td>Employment-<br>based</td><td>All Chargeability</td><td><b>CHINA-<br>mainland&nbsp;<br>born</b></td><td>India</td></tr><tr><td>1<sup>st</sup></td><td>C</td><td>'+china+'</td><td>01FEB23</td></tr></tbody></table>'
const bulletin=(m='December',yr=2026,a='01AUG23',b='01 JUL 24')=>
 '<h1>Legal Resources</h1><h1>Visa Bulletin For '+m+' '+yr+'</h1><p>3. A. family table</p><table><tr><td>F1</td><td>01JAN21</td></tr></table>'+
 '<p><b>A.&nbsp; <u>FINAL ACTION DATES FOR&nbsp;EMPLOYMENT-BASED&nbsp;PREFERENCE CASES</u></b></p>'+table(a)+
 '<p><b>B.&nbsp; <u>DATES FOR FILING OF EMPLOYMENT-BASED&nbsp;VISA&nbsp;APPLICATIONS</u></b></p>'+table(b)
const html=(body,headers={})=>new Response(body,{headers:{'content-type':'text/html',...headers}})

test('selects newest actual official link, respects fiscal year, excludes foreign and implausible future pages',()=>{
 const badDomain=jan.replace('travel.state.gov','foreign.test')
 const badFiscalYear=jan.replace('/2027/','/2026/')
 const future=jan.replace('january','february')
 assert.deepEqual(findLatestVisaBulletin(index(nov,dec,badDomain,badFiscalYear,future),now),{month:'2026-12',url:dec})
 assert.deepEqual(findLatestVisaBulletin(index(dec,jan),now),{month:'2027-01',url:jan})
 assert.throws(()=>findLatestVisaBulletin(index(badDomain,badFiscalYear),now),/index_unrecognized/)
})
test('reads only EB-1 China A, ignores unrelated text and normalizes date, C, U',()=>{
 assert.deepEqual(parseVisaBulletin(bulletin(),'2026-12'),{finalAction:'2023-08-01'})
 assert.deepEqual(parseVisaBulletin(bulletin('December',2026,' C ','u'),'2026-12'),{finalAction:'C'})
 assert.throws(()=>parseVisaBulletin(bulletin(),'2027-01'),/title_mismatch/)
 assert.throws(()=>parseVisaBulletin(bulletin('December',2026,'31FEB23'),'2026-12'),/cutoff_unrecognized/)
 assert.throws(()=>parseVisaBulletin(bulletin().replace('mainland&nbsp;','Region&nbsp;'),'2026-12'),/table_unrecognized/)
 assert.deepEqual(parseVisaBulletin(bulletin().replace(/<p><b>B\..*$/,''),'2026-12'),{finalAction:'2023-08-01'})
 assert.throws(()=>parseVisaBulletin(bulletin().replace(table('01AUG23'),''),'2026-12'),/table_unrecognized/)
 assert.equal(parseVisaBulletin(bulletin('January',2027,'01OCT23','bad'),'2027-01').finalAction,'2023-10-01')

})
test('baseline and 304 retain observation timestamp; changed month not masked by unchanged A cutoffs',async()=>{
 const calls=[]
 const first=await refreshVisaBulletin(null,{now,fetcher:async(url,opts)=>{
  calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'manual')
  return url===VISA_BULLETIN_INDEX?html(index(nov,dec),{etag:'index1'}):html(bulletin(),{'last-modified':'Thu, 17 Dec 2026 10:00:00 GMT'})
 }})
 assert.deepEqual(calls,[VISA_BULLETIN_INDEX,dec]);assert.equal(first.status,'ok');assert.equal(first.observedAt,now)
 const same=await refreshVisaBulletin(first,{now:later,fetcher:async(url,opts)=>{
  if(url===VISA_BULLETIN_INDEX)assert.equal(opts.headers['if-none-match'],'index1')
  else assert.equal(opts.headers['if-modified-since'],'Thu, 17 Dec 2026 10:00:00 GMT')
  return new Response(null,{status:304})
 }})
 assert.equal(same.observedAt,now);assert.equal(same.checkedAt,later);assert.equal(same.digest,first.digest)
 const next=await refreshVisaBulletin(same,{now:later,fetcher:async(url,opts)=>{
  if(url===VISA_BULLETIN_INDEX)return html(index(dec,jan),{etag:'index2'})
  assert.equal(url,jan);assert.equal(opts.headers['if-modified-since'],undefined)
  return html(bulletin('January',2027))
 }})
 assert.equal(next.month,'2027-01')
 assert.equal(next.finalAction,first.finalAction)
 assert.notEqual(next.digest,same.digest)
 // A same-month correction is still detected even when only the bulletin page changed.
 const revised=await refreshVisaBulletin(first,{now:later,fetcher:async url=>url===VISA_BULLETIN_INDEX?new Response(null,{status:304}):html(bulletin('December',2026,'08AUG23'))})
 assert.equal(revised.finalAction,'2023-08-08')
 assert.notEqual(revised.digest,first.digest)
})
test('404 on latest published link, upstream fail and index regressions keep last good without extra requests',async()=>{
 const first=await refreshVisaBulletin(null,{now,fetcher:async url=>url===VISA_BULLETIN_INDEX?html(index(dec)):html(bulletin())})
 const calls=[]
 const fail=await refreshVisaBulletin(first,{now:later,fetcher:async url=>{
  calls.push(url)
  if(url===VISA_BULLETIN_INDEX)return html(index(dec,jan))
  return new Response('404', {status:404})
 }})
 assert.deepEqual(calls,[VISA_BULLETIN_INDEX,jan])
 assert.equal(fail.status,'stale');assert.equal(fail.reason,'http_404');assert.equal(fail.month,'2026-12')
 assert.equal(fail.digest,first.digest);assert.equal(fail.observedAt,now);assert.equal(fail.checkedAt,later)
 const empty=await refreshVisaBulletin(null,{now,fetcher:async()=>new Response('blocked',{status:403})})
 assert.deepEqual(empty,{checkedAt:now,status:'unavailable',reason:'http_403'})
 let regress=0
 const old=await refreshVisaBulletin(first,{now:later,fetcher:async()=>{regress++;return html(index(nov))}})
 assert.equal(regress,1);assert.equal(old.status,'stale');assert.equal(old.reason,'index_regressed')
})
test('rejects compressed/streaming bodies beyond bound, unexpected media and unauthenticated redirects',async()=>{
 const large=await refreshVisaBulletin(null,{now,fetcher:async()=>html('x'.repeat(301000))})
 assert.equal(large.reason,'response_too_large')
 const non=await refreshVisaBulletin(null,{now,fetcher:async()=>Response.json({})})
 assert.equal(non.reason,'non_html')
 let redirectCount=0
 const redirect=await refreshVisaBulletin(null,{now,fetcher:async(url,opts)=>{
  assert.equal(url,VISA_BULLETIN_INDEX);assert.equal(opts.redirect,'manual');redirectCount++
  return Response.redirect('https://external.test/')
 }})
 assert.equal(redirect.reason,'http_302');assert.equal(redirectCount,1)
})

test('manual sync bypasses validators and reads the January China cutoff without table B',async()=>{
 const first=await refreshVisaBulletin(null,{now,fetcher:async url=>html(url===VISA_BULLETIN_INDEX?index(dec):bulletin(),{etag:'prior'})})
 const fresh=await refreshVisaBulletin(first,{now:later,force:true,fetcher:async(url,{headers})=>{
  assert.equal(headers['if-none-match'],undefined)
  if(url===VISA_BULLETIN_INDEX)return html(index(dec,jan))
  assert.equal(url,jan)
  return html(bulletin('January',2027,'01OCT23').split('<p><b>B.')[0])
 }})
 assert.deepEqual([fresh.status,fresh.month,fresh.finalAction],['ok','2027-01','2023-10-01'])
 assert(!('datesForFiling' in fresh))
})
