import test from 'node:test';import assert from 'node:assert/strict';
import {themeFrame,mergeThemeFlow,recordThemeFlow,readThemeFlow} from '../worker/theme-flow.mjs';
const snap=(asOf,price,ch,amt)=>({date:'2026-12-18',asOf,stocks:[{symbol:'005930',name:'삼성전자',market:'KOSPI',themes:['반도체'],price,changePct:ch,turnoverKRW:amt},{symbol:'0053F0',name:'신규',market:'KOSDAQ',themes:[],price:100,changePct:1,turnoverKRW:5e9},{symbol:'BAD',name:'x',turnoverKRW:1}]});
test('theme frame keeps compact rows sorted by turnover with a 5-minute KST slot',()=>{
 const f=themeFrame(snap('2026-12-18T00:07:30Z',179000,1.234,123456789012));
 assert.equal(f.t,'09:05');assert.deepEqual(f.rows[0],['005930',179000,123,1235]);assert.equal(f.rows.length,2);
 assert.deepEqual(f.meta['0053F0'],['신규','Q','기타']);
});
test('merge replaces the same slot, appends new ones and resets on a new day',()=>{
 let d=mergeThemeFlow(null,snap('2026-12-18T00:05:00Z',1,1,1e9));
 d=mergeThemeFlow(d,snap('2026-12-18T00:06:00Z',2,2,2e9));d=mergeThemeFlow(d,snap('2026-12-18T00:10:00Z',3,3,3e9));
 assert.deepEqual(d.frames.map(f=>f.t),['09:05','09:10']);assert.equal(d.frames[0].r.find(r=>r[0]==='005930')[1],2);
 const n=mergeThemeFlow(d,{...snap('2026-12-21T00:00:00Z',1,1,1e9),date:'2026-12-21'});assert.equal(n.frames.length,1);
 assert.equal(mergeThemeFlow(d,snap('2026-12-17T20:00:00Z',1,1,1e9)),d);
});
test('record and read round-trip through the state table',async()=>{
 const rows=new Map();const env={DB:{prepare:sql=>({bind:(...a)=>({first:async()=>rows.has(a[0])?{payload:rows.get(a[0])}:null,sql,a})}),batch:async st=>{for(const x of st)if(/INSERT/.test(x.sql))rows.set(x.a[0],x.a[1]);}}};
 await recordThemeFlow(env,snap('2026-12-18T00:05:00Z',1,1,1e9));
 const r=await readThemeFlow(env,'2026-12-18');assert.equal(r.frames.length,1);assert.equal(r.stocks['005930'][2],'반도체');
 assert.deepEqual((await readThemeFlow(env,'2026-12-01')).frames,[]);
});
