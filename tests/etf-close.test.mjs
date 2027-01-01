import test from 'node:test';import assert from 'node:assert/strict';
import {fetchEtfClose,okEtfClose,mergeEtfClose,okEtfAll,parseEtfList,fetchEtfAll,etfCloseSources,closeSession,closeRow,isLeveraged,fetchEtfValues} from '../worker/etf-close.mjs';
import {overlapDups,overlapGroups} from '../worker/etf-overlap.mjs';
const T=s=>Date.parse(s)/1000;
// 12/23 정규장(09:30~16:00) 전체와 12/24 조기 폐장(13:00) 5분봉
const span=(a,b)=>{const o=[];for(let t=T(a);t<T(b);t+=300)o.push(t);return o;};
const D23=span('2026-12-23T14:30:00Z','2026-12-23T21:00:00Z'),D24=span('2026-12-24T14:30:00Z','2026-12-24T18:00:00Z'),END24=T('2026-12-24T18:00:00Z');
const q=(symbol,until,f)=>{const t=[...D23,...D24].filter(x=>x<until);return {symbol,timestamp:t,close:t.map(f),end:END24};};
const price=k=>t=>t<T('2026-12-24T00:00:00Z')?100:t+300<=END24-1800?101:101*(1+k);
const fake=(now,{limit=false}={})=>{const calls=[];const f=async u=>{calls.push(u);if(limit)return {ok:false,status:429};const x=new URL(u),b={};x.searchParams.get('symbols').split(',').forEach((s,i)=>{b[s]=q(s,+now/1000,price(s==='SMH'?.02:s==='TLT'?-.01:.001*(i%5)));});return {ok:true,status:200,json:async()=>b};};f.calls=calls;return f;};
test('조기 폐장일은 그날 종료 시각 기준 마지막 30분으로 계산한다',async()=>{const now=new Date('2026-12-24T18:12:00Z'),v=await fetchEtfClose(fake(now),now);
 assert.equal(v.date,'2026-12-24');assert.equal(v.final,true);assert.equal(v.end,'2026-12-24T18:00:00.000Z');assert.equal(v.rows[0].id,'SMH');assert.equal(v.rows[0].late,2);assert.equal(v.rows[0].day,3.02);assert.equal(v.rows.at(-1).id,'TLT');assert.ok(okEtfClose(JSON.parse(JSON.stringify(v))));});
test('개장 직후에는 직전 거래일, 장중에는 최근 30분, 막판에는 잠정 값',()=>{const s=t=>closeSession(q('SPY',T(t),price(0)),{start:T('2026-12-24T14:30:00Z'),end:END24},new Date(t));
 assert.deepEqual(s('2026-12-24T15:04:00Z'),{date:'2026-12-23',end:T('2026-12-23T21:00:00Z'),final:true});assert.deepEqual(s('2026-12-24T17:36:00Z'),{date:'2026-12-24',end:END24,final:false});assert.deepEqual(s('2026-12-24T16:00:30Z'),{date:'2026-12-24',end:T('2026-12-24T16:00:00Z'),final:false,live:true});});
test('확정 값이 있으면 다시 받지 않고, 요청 제한은 오류로 알린다',async()=>{const now=new Date('2026-12-24T18:30:00Z'),f=fake(now);assert.equal(await fetchEtfClose(f,now,{etfClose:{date:'2026-12-24',final:true,all:{final:true,minKrw:5e9}}}),null);assert.equal(f.calls.length,2);await assert.rejects(fetchEtfClose(fake(now,{limit:true}),now),/RATE_LIMIT/);});
test('막판에 체결이 없는 ETF는 뺀다',()=>{const x=q('SMH',T('2026-12-24T17:20:00Z'),price(0));assert.equal(closeRow(x,'SMH',{date:'2026-12-24',end:END24,final:true}),null);});
test('잠정·이전 값이 확정 값을 덮지 않고, 잘못된 값은 버린다',()=>{const a={date:'2026-12-24',final:true},b={date:'2026-12-24',final:false};assert.equal(mergeEtfClose(a,b),a);assert.equal(mergeEtfClose(b,a),a);assert.equal(mergeEtfClose(a,{date:'2026-12-23',final:true}),a);assert.equal(mergeEtfClose(a,null),a);assert.equal(okEtfClose({date:'2026-12-24',rows:[]}),null);});
test('종목 목록에 중복이 없다',()=>assert.equal(new Set(etfCloseSources.map(s=>s.id)).size,etfCloseSources.length));

