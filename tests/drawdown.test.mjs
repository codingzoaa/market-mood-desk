import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drawdownAnalysis,validatePrices} from '../src/drawdown-data.mjs';
import {priceRows,drawdownScope,validSymbol} from '../worker/drawdown.mjs';
const points=values=>values.map((close,i)=>({date:'2026-01-'+String(i+1).padStart(2,'0'),close}));
test('drawdown uses past peaks, identifies full episodes, recovery and current unrecovered decline',()=>{
 const a=drawdownAnalysis(points([100,80,50,100,120,90]),20);
 assert.equal(a.mdd,-50);assert.equal(a.current,-25);assert.equal(a.worst.peakDate,'2026-01-01');assert.equal(a.worst.troughDate,'2026-01-03');assert.equal(a.worst.recoveryDate,'2026-01-04');assert.equal(a.worst.days,3);assert.equal(a.episodes[1].recoveryDate,null);
 assert.deepEqual(a.points.map(p=>p.drawdown),[0,-19.999999999999996,-50,0,0,-25]);
});
test('period selection resets peak and never uses future prices',()=>{
 const h=[{date:'2010-01-01',close:1000},{date:'2025-01-01',close:100},{date:'2026-01-01',close:80}];
 const a=drawdownAnalysis(h,1);assert.equal(a.mdd,-19.999999999999996);assert.equal(a.points[0].drawdown,0);
 assert.equal(drawdownAnalysis(h,'ALL').mdd,-92);assert.deepEqual(drawdownAnalysis(points([100,80]),20).points,drawdownAnalysis(points([100,80,500]),20).points.slice(0,2));
});
test('new highs and flat series have zero MDD and no decline episodes',()=>{for(const h of [points([100,100,100]),points([100,110,120])]){const a=drawdownAnalysis(h);assert.equal(a.mdd,0);assert.equal(a.worst,null);assert.equal(a.episodes.length,0);}});
test('adjusted price validation rejects duplicates, zero, invalid dates and unadjusted data',()=>{
 const v={adjusted:true,points:points([100,90])};assert.equal(validatePrices(v).length,2);
 for(const raw of [{...v,adjusted:false},{...v,points:[...v.points,v.points[0]]},{...v,points:[{date:'2026-02-30',close:1},v.points[0]]},{...v,points:points([100,0])}])assert.throws(()=>validatePrices(raw));
});
test('LS normalization retains positive daily closes, validates symbols and separates intraday cache',()=>{
 assert.deepEqual(priceRows([{date:'20261113',close:'5000'},{date:'20261112',close:0}]),[{date:'2026-11-13',close:5000}]);
 assert.throws(()=>priceRows([{date:'20260230',close:1}]));assert.equal(validSymbol('../005930'),false);assert.equal(validSymbol('005930'),true);
 assert.notEqual(drawdownScope(new Date('2026-11-16T14:00:00+09:00')).cacheDay,drawdownScope(new Date('2026-11-16T16:00:00+09:00')).cacheDay);
});

test('a response for a different stock cannot be rendered under the selected name',()=>{const p={symbol:'005930',adjusted:true,points:points([100,90])};assert.equal(validatePrices(p,'005930').length,2);assert.throws(()=>validatePrices(p,'000660'),/종목이 다릅니다/);});

test('index prices use point units and cannot bypass adjusted-stock validation',()=>{
 const raw={symbol:'KOSPI',kind:'INDEX',unit:'P',adjusted:false,points:points([3000,2400,2700])};
 assert.equal(validatePrices(raw,'KOSPI').length,3);assert.equal(drawdownAnalysis(validatePrices(raw)).mdd,-19.999999999999996);
 assert.throws(()=>validatePrices(raw,'KOSDAQ'));
 assert.throws(()=>validatePrices({...raw,symbol:'005930'}));assert.throws(()=>validatePrices({...raw,unit:'KRW'}));
 assert.equal(validSymbol('KOSPI'),true);assert.equal(validSymbol('KOSDAQ'),true);assert.equal(validSymbol('INDEX:001'),false);
});

