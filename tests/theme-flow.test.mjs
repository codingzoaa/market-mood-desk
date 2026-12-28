import test from 'node:test';import assert from 'node:assert/strict';
import {themeFrame,thinFrames,regularFrames,mergeThemeFlow,recordThemeFlow,readThemeFlow} from '../worker/theme-flow.mjs';
const snap=(asOf,price,ch,amt)=>({date:'2026-12-18',asOf,stocks:[{symbol:'005930',name:'삼성전자',market:'KOSPI',themes:['반도체'],price,changePct:ch,turnoverKRW:amt},{symbol:'0053F0',name:'신규',market:'KOSDAQ',themes:[],price:100,changePct:1,turnoverKRW:5e9},{symbol:'BAD',name:'x',turnoverKRW:1}]});
test('theme frame keeps compact rows sorted by turnover with a one-minute KST slot',()=>{
 const f=themeFrame(snap('2026-12-18T00:07:30Z',179000,1.234,123456789012));
 assert.equal(f.t,'09:07');assert.deepEqual(f.rows[0],['005930',179000,123,1235]);assert.equal(f.rows.length,2);
 assert.deepEqual(f.meta['0053F0'],['신규','Q','기타']);
});
test('merge replaces the same slot, appends new ones and resets on a new day',()=>{
 let d=mergeThemeFlow(null,snap('2026-12-18T00:05:00Z',1,1,1e9));
 d=mergeThemeFlow(d,snap('2026-12-18T00:05:40Z',2,2,2e9));d=mergeThemeFlow(d,snap('2026-12-18T00:10:00Z',3,3,3e9));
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
test('keeps one-minute frames for the last hour and thins older ones to one per 5 minutes',()=>{
 const at=m=>String(9+Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
 const out=thinFrames(Array.from({length:101},(_,m)=>({t:at(m),r:[]}))).map(f=>f.t);
 assert.deepEqual(out.slice(0,9),['09:00','09:05','09:10','09:15','09:20','09:25','09:30','09:35','09:40']);
 assert.equal(out.length,8+61);assert.equal(out.at(-1),'10:40');
 // 5분 정각 기록이 빠진 칸은 그 칸의 첫 기록을 남깁니다.
 assert.deepEqual(thinFrames([{t:'09:02'},{t:'09:03'},{t:'11:00'}]).map(f=>f.t),['09:02','11:00']);
});
test('a full day of one-minute frames stays far below the 2MB D1 row limit',()=>{
 const r=Array.from({length:200},(_,i)=>[String(100000+i),1234567,-1234,123456]);
 let frames=[];for(let m=540;m<=970;m++)frames=thinFrames([...frames,{t:String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),r}]);
 assert.ok(JSON.stringify(frames).length<1e6);
});
test('since returns only new frames and their stocks',async()=>{
 const flow={date:'2026-12-18',stocks:{A:['가','K','x'],B:['나','K','x']},frames:[{t:'09:00',r:[['A',1,1,1]]},{t:'09:01',r:[['B',1,1,1]]}]};
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>({payload:JSON.stringify(flow)})})})}};
 const r=await readThemeFlow(env,'2026-12-18','09:01');assert.deepEqual(r.frames.map(f=>f.t),['09:01']);assert.deepEqual(Object.keys(r.stocks),['B']);
 assert.equal((await readThemeFlow(env,'2026-12-18')).frames.length,2);
});
test('news since returns only later headlines',async()=>{
 const {newsSince}=await import('../worker/stock-news.mjs');const n={date:'2026-12-18',items:[{published:'2026-12-18T09:59:59+09:00'},{published:'2026-12-18T10:00:00+09:00'}]};
 assert.equal(newsSince(n,'10:00').items.length,1);assert.equal(newsSince(n,null),n);
});
test('stops at 15:20 for the closing auction and keeps one 15:30 closing frame',()=>{
 const at=(t,v)=>({t,v}),v=a=>regularFrames(a).map(f=>f.t+'='+f.v);
 assert.deepEqual(v([at('15:19',1),at('15:20',2),at('15:21',3),at('15:29',4)]),['15:19=1','15:20=2']);
 assert.deepEqual(v([at('15:20',2),at('15:30',5),at('15:31',6),at('15:35',7),at('15:40',8),at('16:10',9)]),['15:20=2','15:30=7']);
 assert.deepEqual(v([at('15:20',2),at('15:45',8),at('15:50',9)]),['15:20=2','15:30=8']);
 let d=null;for(const [t,p] of [['06:20',1],['06:25',2],['06:30',3],['06:31',4],['06:35',5],['06:45',6]])d=mergeThemeFlow(d,snap('2026-12-18T'+t+':10Z',p,1,1e9));
 assert.deepEqual(d.frames.map(f=>[f.t,f.r.find(r=>r[0]==='005930')[1]]),[['15:20',1],['15:30',5]]);
});