// 전 종목 순위: 3,000개 넘는 목록에서 거래대금이 적은 1위는 빠지고, 상승률이 가장 높은 2배 상품(3번)도 빠진다
const code=i=>'Z'+[676,26,1].map(k=>String.fromCharCode(65+Math.floor(i/k)%26)).join('');
const listText=()=>'Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|Financial Status|CQS Symbol|NASDAQ Symbol|NextShares\n'+[...Array(3100)].map((_,i)=>`Y|${code(i)}|Fund ${i}${i===3?' 2X':''} ETF|P| |Y|100|N||||N`).join('\n')+'\nY|AAPL|Apple|Q| |N|100|N||||N\nY|ZTEST|Test|Q| |Y|100|Y||||N\nFile Creation Time: 1224202609:32|||||';
const fakeAll=now=>async u=>{if(u.includes('nasdaqtrader'))return {ok:true,status:200,text:async()=>listText()};const x=new URL(u),K=id=>id===code(3)?.6:id===code(5)?.5:id===code(7)?.2:id===code(9)?.1:0,t=(x.searchParams.get('range')==='5d'?[...D23,...D24]:D24).filter(v=>v<+now/1000);
 if(u.includes('/spark')){const b={};x.searchParams.get('symbols').split(',').forEach(id=>{b[id]={symbol:id,timestamp:t,close:t.map(price(K(id))),previousClose:100};});return {ok:true,status:200,json:async()=>b};}
 const id=x.pathname.split('/').pop();return {ok:true,status:200,json:async()=>({chart:{result:[{meta:{symbol:id,chartPreviousClose:100},timestamp:t,indicators:{quote:[{close:t.map(price(K(id))),volume:t.map(()=>id===code(5)?1:5000)}]}}]}})};};
const ses={date:'2026-12-24',end:END24,final:true};
test('전체 순위는 전 종목을 비교하고 레버리지와 거래대금이 적은 ETF는 뺀다',async()=>{const now=new Date('2026-12-24T18:12:00Z'),a=await fetchEtfAll(fakeAll(now),ses,now);
 assert.equal(a.listed,3099);assert.equal(a.count,3099);assert.equal(a.noLev,true);assert.deepEqual(a.late.slice(0,2).map(r=>[r.id,r.late]),[[code(7),20],[code(9),10]]);assert.equal(a.day[0].day,21.2);assert.equal(a.late.length,10);assert.ok(okEtfAll(JSON.parse(JSON.stringify(a))));});
test('종목 목록은 ETF만, 시험 종목은 빼고 읽는다',()=>{const L=parseEtfList(listText());assert.equal(L.length,3100);assert.ok(!L.some(x=>['AAPL','ZTEST'].includes(x.id)));assert.throws(()=>parseEtfList('x'),/ETF_LIST/);});
test('전체 순위를 못 받은 회차는 같은 날의 이전 전체 순위를 지키고, 다른 날 값은 섞지 않는다',()=>{const all={final:false},a={date:'2026-12-24',final:false,all};assert.equal(mergeEtfClose(a,{date:'2026-12-24',final:true}).all,all);assert.equal(mergeEtfClose(a,{date:'2026-12-25',final:false}).all,undefined);});
test('장중 전 종목 조회는 14분 간격이고, 막판이 시작되면 바로 다시 한다',async()=>{const run=async(t,old)=>{const now=new Date(t),f=fakeAll(now);let n=0;const v=await fetchEtfClose(async u=>{if(u.includes('nasdaqtrader'))n++;const r=await f(u);if(!u.includes('symbols=SPY&range=1d'))return r;const b=await r.json();Object.assign(b.SPY,{start:D24[0],end:END24});return {...r,json:async()=>b};},now,old&&{etfClose:old});return [n,mergeEtfClose(old,okEtfClose(JSON.parse(JSON.stringify(v))))];};
 let [n,v]=await run('2026-12-24T16:00:00Z',null);assert.equal(n,1);assert.equal(v.live,true);assert.equal(v.all.live,true);assert.equal(v.all.end,'2026-12-24T16:00:00.000Z');
 [n,v]=await run('2026-12-24T16:05:00Z',v);assert.equal(n,0);assert.equal(v.end,'2026-12-24T16:05:00.000Z');assert.equal(v.all.end,'2026-12-24T16:00:00.000Z');
 [n,v]=await run('2026-12-24T17:30:00Z',v);assert.equal(n,1);[n,v]=await run('2026-12-24T17:36:00Z',v);assert.equal(n,1);assert.equal(v.live,undefined);assert.equal(v.all.live,undefined);assert.equal(v.all.end,'2026-12-24T18:00:00.000Z');
 [n,v]=await run('2026-12-24T18:12:00Z',v);assert.equal(n,1);assert.equal(v.final&&v.all.final,true);});

