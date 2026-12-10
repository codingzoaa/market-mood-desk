import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classificationBasis,
  safeBusinessSource,
  pageWindow,
  stockMapQuotes,
} from '../shared/stock-map-view.mjs';
import { previousKrxTradingDay } from '../shared/krx-calendar.mjs';
const stock = {
  symbol: '005930',
  name: '삼성전자',
  market: 'KOSPI',
  sector: '반도체',
  subSector: '메모리',
  themes: [],
  changePct: 1,
  turnoverKRW: 100e8,
};
test('classification provenance keeps themes tentative and distinguishes manual and official evidence', () => {
  assert.equal(classificationBasis(stock).review, true);
  assert.equal(classificationBasis({ ...stock, manualEditedAt: '2026-12-10' }).kind, 'manual');
  assert.equal(
    classificationBasis({ ...stock, verification: { status: 'verified', industry: '전자' } }).kind,
    'official',
  );
  assert.equal(
    classificationBasis({
      ...stock,
      verification: { status: 'verified', classificationMethod: 'LS_T1532_THEME_V1' },
    }).review,
    true,
  );
  assert.equal(classificationBasis({ ...stock, sector: '기타' }).kind, 'pending');
  assert.equal(
    classificationBasis({ ...stock, reviewRequired: true, manualEditedAt: '2026-12-10' }).review,
    true,
  );
});
test('business links only accept exact https hosts without credentials', () => {
  const hosts = ['kind.krx.co.kr'];
  assert.equal(
    safeBusinessSource('https://kind.krx.co.kr/test', hosts),
    'https://kind.krx.co.kr/test',
  );
  for (const url of [
    'http://kind.krx.co.kr',
    'https://kind.krx.co.kr.evil.com',
    'https://x:secret@kind.krx.co.kr',
    'javascript:alert(1)',
  ])
    assert.equal(safeBusinessSource(url, hosts), null);
});
test('pagination clamps after data shrinks and retains all final rows', () => {
  assert.deepEqual(pageWindow(101, 3), { page: 3, pages: 3, start: 100, end: 101 });
  assert.deepEqual(pageWindow(12, 3), { page: 1, pages: 1, start: 0, end: 12 });
  assert.equal(pageWindow(0, 1).end, 0);
});
let date = '2026-12-09';
const snapshots = [];
for (let i = 0; i < 20; i++) {
  snapshots.push({ date, stocks: [{ ...stock }] });
  date = previousKrxTradingDay(date);
}
const details = {
  date: '2026-12-09',
  heatmap: { asOf: '2026-12-09T15:30:00+09:00', stocks: [{ ...stock, marketCap: 200e12 }] },
};
test('quotes use all 20 actual trading days and compound instead of filling missing history', () => {
  const q = stockMapQuotes(snapshots, '2026-12-09', details).get(stock.symbol);
  assert.ok(Math.abs(q.return20 - (1.01 ** 20 - 1) * 100) < 1e-8);
  assert.equal(q.marketCap, 200e12);
  assert.equal(
    stockMapQuotes(snapshots.slice(0, 19), '2026-12-09', details).get(stock.symbol).return20,
    null,
  );
  assert.equal(stockMapQuotes(snapshots, '2026-12-10', details).size, 0);
});
test('market caps reject stale timestamp and different stock identity; zero is preserved', () => {
  for (const override of [
    { date: '2026-12-08' },
    { heatmap: { ...details.heatmap, asOf: '2026-12-08T15:30:00+09:00' } },
    { heatmap: { ...details.heatmap, stocks: [{ ...stock, name: '다른회사', marketCap: 1 }] } },
  ]) {
    assert.equal(
      stockMapQuotes(snapshots, '2026-12-09', { ...details, ...override }).get(stock.symbol)
        .marketCap,
      null,
    );
  }
  assert.equal(
    stockMapQuotes(
      [{ date: '2026-12-09', stocks: [{ ...stock, changePct: 0, turnoverKRW: 0 }] }],
      '2026-12-09',
      null,
    ).get(stock.symbol).changePct,
    0,
  );
  const changed = snapshots.map((s, i) =>
    i === 19 ? { ...s, stocks: [{ ...stock, market: 'KOSDAQ' }] } : s,
  );
  assert.equal(stockMapQuotes(changed, '2026-12-09', details).get(stock.symbol).return20, null);
});
