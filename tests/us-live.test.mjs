import test from 'node:test';import assert from 'node:assert/strict';
import {memD1} from './helpers/d1.mjs';
import {parseLive,text,eventKey,sectorOf,checkKo,parseLiveAI,runUsLive,readUsLive,translateBatch,fetchFeed,LIVE_FEEDS,LIVE_MODEL,legacyItems} from '../worker/us-live.mjs';
import {reserve,settle,budgetStatus,ALL_CAP,neurons} from '../worker/ai-budget.mjs';
const now=new Date('2026-12-18T16:00:00Z');
const rss=items=>`<?xml version="1.0"?><rss version="2.0"><channel>${items.map(([t,l,p,d])=>`<item><title><![CDATA[${t}]]></title><link>${l}</link><guid>${l}</guid><pubDate>${p}</pubDate>${d?`<description>${d}</description>`:''}</item>`).join('')}</channel></rss>`;
const FEED=rss([['Micron&#x2019;s shares sink 7% after guidance cut','https://www.cnbc.com/a?utm_source=x','Fri, 18 Dec 2026 15:30:00 GMT','Micron said fiscal second-quarter revenue would be $9.1 billion, below the $9.4 billion analysts expected.'],
 ['Wall Street faces record $7.6T options expiration','https://www.cnbc.com/b','Fri, 18 Dec 2026 15:10:00 GMT'],
 ['I retired at 45 with $5 million. Why can&apos;t I splurge?','https://www.cnbc.com/c','Fri, 18 Dec 2026 15:00:00 GMT'],
 ['Old story from two days ago about stocks','https://www.cnbc.com/d','Wed, 16 Dec 2026 10:00:00 GMT'],
 ['No timezone headline about the market today','https://www.cnbc.com/e','Fri, 18 Dec 2026 15:00:00'],
 ['Micron stock falls after weak guidance, Wall Street reacts','https://www.cnbc.com/f','Fri, 18 Dec 2026 15:40:00 GMT']]);
const cnbc=LIVE_FEEDS.find(f=>f.id==='cnbc');
test('parser decodes entities, drops life advice, stale and timezone-less items, strips tracking',()=>{const r=parseLive(FEED,cnbc,now);
 assert.deepEqual(r.map(x=>x.title),['Micron’s shares sink 7% after guidance cut','Wall Street faces record $7.6T options expiration','Micron stock falls after weak guidance, Wall Street reacts']);
 assert.equal(r[0].link,'https://www.cnbc.com/a');assert.match(r[0].excerpt,/\$9\.1 billion/);assert.equal(text('A &amp;amp; B &lt;b&gt;'),'A & B');
 assert.throws(()=>parseLive('<!DOCTYPE x [<!ENTITY a "b">]><rss></rss>',cnbc,now),/LIVE_UNSAFE_XML/);});
test('event key groups same company + same event + same day only',()=>{const p='2026-12-18T15:00:00.000Z';
 assert.equal(eventKey('Micron shares sink after guidance cut',p),eventKey('Micron stock falls after weak guidance',p));
 assert.notEqual(eventKey('Nvidia unveils new AI chip',p),eventKey('AMD unveils new AI chip',p));
 assert.notEqual(eventKey('Micron guidance cut',p),eventKey('Micron sued in patent lawsuit',p));assert.equal(sectorOf('Micron guidance'),'반도체');});
test('translation check keeps numbers and Korean',()=>{assert.equal(checkKo('Shares sink 7% on $9.1 billion outlook','주가 7% 급락, 매출 전망 $9.1 billion'),null);
 assert.equal(checkKo('Shares sink 7%','주가 8% 급락'),'NUMBER_MISMATCH');assert.equal(checkKo('Shares sink','Shares sink'),'NO_KOREAN');
 const it=[{title:'Shares sink 7%',excerpt:'Revenue would be $9.1 billion.'}];
 const m=parseLiveAI('<think>x</think>{"items":[{"i":1,"headlineKo":"주가 7% 급락","summaryKo":"매출이 $9.1 billion으로 예상됐다","basis":"excerpt"}]}',it);assert.equal(m.get(1).basis,'excerpt');
 const bad=parseLiveAI('{"items":[{"i":1,"headlineKo":"주가 7% 급락","summaryKo":"매출 $10 billion","basis":"excerpt"}]}',it);assert.equal(bad.get(1).summaryKo,undefined);assert.equal(bad.get(1).sum,null);});