test('전체 순위에서 뺄 레버리지는 이름으로 가려내고, 1배 인버스·초단기채·버퍼형은 남긴다',()=>{
 for(const n of ['ProShares UltraPro QQQ','ProShares Ultra Silver','ProShares UltraShort Materials','UltraPro Short Dow30','Direxion Daily Semiconductor Bull 3X ETF','GraniteShares 1.25x Long TSLA Daily ETF','MicroSectors U.S. Big Oil -3 Inverse Leveraged ETNs due 2045','MicroSectors 3? Long Artificial Intelligence (AI) ETNs','Roundhill NVDA WeeklyPay ETF','AdvisorShares MSOS Daily Leveraged ETF'])assert.ok(isLeveraged(n),n);
 for(const n of ['ProShares Short QQQ','Direxion Daily AAPL Bear 1X ETF','-1x Short VIX Futures ETF','PIMCO Ultra Short Government Active Exchange-Traded Fund','State Street SPDR S&P Leveraged Loan ETF','Leverage Shares Samsung Group ETF','Innovator U.S. Equity Ultra Buffer ETF - April','Global X Robotics & Artificial Intelligence ETF','MicroSectors FANG  ETNs due January 8, 2038'])assert.ok(!isLeveraged(n),n);});

test('거래대금 순위는 그날 거래량으로 매기고 레버리지는 뺀다',async()=>{const now=new Date('2026-12-24T18:12:00Z'),t=END24,Q=[...Array(20)].map((_,i)=>({symbol:code(i),regularMarketVolume:1e6*(i+1),regularMarketPrice:10,regularMarketTime:t}));
 Q.push({symbol:'SPY',regularMarketVolume:1e7,regularMarketPrice:700,regularMarketTime:t},{symbol:code(30),regularMarketVolume:1e9,regularMarketPrice:10,regularMarketTime:t-86400});Q[3].regularMarketVolume=1e9;
 const get=async u=>({ok:true,status:200,json:async()=>({finance:{result:[{quotes:u.endsWith('start=0')?Q:[]}]}})}),vol=await fetchEtfValues(get,'2026-12-24');assert.equal(vol.get('SPY'),7e9);assert.ok(!vol.has(code(30)));
 await assert.rejects(fetchEtfValues(async()=>({ok:true,json:async()=>({})}),'2026-12-24'),/ETF_VALUE/);
 const a=okEtfAll(JSON.parse(JSON.stringify(await fetchEtfAll(fakeAll(now),ses,now,{vol}))));assert.deepEqual(a.value.slice(0,2).map(r=>[r.id,r.value]),[[code(19),2e8],[code(18),19e7]]);assert.equal(a.value.length,10);assert.ok(!a.value.some(r=>r.id===code(3)));});

test('겹치는 묶음은 그날 거래대금이 가장 큰 대표만 남기고, 모를 때는 정해 둔 순서를 따른다',()=>{const V={VOO:9,SPY:5},d=overlapDups(['SPY','VOO','IVV','SMH','BHYP','HYPG'],id=>V[id]);assert.deepEqual([...d].sort(),['HYPG','IVV','SPY']);assert.ok(!overlapDups(['IVV'],()=>0).size);
 const all=overlapGroups.flat();assert.equal(new Set(all).size,all.length);assert.ok(overlapGroups.every(g=>g.length>1));});
test('전체 순위는 거래대금 50억 원을 넘는 대표 ETF만 싣는다',async()=>{const now=new Date('2026-12-24T18:12:00Z'),ids=['BHYP','HYPG'],base=fakeAll(now),f=async u=>{const r=await base(u);if(u.includes('nasdaqtrader'))return {...r,text:async()=>listText().replace('\nY|AAPL',ids.map(x=>`\nY|${x}|${x} ETF|P| |Y|100|N||||N`).join('')+'\nY|AAPL')};if(!u.includes('/spark'))return r;const b=await r.json();for(const id of ids)if(b[id])b[id].close=b[id].timestamp.map(price(id==='HYPG'?.9:.8));return {...r,json:async()=>b};};
 const run=vol=>fetchEtfAll(f,ses,now,{vol:new Map(vol),krw:1250});let a=await run([['BHYP',5e6],['HYPG',4.5e6],[code(7),4e6],[code(9),4000001]]);assert.deepEqual(a.late.slice(0,2).map(r=>r.id),['BHYP',code(9)]);assert.ok(!a.late.some(r=>['HYPG',code(7)].includes(r.id)));assert.equal(a.minKrw,5e9);assert.equal(okEtfAll(a).minKrw,5e9);
 a=await run([['BHYP',3e6],['HYPG',2e6]]);assert.ok(!a.late.some(r=>ids.includes(r.id)));});
test('옛 기준으로 확정된 순위는 새 기준으로 한 번 다시 받고, 대표 ETF 목록의 겹침을 표시한다',async()=>{const now=new Date('2026-12-24T18:30:00Z'),v=await fetchEtfClose(fakeAll(now),now,{etfClose:{date:'2026-12-24',final:true,all:{final:true}}});assert.equal(v.all.minKrw,5e9);
 const k=okEtfClose(JSON.parse(JSON.stringify(v))),dup=new Set(k.rows.filter(r=>r.dup).map(r=>r.id));assert.ok(['VOO','IVV','IAU','FBTC'].every(x=>dup.has(x)));assert.ok(['SPY','GLD','IBIT','SMH'].every(x=>!dup.has(x)));assert.equal(['SPXL','UPRO'].filter(x=>dup.has(x)).length,1);});
