import {test} from 'node:test';
import assert from 'node:assert/strict';
import {latestClosingSnapshot,closeStrongStocks} from '../src/leader-card-model.mjs';
import {readStockRegistry,attachStockSectors} from '../worker/stock-registry.mjs';
test('close candidates include equality at both thresholds and exclude either failed condition',()=>{
 const stocks=[{symbol:'a',turnoverKRW:2000e8,changePct:4},{symbol:'b',turnoverKRW:1999e8,changePct:20},{symbol:'c',turnoverKRW:3000e8,changePct:3.99},{symbol:'d',turnoverKRW:4000e8,changePct:5}];assert.deepEqual(closeStrongStocks(stocks).map(s=>s.symbol),['d','a']);
});
test('intraday prices never stand in for closing prices and future snapshots are rejected',()=>{
 const close={date:'2026-12-04',asOf:'2026-12-04T16:00:00+09:00'},live={date:'2026-12-07',asOf:'2026-12-07T09:30:00+09:00'},future={date:'2026-12-07',asOf:'2026-12-07T16:00:00+09:00'};const now=Date.parse('2026-12-07T10:00:00+09:00');assert.equal(latestClosingSnapshot([live,future,close],'2026-12-07',now),close);assert.equal(latestClosingSnapshot([live],'2026-12-07',now),undefined);
});
test('company evidence resolves identity-matched pending certification and payment businesses',async()=>{
 const env={DB:{prepare:()=>({bind:()=>({first:async()=>null})})}};const registry=await readStockRegistry(env);
 const stocks=[{symbol:'053300',name:'한국정보인증',market:'KOSDAQ',themes:[]},{symbol:'052400',name:'코나아이',market:'KOSDAQ',themes:[]}];
 const mapped=attachStockSectors({date:'2026-12-07',stocks},registry).stocks;assert.deepEqual(mapped.map(s=>s.themes[0]),['사이버보안','핀테크']);for(const stock of stocks){const row=registry.entries.find(e=>e.symbol===stock.symbol);assert.equal(row.reviewRequired,false);assert.equal(row.verification.status,'verified');assert.match(row.verification.sourceUrl,/kica.co.kr|konai.com/);}
});
