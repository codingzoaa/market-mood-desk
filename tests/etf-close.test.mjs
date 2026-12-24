import test from 'node:test';import assert from 'node:assert/strict';
import {fetchEtfClose,okEtfClose,mergeEtfClose,etfCloseSources,closeSession,closeRow} from '../worker/etf-close.mjs';
const T=s=>Date.parse(s)/1000;
// 12/23 정규장(09:30~16:00) 전체와 12/24 조기 폐장(13:00) 5분봉
const span=(a,b)=>{const o=[];for(let t=T(a);t<T(b);t+=300)o.push(t);return o;};
const D23=span('2026-12-23T14:30:00Z','2026-12-23T21:00:00Z'),D24=span('2026-12-24T14:30:00Z','2026-12-24T18:00:00Z'),END24=T('2026-12-24T18:00:00Z');
const q=(symbol,until,f)=>{const t=[...D23,...D24].filter(x=>x<until);return {symbol,timestamp:t,close:t.map(f),end:END24};};
const price=k=>t=>t<T('2026-12-24T00:00:00Z')?100:t+300<=END24-1800?101:101*(1+k);
const fake=(now,{limit=false}={})=>{const calls=[];const f=async u=>{calls.push(u);if(limit)return {ok:false,status:429};const x=new URL(u),b={};x.searchParams.get('symbols').split(',').forEach((s,i)=>{b[s]=q(s,+now/1000,price(s==='SMH'?.02:s==='TLT'?-.01:.001*(i%5)));});return {ok:true,status:200,json:async()=>b};};f.calls=calls;return f;};
test('조기 폐장일은 그날 종료 시각 기준 마지막 30분으로 계산한다',async()=>{const now=new Date('2026-12-24T18:12:00Z'),v=await fetchEtfClose(fake(now),now);
 assert.equal(v.date,'2026-12-24');assert.equal(v.final,true);assert.equal(v.end,'2026-12-24T18:00:00.000Z');assert.equal(v.rows[0].id,'SMH');assert.equal(v.rows[0].late,2);assert.equal(v.rows[0].day,3.02);assert.equal(v.rows.at(-1).id,'TLT');assert.ok(okEtfClose(JSON.parse(JSON.stringify(v))));});
test('막판 전에는 직전 거래일, 막판에는 잠정 값',()=>{const s=t=>closeSession(q('SPY',T(t),price(0)),{end:END24},new Date(t));
 assert.deepEqual(s('2026-12-24T17:20:00Z'),{date:'2026-12-23',end:T('2026-12-23T21:00:00Z'),final:true});assert.deepEqual(s('2026-12-24T17:36:00Z'),{date:'2026-12-24',end:END24,final:false});});
test('확정 값이 있으면 다시 받지 않고, 요청 제한은 오류로 알린다',async()=>{const now=new Date('2026-12-24T18:30:00Z'),f=fake(now);assert.equal(await fetchEtfClose(f,now,{etfClose:{date:'2026-12-24',final:true}}),null);assert.equal(f.calls.length,2);await assert.rejects(fetchEtfClose(fake(now,{limit:true}),now),/RATE_LIMIT/);});
test('막판에 체결이 없는 ETF는 뺀다',()=>{const x=q('SMH',T('2026-12-24T17:20:00Z'),price(0));assert.equal(closeRow(x,'SMH',{date:'2026-12-24',end:END24,final:true}),null);});
test('잠정·이전 값이 확정 값을 덮지 않고, 잘못된 값은 버린다',()=>{const a={date:'2026-12-24',final:true},b={date:'2026-12-24',final:false};assert.equal(mergeEtfClose(a,b),a);assert.equal(mergeEtfClose(b,a),a);assert.equal(mergeEtfClose(a,{date:'2026-12-23',final:true}),a);assert.equal(mergeEtfClose(a,null),a);assert.equal(okEtfClose({date:'2026-12-24',rows:[]}),null);});
test('종목 목록에 중복이 없다',()=>assert.equal(new Set(etfCloseSources.map(s=>s.id)).size,etfCloseSources.length));
