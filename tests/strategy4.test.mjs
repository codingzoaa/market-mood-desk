import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from '../shared/strategy4.mjs';
const rows = [90, 85, 80, 70, 60].map((below20Pct, i) => ({
  below20Pct,
  date: '2026-12-0' + (i + 1),
  kospiClose: [120, 80, 100, 90, 110][i],
}));
test('B fills next close, marks daily drawdown and charges both legs', () => {
  const r = simulate(rows, { rule: 'B', hold: 2, bps: 0 });
  assert.equal(r.trades[0].start, '2026-12-03');
  assert.equal(Math.round(r.total), 10);
  assert.equal(Math.round(r.mdd), -10);
  assert.equal(r.recovery, 2);
  assert.ok(simulate(rows, { rule: 'B', hold: 2, bps: 10 }).total < 10);
  assert.equal(simulate(rows, { rule: 'B', hold: 2, excluded: [rows[1].date] }), null);
  assert.equal(simulate(rows.slice(0, 3), { rule: 'B' }), null);
  assert.throws(() => simulate([...rows, rows.at(-1)]));
});
