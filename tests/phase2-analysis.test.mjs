import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSectorAnalysis,
  classifySectorStage,
  SECTOR_STAGE_RULES,
  sectorFromPath,
  sectorHref,
  sectorGroups,
  tradingWindow,
} from '../shared/sector-analysis.mjs';
import { buildDayOverDay, withVerifiedHighs } from '../shared/day-over-day.mjs';
import { sectorRelatedNews } from '../shared/sector-related-news.mjs';
const stock = (symbol = '000001', sector = '로봇', changePct = 2) => ({
  symbol,
  name: '기업' + symbol,
  market: 'KOSPI',
  sector,
  themes: [],
  changePct,
  turnoverKRW: 1e10,
});
const make = (date, overrides = {}) => ({
  date,
  stocks: [stock(), stock('000002'), stock('000003')],
  metrics: { kospiChangePct: 1, kosdaqChangePct: 1, advances: 100, declines: 100 },
  ...overrides,
});
test('sector hub canonicalizes aliases, keeps encoded slash and rejects malformed routing', () => {
  assert.equal(sectorFromPath(sectorHref('피지컬 AI/휴머노이드 로봇')), '로봇');
  assert.equal(sectorFromPath('sectors/rotation'), null);
  assert.equal(sectorFromPath('sectors/detail/%E0'), null);
  assert.equal(sectorFromPath('sectors/detail/기타'), null);
  assert.equal(sectorFromPath('sectors/detail/' + 'a'.repeat(81)), null);
  assert.equal(sectorGroups(make('2026-12-10', { stocks: [stock('000001', '기타')] })).length, 0);
});
test('strict trading windows skip known holidays and stop outside calendar coverage', () => {
  assert.deepEqual(tradingWindow('2026-12-28', 3), ['2026-12-28', '2026-12-24', '2026-12-23']);
  assert.deepEqual(tradingWindow('2025-12-30', 2), []);
});
test('stages use inclusive hot boundaries, need three stocks and complete evidence', () => {
  const r = SECTOR_STAGE_RULES,
    base = {
      count: 3,
      streak: r.hotDays,
      turnoverMultiple: r.turnoverMultiple,
      rs5: 10,
      rs20: 5,
      complete: true,
    };
  assert.equal(classifySectorStage(base).label, '과열');
  for (const delta of [{ streak: 4 }, { turnoverMultiple: 1.999 }, { rs5: 9.999 }])
    assert.equal(classifySectorStage({ ...base, ...delta }).label, '진행');
  assert.equal(classifySectorStage({ ...base, count: 2 }).label, '표본 부족');
  assert.equal(classifySectorStage({ ...base, rs20: null }).kind, 'pending');
  assert.equal(classifySectorStage({ ...base, complete: false }).kind, 'pending');
  assert.equal(classifySectorStage({ ...base, streak: 1, rs5: 1, rs20: 0 }).label, '초기');
  assert.equal(classifySectorStage({ ...base, rs5: 0 }).label, '해당 없음');
});
test('sector history fixes constituents, requires all prior 20 days and excludes current turnover from average', () => {
  const dates = tradingWindow('2026-12-10', 21),
    days = dates.map((d) => make(d));
  days[0].stocks = days[0].stocks.map((s) => ({ ...s, turnoverKRW: 2e10 }));
  const result = buildSectorAnalysis(days, '2026-12-10', '로봇');
  assert.equal(result.average, 3e10);
  assert.equal(result.turnoverMultiple, 2);
  assert.equal(result.count, 3);
  assert.ok(Math.abs(result.rs5 - (1.02 ** 5 - 1.01 ** 5) * 100) < 1e-9);
  const gap = buildSectorAnalysis(
    days.filter((s) => s.date !== dates[2]),
    '2026-12-10',
    '로봇',
  );
  assert.equal(gap.stage.kind, 'pending');
  assert.equal(gap.rs5, null);
  assert.equal(gap.streak, 2);
  assert.equal(gap.streakCensored, true);
  const missing = structuredClone(days);
  missing[1].stocks.pop();
  assert.equal(buildSectorAnalysis(missing, '2026-12-10', '로봇').turnoverMultiple, null);
  const renamed = structuredClone(days);
  renamed[1].stocks[0].name = '다른기업';
  assert.equal(buildSectorAnalysis(renamed, '2026-12-10', '로봇').rs5, null);
  assert.equal(buildSectorAnalysis(days.slice(0, 20), '2026-12-10', '로봇').stage.kind, 'pending');
});
const integrated = (date, value) => ({
  date,
  flowsIntegrated: {
    date,
    scope: 'KRX+NXT',
    status: 'verified',
    segments: {
      KOSPI: { foreign: value, individual: 0, institution: 0 },
      KOSDAQ: { foreign: 0, individual: 0, institution: 0 },
    },
  },
});
test('day-over-day compares exact previous trading date, flows flip and missing days stay empty', () => {
  const today = make('2026-12-10', { details: integrated('2026-12-10', -20) }),
    prev = make('2026-12-09', { details: integrated('2026-12-09', 10) });
  assert.ok(
    buildDayOverDay(today, prev).lines.some((x) => x.includes('외국인') && x.includes('전환')),
  );
  assert.equal(buildDayOverDay(today, make('2026-12-08')).kind, 'empty');
  assert.equal(buildDayOverDay(today, null).kind, 'empty');
  prev.details.flowsIntegrated.status = 'unverified';
  const result = buildDayOverDay(today, prev);
  assert.ok(result.missing.includes('동일 범위 KRX+NXT 수급'));
  assert.ok(!result.lines.some((x) => x.includes('외국인')));
});
test('day-over-day entry/exit uses canonical TOP3 with three-stock minimum; tiny changes suppressed', () => {
  const rows = (names) =>
    names.flatMap((name, i) =>
      Array.from({ length: 3 }, (_, j) => stock(String(i * 3 + j).padStart(6, '0'), name, 5 - i)),
    );
  const today = make('2026-12-10', { stocks: rows(['로봇', '반도체', '바이오']) }),
    prev = make('2026-12-09', { stocks: rows(['로봇', '반도체', '방산']) });
  assert.ok(
    buildDayOverDay(today, prev).lines.some(
      (x) => x.includes('신규 바이오') && x.includes('이탈 방산'),
    ),
  );
  assert.equal(buildDayOverDay(make('2026-12-10'), make('2026-12-09')).lines.length, 0);
  const a = make('2026-12-10'),
    b = make('2026-12-09');
  a.metrics.kospiChangePct = 1.2;
  assert.ok(buildDayOverDay(a, b).lines.some((x) => x.includes('코스피')));
});
test('unknown high flags are never zero; verified common-universe highs can be compared', () => {
  const a = make('2026-12-10'),
    b = make('2026-12-09');
  assert.ok(buildDayOverDay(a, b).missing.some((x) => x.includes('52주')));
  a.stocks.forEach((s) => (s.is52WeekHigh = true));
  b.stocks.forEach((s) => (s.is52WeekHigh = false));
  assert.ok(buildDayOverDay(a, b).lines.some((x) => x.includes('52주 신고가 0 → 3')));
  b.stocks.pop();
  assert.ok(!buildDayOverDay(a, b).lines.some((x) => x.includes('신고가')));
});
test('news preserves only safe headline metadata, KST date bounds, relevance and deduplication', () => {
  const row = {
    headline: '기업000001 신규 수주',
    source: '공식',
    published: '2026-12-10T00:00:00+09:00',
    link: 'https://example.com/a',
    body: 'DO NOT COPY',
  };
  const result = sectorRelatedNews(
    [
      {
        items: [
          row,
          { ...row, link: 'https://example.com/b' },
          { ...row, headline: '무관 기사' },
          { ...row, headline: '기업000001 미래', published: '2026-12-10T15:00:00Z' },
          { ...row, headline: '기업000001 위험', link: 'javascript:alert(1)' },
        ],
      },
    ],
    [stock()],
    '2026-12-10',
  );
  assert.equal(result.length, 1);
  assert.deepEqual(Object.keys(result[0]).sort(), ['headline', 'link', 'published', 'source']);
});

test('closing-high enrichment refuses malformed, unverified, wrong-date and different-price flags', () => {
  const s = make('2026-12-10');
  s.stocks.forEach((x) => (x.price = 1000));
  const flag = {
    symbol: '000001',
    date: s.date,
    price: 1000,
    closingVerified: true,
    isClosing52WeekHigh: true,
  };
  assert.equal(
    withVerifiedHighs(s, { date: s.date, stockHighlights: [null, flag] }).stocks[0].is52WeekHigh,
    true,
  );
  for (const delta of [{ closingVerified: false }, { price: 999 }, { date: '2026-12-09' }])
    assert.equal(
      withVerifiedHighs(s, { date: s.date, stockHighlights: [{ ...flag, ...delta }] }).stocks[0]
        .is52WeekHigh,
      undefined,
    );
  assert.deepEqual(sectorRelatedNews([{ items: {} }, { items: [null] }], s.stocks, s.date), []);
});
