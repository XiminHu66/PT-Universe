import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {collect,dailyRoute,dailyTick,reserve,publish,planned} from '../../workers/pt-universe-api/src/super-daily.mjs'
import {publicChart,source,names,parseRSS,trendRows,freeTools} from '../../workers/pt-universe-api/src/daily-sources.mjs'
import {curate,day,pacific,H,safe,plain} from '../../apps/super-daily/horizon.mjs'
const sql=new DatabaseSync(':memory:')
const db={prepare(q){let args=[];const st=()=>sql.prepare(q);return {bind(...a){args=a;return this},first:async()=>st().get(...args),run:async()=>({meta:st().run(...args)}),all:async()=>({results:st().all(...args)})}},batch:a=>Promise.all(a.map(p=>p.all()))}
const env={DB:db,GEMINI_API_KEY:'test'}
const now=Date.parse('2026-12-29T16:00Z')
assert.equal(pacific(now).slice(-5),'08:00')
assert.equal(pacific(Date.parse('2026-07-29T16:00Z')).slice(-5),'09:00')
assert.deepEqual(new Set(Array.from({length:288},(_,i)=>planned(now+i*300000))),new Set(Object.keys(names)))
const fake={kind:'rss',title:'科技开放模型发布',url:'https://example.org/article',published_at:new Date(now-H).toISOString(),source:'Publisher'}
const io={orbit:async()=>({items:[fake,{...fake,url:'javascript:bad'}]})}
let calls=0
global.fetch=async(url,options)=>{
 assert.match(url,/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/)
 assert.equal(options.redirect,'manual')
 assert.ok(JSON.parse(options.body).generationConfig.responseJsonSchema)
 calls++
 return Response.json({candidates:[{content:{parts:[{text:JSON.stringify([{i:0,score:9,summary:'摘要',why:'理由'}])}]}}]})
}
await dailyTick(env,now,io)
await dailyTick(env,now,io)
assert.equal(calls,1)
const root='https://example.org/api/super-daily'
const get=async(url=root)=>dailyRoute(new Request(url),env,()=>null)
const live=await (await get()).json()
assert.equal(live.parts[0].items[0].ai.summary,'摘要')
assert.equal(live.parts[0].items.length,1)
assert.equal(live.used,1)
await collect('orbit',env,now+300000,{orbit:async()=>{throw Error('secret test')}})
const failed=await (await get()).json()
assert.equal(failed.parts[0].state,'来源不可用')
assert.equal(failed.parts[0].good,now)
assert.equal(failed.parts[0].items.length,1)
assert.equal((await dailyRoute(new Request(root+'/refresh?source=all',{method:'POST'}),env,async()=>null)).status,401)
await publish(db,now+H)
await publish(db,now+2*H)
assert.equal((await (await get(root+'?date='+day(now))).json()).asOf,now+H)
assert.equal((await get(root+'?date=2026-11-30')).status,404)
for(let i=1;i<=12;i++)assert.equal(await reserve(db,now+i*600000,'test'),i<12)
assert.equal(safe('javascript:alert(1)'),'')
assert.ok([...freeTools].every(x=>x.endsWith(':free')))
assert.throws(()=>trendRows('<ol></ol>','日本',now))
assert.equal(trendRows('<time datetime="2026-12-29T15:30Z"></time><ol><li><a>話題</a></li></ol>','日本',now)[0].rank,1)
assert.equal(parseRSS('<item><title><![CDATA[News]]></title><link>https://example.org</link><pubDate>Tue, 29 Dec 2026 08:00:00 GMT</pubDate></item>',1,'s')[0].title,'News')
const x=live.parts[0].items[0]
const sample=curate([{items:[x,x,{...x,time:now-25*H}]}],now)
assert.equal(sample.groups[0].length,1)
assert.equal(sample.excluded.length,2)
assert.equal(curate(live.parts,now+25*H).groups[0].length,0)
console.log('PASS · daily slots, Pacific DST, source failure, dedup, snapshots, Gemini quota, read-only API, RSS and trends')
const chart=slug=>'<tbody><tr><th scope="row" class="pos">1</th><td class="main"><a class="string" href="/'+slug+'/trend/Test/">Test</a><div>1K tweets</div></td></tr></tbody>'
assert.equal(publicChart(chart('united-states'),'美国',now)[0].rank,1)
assert.equal(publicChart(chart('japan'),'美国',now).length,0)
assert.equal(trendRows('<h3 class="title" data-timestamp="'+(now/1000-20)+'.868">now</h3><ol class="trend-card__list"><li><a>News</a></li></ol>','日本',now)[0].title,'News')
const aiFetch=global.fetch
const xml='<rss><channel><item><title>News</title><link>https://example.org/news</link><pubDate>'+new Date(now-50000).toUTCString()+'</pubDate></item></channel></rss>'
global.fetch=async(url,options)=>{
 if(url.includes('generativelanguage.'))return aiFetch(url,options)
 if(url.includes('getdaytrends'))return new Response(chart(url.includes('japan')?'japan':'united-states'))
 if(url.includes('rss-orbit-proxy'))return new Response('',{status:404})
 return new Response(xml)
}
assert.equal((await source('wall',env,now,io))[0].title,'News')
sql.exec("DELETE FROM anythingllm_usage")
await collect('world',{DB:db},now,io)
sql.exec("UPDATE sd_parts SET ai='HTTP 503 · 保留原文' WHERE id='world'")
for(const key of ['media','wall'])sql.prepare("INSERT INTO sd_parts VALUES(?,?,0,'HTTP 404','[]','—',0)").run(key,now)
await dailyTick(env,now+300000,io)
const v3=await (await get()).json()
for(const id of ['media','wall','world'])assert.equal(v3.parts.find(x=>x.id===id).state,'正常')
const world=v3.parts.find(x=>x.id==='world')
assert.equal(world.items[0].ai.summary,'摘要')
assert.equal(world.checked,now)
assert.equal(v3.used,1)
assert.equal(plain('&lt;figure&gt;&lt;img src="abc"&gt;&lt;/figure&gt;&lt;p&gt;正文&lt;/p&gt;'),'正文')
sql.exec("UPDATE sd_parts SET ai='HTTP 503 · 保留原文',items=json_remove(items,'$[0].ai') WHERE id='world'")
await dailyTick(env,now+3600000,io)
assert.equal((await (await get()).json()).used,1)
console.log('PASS · bounded 503 retry, preserved timestamps, escaped markup and RSS recovery')
