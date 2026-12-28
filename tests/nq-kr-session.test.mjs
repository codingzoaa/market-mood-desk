import test from 'node:test';import assert from 'node:assert/strict';import {SQLiteD1} from './helpers/sqlite-d1.mjs';
import {globalQuoteSources,normalizeGlobalChart} from '../shared/market-indicator-quotes.mjs';
import {mergeKrSessions} from '../shared/nq-kr-session.mjs';
import {collectNqKrSession,readMarketIndicators} from '../worker/market-indicators.mjs';
const source=globalQuoteSources.find(s=>s.id==='nasdaqFutures'),B=300000;
// 12/15(화)~17(목): 뉴욕 17~18시 휴장을 뺀 5분봉. 값은 뉴욕 거래일마다 100씩 다릅니다.
const price=at=>{const day=Math.floor((at-5*3600000)/86400000)-Math.floor(Date.parse('2026-12-14T00:00:00Z')/86400000),h=new Date(at-5*3600000).getUTCHours();return 20000+100*day+(h>=18?60:0);};
const chart=(now,previousClose)=>{const end=+now-600000,ts=[];for(let at=Date.parse('2026-12-14T05:00:00Z');at<=end;at+=B)if(new Date(at-5*3600000).getUTCHours()!==17)ts.push(at/1000);
 return {chart:{result:[{meta:{symbol:'NQ=F',regularMarketPrice:price(end),chartPreviousClose:1,previousClose,regularMarketTime:end/1000,exchangeTimezoneName:'America/New_York',instrumentType:'FUTURE'},timestamp:ts,indicators:{quote:[{close:ts.map(t=>price(t*1000))}]}}]}};};
const at=(now,prev)=>normalizeGlobalChart(chart(new Date(now),prev),source,new Date(now).toISOString());
const D='2026-12-17',kst=t=>Date.parse(D+'T'+t+':00+09:00');
test('정규장 선은 뉴욕 자정(14시)이 지나도 09시부터 이어지고 기준값이 바뀌지 않는다',()=>{
 // 오전에는 야후 전일 종가가 하루 전(15일) 값이어도 방금 끝난 16일 종가를 기준으로 삼는다.
 const am=at(kst('10:30'),20101),pm=at(kst('15:41'),20201);
 assert.equal(am.previousClose,20200);assert.equal(am.krSessions[D].previousClose,20200);assert.equal(am.krSessions[D].baseDate,'2026-12-16');
 assert.equal(pm.krSessions[D].previousClose,20201);assert.equal(pm.previousClose,20201);
 const s=pm.krSessions[D].series;assert.equal(s.at(-1).at,kst('15:30'));assert.ok(s.some(p=>p.at===kst('09:00')));
 assert.ok(s.every((p,i)=>!i||p.at-s[i-1].at===B));
 assert.equal(new Date(pm.series[0].at).toISOString(),'2026-12-17T05:00:00.000Z');
});
test('정산가가 5분봉 종가와 크게 다르면(월물 교체) 5분봉 종가를 기준으로 한다',()=>assert.equal(at(kst('15:00'),19900).krSessions[D].previousClose,20200));
test('서버는 정규장에만 받고, 새 값을 지표 응답에 합치며, 실패해도 이전 값을 지킨다',async()=>{
 const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');const env={DB:db};let calls=0;
 const get=now=>async(url,o)=>{calls++;assert.match(o.headers['User-Agent'],/MarketNote/);return Response.json(chart(now,20201));};
 try{
  assert.equal(await collectNqKrSession(env,new Date(kst('08:50')),get(kst('08:50'))),'closed');assert.equal(calls,0);
  assert.equal(await collectNqKrSession(env,new Date(kst('14:30')),get(kst('14:30'))),'saved');
  assert.equal(await collectNqKrSession(env,new Date(kst('14:31')),get(kst('14:31'))),'fresh');assert.equal(calls,1);
  await assert.rejects(collectNqKrSession(env,new Date(kst('14:32')),async()=>new Response('',{status:429})),/NQ_HTTP_429/);
  const row=(await readMarketIndicators(env,D)).rows.find(r=>r.id==='nasdaqFutures');
  assert.equal(row.asOf,new Date(kst('14:20')).toISOString());assert.ok(row.krSessions[D].series.length>60);
  // 야후가 14시 이후 5분봉을 비워도 앞서 받은 값은 남고 현재가가 이어진다.
  const gap=chart(kst('14:50'),20201),q=gap.chart.result[0],n=q.timestamp.findIndex(t=>t*1000>=kst('14:00'));q.timestamp.length=n;q.indicators.quote[0].close.length=n;
  assert.equal(await collectNqKrSession(env,new Date(kst('14:50')),async()=>Response.json(gap)),'saved');
  const kept=(await readMarketIndicators(env,D)).rows[0].krSessions[D].series.map(p=>p.at);
  assert.ok(kept.includes(kst('14:15')));assert.equal(kept.at(-1),kst('14:40'));assert.deepEqual(kept,[...kept].sort((x,y)=>x-y));
  const base={schemaVersion:1,observationDate:D,retrievedAt:new Date(kst('14:40')).toISOString(),rows:[{id:'gold'},{id:'nasdaqFutures',asOf:new Date(kst('14:45')).toISOString(),value:1}]};
  await db.prepare('INSERT INTO state(id,payload) VALUES(?,?)').bind('market-indicators:v1:'+D,JSON.stringify(base)).run();
  const merged=(await readMarketIndicators(env,D)).rows;assert.equal(merged.length,2);assert.equal(merged[1].value,1);assert.ok(merged[1].krSessions[D].series.length>60);assert.ok(merged[1].krSessions[D]);
 }finally{db.close();}
});
test('중간 봉이 빠진 새 자료를 받아도 앞서 받은 값으로 메우고, 겹치는 시각은 새 값을 쓴다',()=>{
 const full=at(kst('14:30'),20201).krSessions,late=at(kst('15:41'),20201).krSessions,gap={[D]:{...late[D],series:late[D].series.filter(p=>p.at<=kst('11:50')||p.at>=kst('14:05')).map(p=>({...p,value:1}))}};
 const m=mergeKrSessions(gap,full)[D].series;assert.ok(m.every((p,i)=>!i||p.at-m[i-1].at===B));assert.equal(m.find(p=>p.at===kst('09:30')).value,1);assert.notEqual(m.find(p=>p.at===kst('13:00')).value,1);
});
