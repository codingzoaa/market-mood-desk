import test from 'node:test';
import assert from 'node:assert/strict';
import { relativeReturn, buildLeadership } from '../src/leadership-model.mjs';
const s = (symbol, changePct, turnoverKRW, sector = 'power') => ({
  symbol,
  name: symbol,
  market: 'KOSPI',
  sector,
  changePct,
  turnoverKRW,
});
const day = (date, stocks, market = 5) => ({
  date,
  stocks,
  metrics: { kospiChangePct: market },
  asOf: date + 'T15:30:00+09:00',
  source: 'test',
});
test('geometric market RS and missing market', () => {
  assert.ok(Math.abs(relativeReturn(20, 5) - 14.285714) < 1e-5);
  assert.equal(relativeReturn(20, undefined), null);
  assert.equal(relativeReturn(20, -100), null);
});
test('sector excludes self; sample denominator includes losers; singleton unscored', () => {
  const result = buildLeadership(
    [day('2026-12-02', [s('A', 20, 80), s('B', -5, 20), s('C', 4, 100, 'solo')])],
    '2026-12-02',
  );
  const a = result.rows.find((x) => x.symbol === 'A');
  assert.equal(a.marketShare, 40);
  assert.equal(a.sectorShare, 80);
  assert.equal(a.breadth, 0);
  assert.ok(Math.abs(a.sectorRS - relativeReturn(20, -5)) < 1e-8);
  assert.equal(result.rows.find((x) => x.symbol === 'C').score, null);
  assert.equal(a.rs5, null);
});
test('history never uses future and missing symbol yields null', () => {
  const ds = Array.from({ length: 5 }, (_, i) =>
    day('2026-12-0' + (i + 1), [s('A', 10, 50), ...(i === 0 ? [] : [s('B', 2, 50)])], 0),
  );
  const out = buildLeadership(ds, '2026-12-05');
  assert.ok(Math.abs(out.rows.find((x) => x.symbol === 'A').rs5 - 61.051) < 1e-6);
  assert.equal(out.rows.find((x) => x.symbol === 'B').rs5, null);
  assert.equal(buildLeadership(ds, '2026-12-04').rows[0].rs5, null);
  assert.equal(buildLeadership(ds, '2026-12-06').count, 0);
});
