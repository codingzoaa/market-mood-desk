import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {autoClassifyPending,decodeKindListing,handleAutoClassification} from '../worker/auto-classification.mjs';
import {classificationQueue,mergeAutoClassifications} from '../worker/auto-classification-model.mjs';
import {readStockRegistry} from '../worker/stock-registry.mjs';
const DATA='stock-map:auto-classified',STATUS='stock-map:auto-classification-status',LEASE='stock-map:auto-classification-lease';
function memory(){const state=new Map();return {state,env:{DB:{prepare(sql){let values=[];return {bind(...args){values=args;return this;},async first(){if(sql.startsWith('INSERT')){const [key,value,now]=values;if(Number(state.get(key)||0)>=now)return null;state.set(key,value);return {id:key};}const value=state.get(values[0]);return value?{payload:value}:null;},async run(){if(sql.startsWith('UPDATE')){const [value,key,expected]=values;if(state.get(key)===expected)state.set(key,value);}else state.set(values[0],values[1]);return {success:true};},async all(){return {results:[]};}};}}}};}
const stock=(symbol,name)=>({symbol,name,market:'KOSDAQ',themes:[],turnoverKRW:1e9,sector:'분류 대기',subSector:'분류 대기',reviewRequired:true});
const rows=[stock('799991','신규소자'),stock('799992','모호한회사')];
const html='<table><tr><th>회사명</th><th>시장구분</th><th>종목코드</th><th>업종</th><th>주요제품</th></tr><tr><td>신규소자</td><td>코스닥</td><td>799991</td><td>반도체 제조업</td><td>반도체소자</td></tr><tr><td>모호한회사</td><td>코스닥</td><td>799992</td><td>기타 전문 도매업</td><td>확인되지 않은 사업</td></tr></table>';
function dependencies(m){return {quotes:async()=>rows,readRegistry:async()=>({entries:mergeAutoClassifications(rows,JSON.parse(m.state.get(DATA)||'{"entries":[]}').entries)}),minRows:1};}
test('thirty-minute jobs persist verified identities, retain ambiguity, deduplicate cron overlaps and retry pending next slot',async()=>{
 const m=memory();let requests=0;const deps={...dependencies(m),fetcher:async()=>{requests++;return new Response(html);}};
 const result=await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:00:00Z')});assert.equal(result.classified,1);assert.equal(result.examined,2);
 let saved=JSON.parse(m.state.get(DATA));assert.equal(saved.entries.find(r=>r.symbol==='799991').sector,'반도체');assert.deepEqual(saved.entries.find(r=>r.symbol==='799992').themes,[]);assert.equal(JSON.parse(m.state.get(STATUS)).nextCheckAt,'2026-12-07T01:30:00.000Z');
 assert.equal((await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:00:05Z')})).status,'already_checked');assert.equal(requests,1);assert.equal((await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:25:00Z')})).status,'already_checked');
 const next=await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:30:00Z')});assert.equal(next.examined,1);assert.equal(requests,2);assert.equal(m.state.get(LEASE),'0');
 const registry=await readStockRegistry(m.env);assert.equal(registry.entries.find(r=>r.symbol==='799991').sector,'반도체');
});
test('failed or partial source preserves previously verified classifications and retries at the next thirty-minute boundary',async()=>{
 const m=memory(),deps=dependencies(m);await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:00:00Z'),fetcher:async()=>new Response(html)});const previous=m.state.get(DATA);
 assert.equal((await autoClassifyPending(m.env,{...deps,now:new Date('2026-12-07T01:30:00Z'),fetcher:async()=>new Response('<html>unavailable</html>')})).status,'delayed');assert.equal(m.state.get(DATA),previous);assert.equal(JSON.parse(m.state.get(STATUS)).nextCheckAt,'2026-12-07T02:00:00.000Z');
});
test('newer identity-matched verified results supersede old pending files but never manual changes or another issuer',()=>{
 const verified={...rows[0],sector:'반도체',subSector:'반도체 소자',reviewRequired:false,verification:{method:'KRX_KIND_IDENTITY_INDUSTRY_V1',status:'verified',checkedAt:'2026-12-07T01:00:00Z'}};
 assert.equal(mergeAutoClassifications([rows[0]],[verified])[0].sector,'반도체');assert.equal(mergeAutoClassifications([{...rows[0],name:'다른기업'}],[verified])[0].sector,'분류 대기');assert.equal(mergeAutoClassifications([{...rows[0],manualEditedAt:'2026-12-07'}],[verified])[0].sector,'분류 대기');
 assert.equal(classificationQueue([verified],[rows[0]],[],[]).length,0);assert.equal(classificationQueue(rows,[],[],['799991']).length,1);
});
test('source decoding preserves valid CP949 euro and registered-sign extensions without accepting invalid byte sequences',()=>{
 assert.match(decodeKindListing(new Uint8Array([78,75,32,0xa2,0xe7,32,0xa2,0xe6])),/NK &#174; &#8364;/);assert.equal(decodeKindListing(new TextEncoder().encode('한글 UTF-8')),'한글 UTF-8');assert.throws(()=>decodeKindListing(new Uint8Array([0xb0])));
});
test('server owns an all-day cron with thirty-minute classification slots independent of browser and LS session availability',()=>{
 const config=JSON.parse(readFileSync('worker/wrangler.jsonc','utf8'));assert.ok(config.triggers.crons.includes('*/5 * * * *'));assert.ok(config.compatibility_flags.includes('fetch_redirect_error'));const source=readFileSync('worker/index.mjs','utf8');assert.ok(source.includes('ctx.waitUntil(autoClassifyPending(env))'));assert.ok(source.indexOf('ctx.waitUntil(autoClassifyPending(env))')<source.indexOf("if(event.cron==='*/5 * * * *')"));
});

test('internal deployment check rejects browser-origin, stale and forged requests before touching classification data',async()=>{
 const now=new Date('2026-12-07T01:00:00Z'),env={TELEGRAM_BOT_TOKEN:'test-only-secret'};
 assert.equal((await handleAutoClassification(new Request('https://example.test/internal/auto-classification',{method:'POST',headers:{Origin:'https://example.test'}}),env,now)).status,403);
 assert.equal((await handleAutoClassification(new Request('https://example.test/internal/auto-classification',{method:'POST',headers:{'X-Classification-Time':'1','X-Classification-Signature':'0'.repeat(64)}}),env,now)).status,401);
 assert.equal((await handleAutoClassification(new Request('https://example.test/internal/auto-classification',{method:'POST',headers:{'X-Classification-Time':String(+now),'X-Classification-Signature':'0'.repeat(64)}}),env,now)).status,401);
});

test('other and legacy pending labels remain eligible for automatic classification while resolved sectors do not',()=>{
 const other={...rows[0],sector:'기타',subSector:'기타',reviewRequired:false};assert.equal(classificationQueue([other],[],[],[]).length,1);
 const verified={...other,sector:'반도체',subSector:'반도체 소자'};assert.equal(classificationQueue([verified],[other],[],[]).length,0);
});

test('classification metadata exposes the thirty-minute interval',async()=>{const m=memory();await autoClassifyPending(m.env,{...dependencies(m),now:new Date('2026-12-07T01:00:00Z'),fetcher:async()=>new Response(html)});assert.equal(JSON.parse(m.state.get(STATUS)).intervalSeconds,1800);});

test('LS themes resolve officially identified pending stocks and remain effective over newer pending manifests',async()=>{
 const m=memory();const result=await autoClassifyPending(m.env,{...dependencies(m),now:new Date('2026-12-08T10:00:00Z'),fetcher:async()=>new Response(html),themeLookup:async(env,targets)=>{assert.deepEqual(targets.map(s=>s.symbol),['799991','799992']);return new Map([['799992',[{tmname:'로봇'}]]]);}});
 assert.equal(result.classified,2);const row=JSON.parse(m.state.get(DATA)).entries.find(s=>s.symbol==='799992');assert.equal(row.sector,'로봇');assert.equal(row.verification.classificationMethod,'LS_T1532_THEME_V1');
 const pending={...rows[1],verification:{method:'KRX_KIND_IDENTITY_INDUSTRY_V1',status:'pending',checkedAt:'2026-12-08T10:10:00Z'}};assert.equal(mergeAutoClassifications([pending],[row])[0].sector,'로봇');
});

test('no other stocks means no KIND request and no LS lookup',async()=>{
 const m=memory();const result=await autoClassifyPending(m.env,{now:new Date('2026-12-09T01:00:00Z'),quotes:async()=>[],readRegistry:async()=>({entries:[{...rows[0],sector:'반도체',subSector:'검토',reviewRequired:true}]}),fetcher:async()=>{throw Error('unexpected KIND request');},themeLookup:async()=>{throw Error('unexpected LS lookup');}});assert.equal(result.status,'idle');assert.equal(JSON.parse(m.state.get(STATUS)).examined,0);
});
test('LS theme is preferred over a KIND business guess for an other stock after exact issuer verification',async()=>{
 const m=memory();await autoClassifyPending(m.env,{...dependencies(m),now:new Date('2026-12-09T01:00:00Z'),fetcher:async()=>new Response(html),themeLookup:async()=>new Map([['799991',[{tmname:'로봇'}]]])});const row=JSON.parse(m.state.get(DATA)).entries.find(r=>r.symbol==='799991');assert.equal(row.sector,'로봇');assert.equal(row.verification.classificationMethod,'LS_T1532_THEME_V1');assert.equal(JSON.parse(m.state.get(STATUS)).nextCheckAt,'2026-12-09T01:30:00.000Z');
});
