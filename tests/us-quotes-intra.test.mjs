import test from 'node:test';
import assert from 'node:assert/strict';
import {sectorIntra} from '../worker/us-quotes.mjs';

test('sectorIntra keeps regular-session 5-minute slots as % from previous close',()=>{
  const open=Date.parse('2026-12-22T14:30:00Z');// 09:30 ET
  const series=[{at:open-300000,value:101},{at:open,value:100.5},{at:open+300000,value:101},{at:open+390*60000,value:99}];
  assert.deepEqual(sectorIntra(series,100,'2026-12-22'),[[0,0.5],[1,1],[78,-1]]);
  assert.equal(sectorIntra(series,100,'2026-12-21'),null);
  assert.equal(sectorIntra([],100,'2026-12-22'),null);
});
