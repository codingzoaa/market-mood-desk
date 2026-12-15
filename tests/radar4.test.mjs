import test from 'node:test';
import assert from 'node:assert/strict';
import { radarRows } from '../shared/radar.mjs';
test('radar requires a complete comparable sample', () => {
  const days = Array.from({ length: 21 }, (_, i) => ({
    groups: [{ name: 'A', amount: i ? 10 : 15, count: i ? 1 : 2, symbols: '1,2' }],
  }));
  assert.deepEqual(radarRows(days)[0], { name: 'A', a: 2, v: 1.5, count: 2 });
  days[2].groups[0].symbols = '1';
  assert.equal(radarRows(days)[0].v, null);
  assert.equal(radarRows(days.slice(1))[0].a, null);
});
