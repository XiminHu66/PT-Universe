import assert from 'node:assert/strict';import {build} from 'esbuild';
const built=await build({entryPoints:['src/investment.ts'],bundle:true,platform:'node',format:'esm',write:false}),m=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));const records=new Map(),env={PT_UNIVERSE_DATA:{get:async k=>records.has(k)?JSON.parse(records.get(k)):null,put:async(k,v,opts)=>{assert.ok(opts.expirationTtl<=21600);records.set(k,v)}}},realFetch=globalThis.fetch;let calls=[];
const call=s=>m.investmentRoute(new Request('https://test/api/investment/quote?symbol='+encodeURIComponent(s)),env);
try{assert.equal((await call('https://bad/')).status,400);globalThis.fetch=async u=>{calls.push(u);return new Response(JSON.stringify({chart:{result:[{meta:{regularMarketPrice:125,regularMarketTime:Math.floor(Date.now()/1000),currency:'USD',instrumentType:'ETF'},timestamp:[1,2],indicators:{quote:[{open:[null,124],high:[null,126],low:[null,123],close:[null,125],volume:[0,100]}]}}]}}))};let r=await call('SPY');assert.equal(r.body.quote.history.length,1);assert.equal(r.body.quote.price,125);assert.equal(r.body.company,null);assert.match(r.body.financialError,/ETF/);await call('SPY');assert.equal(calls.length,1);
globalThis.fetch=async()=>new Response('unavailable',{status:503});assert.equal((await call('UNKNOWN')).status,502);assert.ok(!records.has('investment/quote/UNKNOWN'));console.log('Investment API tests passed: fixed upstream, symbol validation, invalid bar filtering, ETF distinction, cache and upstream failure');
const ruleCall = symbol => m.investmentRoute(new Request('https://test/api/investment/rule-bars?symbol='+encodeURIComponent(symbol)), env);
const count = 330;
const numbers = value => Array(count).fill(value);
const timestamps = Array.from({length:count}, (_, i) => 1_730_000_000 + i * 86400);
const chart = {chart:{result:[{
  meta:{currency:'USD',instrumentType:'EQUITY'},timestamp:timestamps,
  indicators:{quote:[{open:numbers(101),high:numbers(104),low:numbers(99),close:numbers(102),volume:numbers(500)}],
    adjclose:[{adjclose:numbers(100)}]}
}]}};
const requests = [];
globalThis.fetch = async url => {
  requests.push(url);
  return new Response(JSON.stringify(chart));
};
const evidence = await ruleCall('AMZN');
assert.equal(evidence.body.symbol, 'AMZN');
assert.equal(evidence.body.instrumentType, 'EQUITY');
assert.equal(evidence.body.history.length, 321);
assert.equal(evidence.body.history.at(-1).a, 100);
assert.deepEqual(requests,['https://query1.finance.yahoo.com/v8/finance/chart/AMZN?range=2y&interval=1d']);
await ruleCall('AMZN');
assert.equal(requests.length, 1);
assert.equal((await ruleCall('bad/path')).status, 400);
console.log('Rule-bar API passed: adjusted closes, instrument type, bounded history, cache and validated symbol.');
}finally{globalThis.fetch=realFetch}

