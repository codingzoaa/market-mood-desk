import test from 'node:test';
import assert from 'node:assert/strict';
import { movements, filterExplorer } from '../shared/explorer.mjs';
test('no false exits from missing observations, thresholds inclusive', () => {
  const s = { symbol: '000001', market: 'KOSPI', name: 'test', turnoverKRW: 1500e8, changePct: 4 },
    today = { date: '2026-12-15', stocks: [s] },
    old = { date: '2026-12-14', stocks: [{ ...s, changePct: 3.99 }] };
  assert.equal(movements(today, old).get(s.symbol), '신규');
  assert.equal(
    movements({ ...today, stocks: old.stocks }, { ...old, stocks: [s] }).get(s.symbol),
    '이탈',
  );
  assert.equal(movements(today, { ...old, stocks: [] }).size, 0);
  assert.equal(movements(today, { ...old, date: '2026-12-11' }).size, 0);
  assert.equal(filterExplorer([s], { category: '주도주' }).length, 1);
});
