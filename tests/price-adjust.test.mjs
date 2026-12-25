import test from 'node:test';import assert from 'node:assert/strict';
import {adjustmentDiff,applyAdjustment,lastAdjustedDate,adjustQueue,priceAdjustWindow,collectPriceAdjust,priceAdjustStatus} from '../worker/price-adjust.mjs';
import {exRightsSymbols,stockStatsFeed} from '../worker/breadth-close.mjs';
import {SQLiteD1} from './helpers/sqlite-d1.mjs';
test('only split-affected days are kept and laid over the raw closes',()=>{
 const raw=[{date:'20260410',close:500000,volume:1},{date:'20260413',close:101000,volume:2}],adj=[{date:'20260410',close:100000},{date:'20260413',close:101000}],d=adjustmentDiff(raw,adj);
 assert.deepEqual(d,{'20260410':100000});const r=applyAdjustment({symbol:'A',bars:raw},d);assert.equal(r.bars[0].close,100000);assert.equal(r.bars[0].volume,1);assert.equal(raw[0].close,500000);
 assert.deepEqual(adjustmentDiff([{date:'20260410',close:1000}],[{date:'20260410',close:1001}]),{});});
test('a base price that differs from the stored close marks an ex-rights symbol',()=>{
 const prev={'000001':{bars:[{date:'20261223',close:1000}]},'000002':{bars:[{date:'20261223',close:1000}]},'000003':{bars:[{date:'20261223',close:1000},{date:'20261224',close:700}]}};
 const rows=[{shcode:'000001',price:'1100',change:'100',sign:'2'},{shcode:'000002',price:'480',change:'20',sign:'5'},{shcode:'000003',price:700,change:300,sign:'5'},{shcode:'000004',price:1,change:0,sign:'3'},{shcode:'000001',price:900}];
 assert.deepEqual(exRightsSymbols(prev,rows,'2026-12-24'),['000002']);});
test('queue order: new ex-rights, never fetched, then the oldest',()=>assert.deepEqual(adjustQueue(['a','b','c','d'],new Map([['a','2'],['b','1'],['c','3']]),['c','zz'],2),['c','d','b','a']));
test('runs only outside market hours and after the daily close job',()=>{const at=s=>new Date(s+'+09:00');
 assert.equal(priceAdjustWindow(at('2026-12-26T11:00:00')),true);assert.equal(priceAdjustWindow(at('2026-12-28T10:00:00')),false);assert.equal(priceAdjustWindow(at('2026-12-28T17:00:00'),{date:'2026-12-28',status:'RUNNING'}),false);
 assert.equal(priceAdjustWindow(at('2026-12-28T17:00:00'),{date:'2026-12-28',status:'COMPLETE'}),true);assert.equal(priceAdjustWindow(at('2026-12-25T22:00:00'),{date:'2026-12-25',status:'MARKET_CLOSED'}),true);});
test('a pass fetches adjusted closes, rebuilds the statistics and then stops',async()=>{
 const db=new SQLiteD1();db.sqlite.exec('CREATE TABLE state(id TEXT PRIMARY KEY,payload TEXT)');const put=(id,v)=>db.sqlite.prepare('INSERT INTO state(id,payload) VALUES(?,?)').run(id,JSON.stringify(v));
 const days=Array.from({length:60},(_,i)=>new Date(Date.UTC(2026,9,26+i)).toISOString().slice(0,10).replaceAll('-','')),last=days.at(-1),date='2026-12-24';assert.equal(last,'20261224');
 const bars=days.map((d,i)=>({date:d,close:i<30?500:100,volume:1}));
 put('breadth-prices:000001',{symbol:'000001',market:'KOSPI',collectedFor:date,bars});put('breadth-close:last',{date,symbols:['000001'],markets:{'000001':'KOSPI'},names:{},total:1,indices:days.map(d=>({date:d,close:1000}))});
 const env={DB:db,LS_APP_KEY:'k',LS_APP_SECRET:'s'},opt={now:new Date('2026-12-26T11:00:00+09:00'),connect:async()=>({fetch(){},async close(){}}),authorize:async()=>'t',pause:async()=>{},request:async(t,code,input)=>{assert.equal(input.sujung,'Y');return {data:{t8410OutBlock1:days.map(d=>({date:d,close:100,jdiff_vol:1}))}};}};
 assert.equal(await collectPriceAdjust(env,opt),0);const s=await stockStatsFeed(env);assert.equal(s.unadjusted,false);assert.equal(s.stocks[0].dd,0);assert.equal((await priceAdjustStatus(env)).status,'COMPLETE');
 assert.equal(await collectPriceAdjust(env,{...opt,request:async()=>assert.fail('done for this date')}),0);
 assert.equal(JSON.parse(db.sqlite.prepare("SELECT payload FROM state WHERE id='breadth-prices:000001'").get().payload).bars[0].close,500);
 db.sqlite.prepare("UPDATE state SET payload=json_remove(payload,'$.v') WHERE id='price-adjust:progress'").run();db.sqlite.prepare("DELETE FROM state WHERE id='stock-stats:last'").run();
 assert.equal(await collectPriceAdjust(env,{...opt,request:async()=>assert.fail('stored closes are reused')}),0);assert.equal((await stockStatsFeed(env)).stocks[0].dd,0);});
test('scattered recent differences without a split keep the stored closes',()=>{const bars=Array.from({length:40},(_,i)=>({date:String(20261001+i),close:1000,volume:1})),noise={'20261036':1010,'20261039':990,'20261040':1100};
 assert.equal(lastAdjustedDate(bars,noise),null);assert.deepEqual(applyAdjustment({bars},noise).bars,bars);
 const split={...Object.fromEntries(bars.slice(0,38).map(b=>[b.date,200])),'20261040':990},r=applyAdjustment({bars},split).bars;assert.equal(lastAdjustedDate(bars,split),'20261038');assert.equal(r[37].close,200);assert.equal(r[38].close,1000);assert.equal(r[39].close,1000);});