const earningsCache = new Map();
const earningsEnv = {PT_UNIVERSE_DATA:{
  get:async key => earningsCache.has(key) ? JSON.parse(earningsCache.get(key)) : null,
  put:async (key, value) => earningsCache.set(key, value)
}};
const earningsRequest = new Request('https://test/api/investment/earnings');
const now = Date.parse('2026-12-01T18:30:00Z');
const releases = (title, url, detail = '') => `<rss><channel><item><title>${title}</title><link>${url}</link><description>${detail}</description><pubDate>Mon, 30 Nov 2026 12:00:00 EST</pubDate></item></channel></rss>`;
const micron = 'https://investors.micron.com/news/press-release/2026/results/default.aspx';
const nvidia = 'https://nvidianews.nvidia.com/news/results';
const broadcom = '<table class="webcast-events"><tr><td class="field-nir-event-title"><a href="/events/earnings">Q4 Broadcom Earnings Conference Call</a></td><td class="web-date">12/09/2026 5:00 PM EST</td></tr><tr><td class="field-nir-event-title"><a href="/events/earnings">Q4 Broadcom Earnings Conference Call</a></td></tr></table>';
const amd = '<article class="media"><div class="media-heading"><a href="/news-events/conference">Investor Conference</a></div><time datetime="2026-12-02T12:00:00">Noon ET</time></article>';
const sandisk = '<h2>Upcoming Events</h2>';
let upstreamFailed = false, requests = 0;
const realNow = Date.now;
try {
  Date.now = () => now;
  globalThis.fetch = async (url, options) => {
    requests++;
    assert.equal(options.redirect,'manual');
    if (url === micron) return new Response('<meta name="description" content="Announced today that it will hold its fiscal first quarter earnings conference call on Thursday, Dec. 17, 2026, at 2:30 p.m. Mountain time.">');
    switch (new URL(url).hostname) {
      case 'investors.broadcom.com': return upstreamFailed
        ? new Response(null, {status:302,headers:{location:'https://redirect.example.com/'}})
        : new Response(broadcom);
      case 'ir.amd.com': return new Response(amd);
      case 'investor.sandisk.com': return new Response(sandisk);
      case 'investor.nvidia.com': return new Response(releases('NVIDIA Sets Conference Call for Fourth-Quarter Financial Results', nvidia, 'NVIDIA will host a conference call on Wednesday, January 20, at 2 p.m. Pacific time.'));
      case 'investors.micron.com': return new Response(upstreamFailed ? '<rss><channel /></rss>'
        : releases('Micron Technology to Report Fiscal First Quarter Results on December 17, 2026', micron));
      default: throw Error('Unexpected upstream ' + url);
    }
  };
  assert.equal((await m.investmentRoute(new Request(earningsRequest, {method:'POST'}), earningsEnv)).status,405);
  assert.equal((await m.investmentRoute(new Request(earningsRequest.url + '?symbol=AMD'), earningsEnv)).status,400);
  const published = (await m.investmentRoute(earningsRequest, earningsEnv)).body;
  assert.equal(published.issuers.AMD.event,null);
  assert.equal(published.issuers.SNDK.event,null);
  assert.equal(published.issuers.AVGO.event.day,'2026-12-09');
  assert.equal(published.issuers.AVGO.event.minutesEt,1020);
  assert.equal(published.issuers.MU.event.day,'2026-12-17');
  assert.equal(published.issuers.MU.event.minutesEt,990);
  assert.equal(published.issuers.NVDA.event.day,'2027-01-20');
  assert.equal(published.issuers.NVDA.event.minutesEt,1020);
  assert.equal(requests,6);
  assert.deepEqual((await m.investmentRoute(earningsRequest, earningsEnv)).body.issuers, published.issuers);
  assert.equal(requests,6);
  upstreamFailed = true;
  Date.now = () => now + 7 * 3_600_000;
  const refreshed = (await m.investmentRoute(earningsRequest, earningsEnv)).body;
  for (const symbol of ['AVGO','MU']) {
    assert.deepEqual(refreshed.issuers[symbol].event,published.issuers[symbol].event);
    assert.equal(refreshed.issuers[symbol].checkedAt,published.issuers[symbol].checkedAt);
    assert.equal(refreshed.issuers[symbol].stale,true);
  }
  assert.equal(refreshed.issuers.AMD.stale,false);
  console.log('Earnings API passed: announced dates, zone conversion, bounded cache, issuer isolation and last-good data.');
} finally {
  Date.now = realNow;
  globalThis.fetch = realFetch;
}
