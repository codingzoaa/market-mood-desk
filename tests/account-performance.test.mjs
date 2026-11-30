import test from 'node:test';import assert from 'node:assert/strict';import {performanceDays,performanceMonths} from '../src/account/performance.mjs';
const row=(date,pnl,time='10:00:00')=>({date,at:date+'T'+time+'+09:00',realizedKRW:pnl});
test('daily realized PnL is sorted, deduplicated and accumulated once per recorded day',()=>{const rows=performanceDays([row('2026-11-25',50),row('2026-11-23',100),row('2026-11-25',-20,'11:00:00')]);assert.deepEqual(rows.map(r=>[r.date,r.realizedKRW,r.cumulativeKRW]),[['2026-11-23',100,100],['2026-11-25',-20,80]]);});
test('changing monitoring mode, unknown legacy fields and missing dates never fabricate daily profit',()=>{const rows=performanceDays([{date:'2026-11-21',pnlKRW:500,guardMode:'combined',at:'2026-11-21T10:00:00+09:00'},row('2026-11-25',0),{...row('2026-02-30',100)}]);assert.equal(rows.length,1);assert.equal(rows[0].realizedKRW,0);assert.equal(rows[0].cumulativeKRW,0);});
test('latest observed current realized total replaces that date without double counting across polls',()=>{const state={date:'2026-11-25',pnlKRW:999999,sample:{at:'2026-11-25T11:00:00+09:00',realizedKRW:-50}};const rows=performanceDays([row('2026-11-24',100),row('2026-11-25',10)],state);assert.equal(rows.at(-1).cumulativeKRW,50);assert.equal(rows.at(-1).realizedKRW,-50);assert.equal(performanceDays([],null).length,0);});

test('monthly totals deduplicate days, split years, include current sample and omit missing months',()=>{
 const history=[row('2025-12-31',100),row('2026-01-02',50),row('2026-01-02',-20,'11:00:00'),row('2026-01-05',30),row('2026-03-01',10),{date:'2026-02-01',pnlKRW:999,at:'2026-02-01T10:00:00+09:00'}];
 const state={date:'2026-03-01',sample:{at:'2026-03-01T11:00:00+09:00',realizedKRW:-5}};
 assert.deepEqual(performanceMonths(history,state).map(r=>[r.date,r.realizedKRW,r.days]),[['2025-12',100,1],['2026-01',10,2],['2026-03',-5,1]]);
 assert.deepEqual(performanceMonths(),[]);
});