const mkEnv=(ai)=>({DB:memD1(),AI:ai});
const okAI=calls=>({run:async(model,inp)=>{calls.push(model);const items=JSON.parse(inp.messages[1].content.split('\n')[1]);return {response:JSON.stringify({items:items.map(x=>({i:x.i,headlineKo:'번역: '+x.title.replace(/[A-Za-z’' ,.]+/g,' ').trim()+' 기사',summaryKo:null,basis:'title'}))}),usage:{prompt_tokens:700,completion_tokens:300}};}});
test('scheduled run without visitors collects, translates, and same article twice is stored once',async()=>{const calls=[],env=mkEnv(okAI(calls));let hits=0;
 const fetch=async(u,o)=>{hits++;return new Response(u.includes('cnbc')?FEED:rss([]),{status:200,headers:{ETag:'"v1"'}});};
 const r1=await runUsLive(env,now,fetch);assert.equal(r1.fetched.length,2);assert.equal(r1.translate.status,'ready');
 await runUsLive(env,new Date(+now+5*6e4),fetch);await runUsLive(env,new Date(+now+11*6e4),fetch);
 const n=(await env.DB.prepare('SELECT COUNT(*) n FROM us_live_news').first()).n;assert.equal(n,3);
 const v=await readUsLive(env,new Date(+now+12*6e4));const mu=v.groups.find(g=>g.key.startsWith('MU:'));assert.equal(mu.count,2);
 assert.match(v.groups[0].items[0].headlineKo,/[가-힣]/);assert.ok(v.checkedAt);assert.ok(v.budget.used['us-live'].neurons>0);assert.equal(calls[0],LIVE_MODEL);
 assert.equal((await legacyItems(env,new Date(+now+12*6e4))).length,3);});
test('304 keeps state, 429 waits for Retry-After, 5xx backs off',async()=>{const env=mkEnv(null);let sent=null;
 const f304=async(u,o)=>{sent=o.headers;return new Response(null,{status:304});};
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200,headers:{ETag:'"e1"','Last-Modified':'Fri, 18 Dec 2026 15:40:00 GMT'}}));
 assert.equal((await fetchFeed(env,cnbc,new Date(+now+6e5),f304)).status,'not-modified');assert.equal(sent['If-None-Match'],'"e1"');
 assert.equal((await fetchFeed(env,cnbc,new Date(+now+12e5),async()=>new Response('',{status:429,headers:{'Retry-After':'3600'}}))).status,'HTTP_429');
 let hit=false;const r=await runUsLive(env,new Date(+now+18e5),async u=>{if(u.includes('cnbc'))hit=true;return new Response(rss([]),{status:200});});assert.equal(hit,false);
 const s=await fetchFeed(env,cnbc,new Date(+now+5*36e5),async()=>new Response('',{status:503}));assert.equal(s.status,'HTTP_503');});
test('model failure refunds the budget and keeps items pending; wrong numbers are not shown',async()=>{const env=mkEnv({run:async()=>{throw Error('down')}});
 await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));assert.equal((await translateBatch(env,now)).status,'ai-failed');
 assert.equal((await budgetStatus(env,now)).used.all.neurons,0);
 env.AI={run:async(m,inp)=>({response:'{"items":[{"i":2,"headlineKo":"마이크론 주가 9% 급락","summaryKo":null,"basis":"title"}]}',usage:{prompt_tokens:500,completion_tokens:50}})};
 await translateBatch(env,new Date(+now+6e4));const rows=(await env.DB.prepare("SELECT status,title_ko,error FROM us_live_news ORDER BY published DESC").all()).results;
 assert.ok(rows.every(r=>r.title_ko===null));assert.ok(rows.some(r=>r.error==='NUMBER_MISMATCH'));});
test('free allowance: cap is enforced atomically and exhausted budget skips the model',async()=>{const env=mkEnv(null);
 const a=await reserve(env,'us-live',2900,8,now);assert.ok(a);assert.equal(await reserve(env,'us-live',200,8,now),null);
 const r=await Promise.all([reserve(env,'news-insight',3000,0,now),reserve(env,'news-insight',3000,0,now)]);assert.equal(r.filter(Boolean).length,1);
 assert.equal((await budgetStatus(env,now)).used.all.neurons,5900);await settle(env,a,100);assert.equal((await budgetStatus(env,now)).used['us-live'].neurons,100);
 let called=false;env.AI={run:async()=>{called=true;}};await fetchFeed(env,cnbc,now,async()=>new Response(FEED,{status:200}));
 await reserve(env,'us-live',2899,0,now);assert.equal((await translateBatch(env,now)).status,'budget');assert.equal(called,false);
 assert.ok(ALL_CAP<10000);assert.ok(neurons(LIVE_MODEL,1000,1000)<40);});
test('cadence: 10 minutes 20-06 KST, 30 minutes otherwise',async()=>{const {everyAt}=await import('../worker/us-live.mjs');
 assert.equal(everyAt(new Date('2026-12-18T11:00:00Z')),6e5);assert.equal(everyAt(new Date('2026-12-18T20:59:00Z')),6e5);assert.equal(everyAt(new Date('2026-12-18T21:00:00Z')),18e5);assert.equal(everyAt(new Date('2026-12-18T05:00:00Z')),18e5);});
