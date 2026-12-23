import test from 'node:test';
import assert from 'node:assert/strict';
import {yPrevFix,okMovers,yPrevFromChart} from '../worker/us-quotes.mjs';

test('yPrevFix recomputes change % only when Yahoo previous close disagrees',()=>{
  const L=[{symbol:'AAPL',price:342,changePct:1.255},{symbol:'NVDA',price:134.93,changePct:-4.6},{symbol:'XOM',price:100,changePct:1}];
  const r=yPrevFix(L,{AAPL:342.02,NVDA:141.44});
  assert.equal(r[0].changePct,-0.006);assert.equal(r[0].prevFixed,true);
  assert.equal(r[1].changePct,-4.6);assert.equal(r[1].prevFixed,undefined);
  assert.equal(r[2].changePct,1);
});
test('okMovers keeps a clean yprev map',()=>{
  const row={symbol:'AAPL',name:'Apple',price:1,changePct:1,value:1,cap:1};
  const m=okMovers({date:'2026-12-22',asOf:'2026-12-22T21:00:00Z',gainers:[row],value:[row],yprev:{date:'2026-12-22',map:{AAPL:342.02,'bad key':1,MSFT:-1}}});
  assert.deepEqual(m.yprev,{date:'2026-12-22',map:{AAPL:342.02}});
});
test('yPrevFromChart uses the same-session previous close only',()=>{
  const b=(sym,t,pc)=>({chart:{result:[{meta:{symbol:sym,regularMarketTime:t,chartPreviousClose:pc}}]}});
  const t=Date.parse('2026-12-23T15:40:00Z')/1000;
  assert.equal(yPrevFromChart(b('NVDA',t,134.93),'NVDA','2026-12-23'),134.93);
  assert.throws(()=>yPrevFromChart(b('NVDA',t-86400,141.44),'NVDA','2026-12-23'),/QUOTE_SESSION/);
  assert.throws(()=>yPrevFromChart(b('AAPL',t,1),'NVDA','2026-12-23'),/QUOTE_IDENTITY/);
});
test('okMovers keeps the yprev version so old maps are discarded',()=>{
  const row={symbol:'AAPL',name:'Apple',price:1,changePct:0,value:1,cap:4e12};
  const m=okMovers({date:'2026-12-23',asOf:'2026-12-23T15:00:00Z',gainers:[row],value:[row],yprev:{date:'2026-12-23',v:2,map:{AAPL:1}}});
  assert.equal(m.yprev.v,2);
});