test('index history starts at 1980 with a separate cache and supports over 10000 daily points',()=>{
 const now=new Date('2026-11-19T18:00:00+09:00');const index=drawdownScope(now,'KOSPI'),stock=drawdownScope(now,'005930');
 assert.equal(index.from,'1980-01-01');assert.equal(drawdownScope(now,'KOSDAQ').from,'1980-01-01');assert.notEqual(index.cacheDay,stock.cacheDay);assert.ok(stock.from>'2000-01-01');
 const history=Array.from({length:12000},(_,i)=>({date:new Date(Date.UTC(1980,0,1+i)).toISOString().slice(0,10),close:100+i}));
 assert.equal(validatePrices({symbol:'KOSPI',kind:'INDEX',unit:'P',adjusted:false,points:history},'KOSPI').length,12000);
 assert.throws(()=>validatePrices({symbol:'005930',adjusted:true,points:history},'005930'));
});

test('drawdown: unknown symbols are refused and new collections are capped per hour so a public caller cannot burn LS calls',async()=>{
 const {memD1}=await import('./helpers/d1.mjs');const {drawdownFeed,DRAWDOWN_STARTS_PER_HOUR}=await import('../worker/drawdown.mjs');
 const DB=memD1();await DB.prepare('INSERT INTO state(id,payload) VALUES(?,?)').bind('drawdown:master',JSON.stringify({date:'x',entries:[{symbol:'005930',name:'삼성전자',market:'KOSPI'}]})).run();
 let calls=0;const env={DB,COLLECTOR:{idFromName:n=>n,get:()=>({fetch:async()=>{calls++;return new Response(null,{status:202});}})}};
 assert.equal((await drawdownFeed(env,'ZZZZZZ')).http,404);assert.equal(calls,0);
 for(let i=0;i<DRAWDOWN_STARTS_PER_HOUR;i++)assert.equal((await drawdownFeed(env,'005930')).http,202);
 assert.equal((await drawdownFeed(env,'005930')).http,429);assert.equal(calls,DRAWDOWN_STARTS_PER_HOUR);
 assert.equal((await drawdownFeed(env,'KOSPI')).http,429);});

test('public API limiter: over the per-IP budget returns true, missing binding or errors never block',async()=>{
 const {overLimit}=await import('../worker/index.mjs');const req=new Request('https://x/api/status',{headers:{'cf-connecting-ip':'1.2.3.4'}});
 assert.equal(await overLimit(req,{}),false);
 assert.equal(await overLimit(req,{API_LIMIT:{limit:async({key})=>({success:key!=='ip:1.2.3.4'})}}),true);
 assert.equal(await overLimit(req,{API_LIMIT:{limit:async()=>{throw Error('x')}}}),false);
 assert.equal(await overLimit(new Request('https://x/api/status'),{API_LIMIT:{limit:async()=>({success:false})}}),false);});

test('internal signing: the dedicated key is accepted, once it exists the Telegram token is refused, without it the old token still works',async()=>{
 const {verifyAny,signingKeys}=await import('../worker/signing-keys.mjs');const enc=new TextEncoder();
 const imp=k=>crypto.subtle.importKey('raw',enc.encode(k),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const sign=async(k,m)=>new Uint8Array(await crypto.subtle.sign('HMAC',await imp(k),enc.encode(m)));
 const env={INTERNAL_SIGNING_KEY:'new-key',TELEGRAM_BOT_TOKEN:'old-token'};
 assert.equal(await verifyAny(env,imp,await sign('new-key','m'),enc.encode('m')),true);
 assert.equal(await verifyAny(env,imp,await sign('old-token','m'),enc.encode('m')),false);
 assert.equal(await verifyAny({TELEGRAM_BOT_TOKEN:'old-token'},imp,await sign('old-token','m'),enc.encode('m')),true);
 assert.equal(await verifyAny(env,imp,await sign('other','m'),enc.encode('m')),false);
 assert.equal(await verifyAny({TELEGRAM_BOT_TOKEN:'old-token'},imp,await sign('new-key','m'),enc.encode('m')),false);
 assert.deepEqual(signingKeys({}),[]);});

test('stock news is collected on weekdays from 07:00 to 20:00 KST',async()=>{const {stockNewsWindow}=await import('../worker/stock-news.mjs');
 const k=t=>new Date('2026-12-22T'+t+':00+09:00');
 assert.equal(stockNewsWindow(k('06:59')),false);assert.equal(stockNewsWindow(k('07:00')),true);assert.equal(stockNewsWindow(k('20:00')),true);assert.equal(stockNewsWindow(k('20:01')),false);
 assert.equal(stockNewsWindow(new Date('2026-12-26T10:00:00+09:00')),false);});
