import test from 'node:test';import assert from 'node:assert/strict';import {SQLiteD1} from './helpers/sqlite-d1.mjs';
import {normalizeEcos,kofiaItems,normalizeKofia,collectMacroKR,readMacroKR} from '../worker/macro-kr.mjs';
const now=new Date('2026-12-16T05:20:00Z');
function env(extra={}){const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');return {DB:db,...extra};}
const days=n=>Array.from({length:n},(_,i)=>'202611'+String(i+1).padStart(2,'0'));
const ecosBody=(base)=>({StatisticSearch:{list_total_count:20,row:days(20).map((t,i)=>({TIME:t,DATA_VALUE:String(base+i/100)}))}});
const kofiaBody=(op)=>({response:{header:{resultCode:'00'},body:{totalCount:20,items:{item:days(20).map((t,i)=>op.includes('Credit')?{basDt:t,crdTrFingWhl:String(18e12+i*1e10),crdTrFingScrs:'10000000000000',crdTrFingKosdaq:'8000000000000'}:{basDt:t,invrDpsgAmt:'55000000000000'})}}}});
const capBody={response:{header:{resultCode:'00'},body:{totalCount:21,items:{item:[...days(20).map(t=>({basDt:t,idxNm:'코스피',lstgMrktTotAmt:'4730184455000000'})),{basDt:'20261101',idxNm:'코스피 200',lstgMrktTotAmt:'1'}]}}}};
function fakeFetch(seen){return async url=>{seen.push(url);const u=new URL(url);if(u.host==='ecos.bok.or.kr')return Response.json(ecosBody(u.pathname.endsWith('010200000')?2.5:2.9));if(u.pathname.endsWith('getStockMarketIndex'))return Response.json(capBody);return Response.json(kofiaBody(u.pathname));};}
test('normalizes ECOS and KOFIA rows; KOFIA values are stored in 억원',()=>{
 assert.deepEqual(normalizeEcos(ecosBody(2.5)).slice(0,2),[['2026-11-01',2.5],['2026-11-02',2.51]]);
 assert.throws(()=>normalizeEcos({RESULT:{CODE:'INFO-200',MESSAGE:'x'}}),/ECOS_INFO_200/);
 assert.equal(kofiaItems({response:{header:{resultCode:'00'},body:{items:{item:{basDt:'20261101',crdTrFingWhl:'1'}}}}}).length,1);
 assert.throws(()=>kofiaItems({response:{header:{resultCode:'30'}}}),/KOFIA_30/);
 assert.deepEqual(normalizeKofia([{basDt:'20261101',crdTrFingWhl:'18,000,000,000,000'}],'crdTrFingWhl'),[['2026-11-01',180000]]);});
test('without keys the feed says which key is missing and calls nothing',async()=>{const seen=[],e=env();
 const v=await collectMacroKR(e,now,fakeFetch(seen));assert.equal(v.status,'needs_key');assert.deepEqual(v.missing,['ECOS_API_KEY','DATA_GO_KR_SERVICE_KEY']);assert.equal(seen.length,0);
 assert.equal((await readMacroKR(e)).status,'needs_key');});
test('collects all series with keys, encodes keys, and refreshes at once after a key is added',async()=>{const seen=[],e=env();
 await collectMacroKR(e,now,fakeFetch(seen));Object.assign(e,{ECOS_API_KEY:'ab/c',DATA_GO_KR_SERVICE_KEY:'k%2Bey%3D%3D'});
 const v=await collectMacroKR(e,new Date(+now+30*60000),fakeFetch(seen));assert.equal(v.status,'ready');
 assert.equal(v.latest.ktb3[1],2.69);assert.equal(v.latest.credit[1],181900);assert.equal(v.latest.deposit[1],550000);assert.deepEqual(v.latest.kospiCap,['2026-11-20',47301845]);
 assert.ok(seen.some(u=>u.includes('/ab%2Fc/json/kr/')));assert.ok(seen.some(u=>u.includes('serviceKey=k%2Bey%3D%3D')));
 assert.equal(seen.every(u=>!u.includes('telegram')),true);
 assert.equal(await collectMacroKR(e,new Date(+now+60*60000),fakeFetch(seen)),null,'fresh data is not refetched');});
test('a failed source keeps the previous series and reports a fixed code',async()=>{const e=env({ECOS_API_KEY:'a',DATA_GO_KR_SERVICE_KEY:'b'});
 await collectMacroKR(e,now,fakeFetch([]));
 const v=await collectMacroKR(e,new Date(+now+4*3600e3),async url=>new URL(url).host==='ecos.bok.or.kr'?new Response('no',{status:500}):Response.json(kofiaBody(new URL(url).pathname)));
 assert.equal(v.status,'partial');assert.equal(v.series.ktb3.length,20);assert.deepEqual(v.errors.map(x=>x.error),['HTTP_500','HTTP_500']);assert.equal(v.series.kospiCap.length,20);});
