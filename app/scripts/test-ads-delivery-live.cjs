// Uses the disposable account from test-ads-design-setup.cjs. Meta reads only.
const fs = require('node:fs'), assert = require('node:assert/strict');
const f = JSON.parse(fs.readFileSync('/tmp/ads-design-qa.json'));
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const cookie = f.cookies.map(c => `${c.name}=${c.value}`).join('; ');
const range = {since:'2026-12-01',until:'2026-12-08'}, marca = 'little-joe';
const get = async () => { const r = await fetch(base+'/api/ads?'+new URLSearchParams({marca,...range}), {headers:{cookie}}); assert.equal(r.status,200); return r.json(); };
const post = (extra={}, headers={}) => fetch(base+'/api/ads', {method:'POST',headers:{cookie,origin:base,'content-type':'application/json',...headers},body:JSON.stringify({action:'delivery',marca,range,...extra}),redirect:'manual'});
(async()=>{
  const before = await get();
  assert.equal((await post({}, {origin:'https://evil.example'})).status,403);
  assert([403,404].includes((await post({marca:'wolf-supplements'})).status));
  assert([401,403,307].includes((await post({}, {cookie:''})).status));
  const r=await post();assert.equal(r.status,200);const {delivery}=await r.json();
  assert.equal(delivery.accountId,before.snapshot.accountId);
  const current = await get();
  for(const key of ['at','totals','daily','commerce','comparison']) assert.deepEqual(current.snapshot[key],before.snapshot[key],key+' must not change during delivery refresh');
  assert.deepEqual(current.snapshot.ads.map(a=>[a.id,a.metrics]),before.snapshot.ads.map(a=>[a.id,a.metrics]));
  const ads=current.snapshot.ads.filter(a=>a.campaignId==='120252864561760755');
  assert.equal(ads.length,7);assert.equal(ads.filter(a=>a.status==='ACTIVE').length,1);
  assert.equal(ads.filter(a=>a.status==='PAUSED').length,6);
  const active=ads.find(a=>a.status==='ACTIVE');assert.equal(active.id,'120252864693900755');assert.equal(active.learningStatus,'LEARNING');
  assert(ads.some(a=>a.status==='PAUSED'&&a.metrics.purchases>0),'Paused ad sales must remain');
  console.log(JSON.stringify({status:'PASS',checks:['real Meta: 1 active, 6 paused','active ad learning','paused sales preserved','metrics and Shopify unchanged','CSRF, anonymous and brand access'],deliveryAt:delivery.at}));
})().catch(e=>{console.error(e.message);process.exit(1)});
