import test from 'node:test';import assert from 'node:assert/strict';
import {fixPrevFromDaily} from '../worker/us-quotes.mjs';
test('VIX previous close comes from the daily series when chart meta reports no change',()=>{
 const rows=[{id:'^VIX',value:25.4,change:0,changePct:0,previousClose:25.4,quoteDate:'2026-12-15'},{id:'NVDA',value:1,change:0,changePct:0,previousClose:1,quoteDate:'2026-12-15'}];
 const out=fixPrevFromDaily(rows,{vix:[{date:'2026-12-11',close:23.25},{date:'2026-12-14',close:24.61},{date:'2026-12-15',close:25.4}]});
 assert.equal(out[0].previousClose,24.61);assert.equal(out[0].change,0.79);assert.ok(Math.abs(out[0].changePct-0.79/24.61*100)<1e-9);
 assert.deepEqual(out[1],rows[1]);
 assert.deepEqual(fixPrevFromDaily([{...rows[0],change:1}],{vix:[{date:'2026-12-14',close:24.61}]})[0].previousClose,25.4);
});
