import test from 'node:test';
import assert from 'node:assert/strict';
import {
  temperatureInputs,
  calculateTemperature,
  temperatureHistory,
  clamp100,
  TEMPERATURE_RULES,
} from '../shared/market-temperature.mjs';
import {
  buildDayNarrative,
  publicDayObservation,
  NARRATIVE_RULES,
} from '../shared/day-narrative.mjs';
import { buildSectorLadder } from '../shared/sector-ladder.mjs';
import { valueChainWarnings, valueChainFor } from '../shared/value-chain.mjs';
const date = '2026-12-10',
  at = (time) => date + 'T' + time + ':00+09:00';
const s = (id, change = 5) => ({
  symbol: id,
  name: '기업' + id,
  market: 'KOSPI',
  sector: '로봇',
  themes: [],
  changePct: change,
  turnoverKRW: 1e10,
  price: 1000,
});
const snapshot = (day = date, changes = [5, 4, 3]) => ({
  date: day,
  asOf: day + 'T16:10:00+09:00',
  stocks: changes.map((v, i) => s(String(i + 1).padStart(6, '0'), v)),
  metrics: { kospiChangePct: 1 },
  source: 'LS증권 KRX',
});
const index = (up = 100, down = 0) => ({
  asOf: at('15:30'),
  advances: up,
  declines: down,
  series: [
    { time: '090000', value: 100 },
    { time: '153000', value: 101 },
  ],
});
test('temperature clamps extremes and renormalizes only finite available factors', () => {
  assert.equal(clamp100(-1), 0);
  assert.equal(clamp100(101), 100);
  assert.equal(clamp100(null), null);
  assert.equal(calculateTemperature({ breadth: 100, flows: 0 }).score, (100 * 35) / 60);
  assert.equal(calculateTemperature({ breadth: 0 }).label, '침체');
  assert.equal(calculateTemperature({ breadth: 100 }).label, '과열');
  assert.equal(calculateTemperature({}).score, null);
  assert.equal(calculateTemperature({ breadth: Infinity, flows: -1 }).count, 0);
  for (const { min, label } of TEMPERATURE_RULES.bands)
    assert.equal(calculateTemperature({ breadth: min }).label, label);
});
test('temperature requires both exchange counts, verified integrated flows and observed range; no fabricated highs', () => {
  const details = {
    date,
    indices: { KOSPI: index(), KOSDAQ: index() },
    flowsIntegrated: {
      date,
      asOf: at('15:30'),
      status: 'verified',
      scope: 'KRX+NXT',
      segments: {
        KOSPI: { foreign: 10000, institution: 0 },
        KOSDAQ: { foreign: 0, institution: 0 },
      },
    },
  };
  const result = temperatureInputs(snapshot(), details);
  assert.equal(result.values.breadth, 100);
  assert.equal(result.values.flows, 100);
  assert.equal(result.values.highs, null);
  assert.ok(Math.abs(result.values.volatility - 80) < 1e-9);
  assert.equal(result.samples.breadth, 200);
  assert.equal(result.samples.flows, 2);
  details.indices.KOSDAQ = index(0, 100);
  assert.equal(temperatureInputs(snapshot(), details).values.breadth, 50);
  details.flowsIntegrated.scope = 'KRX';
  assert.equal(temperatureInputs(snapshot(), details).values.flows, null);
  details.indices.KOSDAQ.asOf = '2026-12-09T15:30:00+09:00';
  assert.equal(temperatureInputs(snapshot(), details).values.breadth, null);
  assert.equal(
    temperatureInputs(snapshot(), { ...details, date: '2026-12-09' }).values.volatility,
    null,
  );
});
test('highs need explicit complete universe and dated low counts; absent lows never become zero', () => {
  const base = { date, asOf: at('15:30'), verified: true, highs: 10, lows: 0, sampleSize: 100 };
  assert.equal(temperatureInputs(snapshot(), null, base).values.highs, 100);
  assert.equal(
    temperatureInputs(snapshot(), null, { ...base, lows: undefined }).values.highs,
    null,
  );
  assert.equal(temperatureInputs(snapshot(), null, { ...base, sampleSize: 2 }).values.highs, null);
  assert.equal(
    temperatureInputs(snapshot(), null, { ...base, asOf: '2026-12-09T15:30:00+09:00' }).values
      .highs,
    null,
  );
});
test('temperature history preserves 20 actual trading slots including missing dates as null', () => {
  const rows = temperatureHistory(
    [snapshot()],
    date,
    new Map([[date, { date, indices: { KOSPI: index(), KOSDAQ: index() } }]]),
  );
  assert.equal(rows.length, 20);
  assert.equal(rows.at(-1).count, 2);
  assert.equal(rows[0].score, null);
  assert.ok(rows.every((r) => new Date(r.date + 'T12:00Z').getUTCDay() !== 0));
});
const obs = (time, change = 1, sector = '반도체', turnover = 1e10) => ({
  date,
  asOf: at(time),
  metrics: { kospiChangePct: change, kosdaqChangePct: 0 },
  leaders: [{ ...s('000001'), turnoverKRW: turnover }],
  sectors: [{ name: sector, change: 5, count: 3, rank: 1 }],
});
test('day narrative produces facts by session, respects gaps and never fills absent intervals', () => {
  const result = buildDayNarrative(date, [
    obs('09:00'),
    obs('09:05', 2, '로봇', 7e10),
    obs('14:35', 3),
  ]);
  assert.equal(result[0].kind, 'empty');
  assert.ok(result[1].lines.some((x) => x.includes('코스피') && x.includes('1.00%p')));
  assert.ok(result[1].lines.some((x) => x.includes('반도체 → 로봇')));
  assert.ok(result[1].lines.some((x) => x.includes('거래대금 +600억')));
  assert.equal(result[2].kind, 'empty');
  assert.equal(result[3].count, 1);
  assert.equal(result[3].lines.length, 0);
  assert.equal(result[4].kind, 'empty');
  const gap = buildDayNarrative(date, [obs('09:00'), obs('09:20')]);
  assert.equal(gap[1].gap, true);
});
test('flow sign changes are KRX-only observed flips, never over gaps or missing institution', () => {
  const point = (time, v) => ({
    asOf: at(time),
    markets: { KOSPI: { foreign: v, individual: 0 }, KOSDAQ: { foreign: 0, individual: 0 } },
  });
  let rows = buildDayNarrative(date, [], [point('09:00', -10), point('09:05', 20)]);
  assert.match(rows[1].lines[0], /KRX 현물 외국인 09:05 순매수 전환 관측/);
  assert.equal(rows[1].flowCount, 2);
  assert.equal(
    buildDayNarrative(date, [], [point('09:00', -10), point('09:30', 20)])[1].lines.length,
    0,
  );
  assert.equal(buildDayNarrative(date, [{ ...obs('09:00'), date: '2026-12-09' }])[1].count, 0);
});
test('public observation drops tokens, private paths, nested fields and nonnumeric metrics', () => {
  const row = publicDayObservation({
    ...obs('09:00'),
    token: 'PRIVATE',
    metrics: { kospiChangePct: 2, secret: 'PRIVATE', kosdaqChangePct: { private: 'PRIVATE' } },
    leaders: [{ ...s('000001'), sector: { private: 'PRIVATE' }, token: 'PRIVATE' }],
  });
  assert.doesNotMatch(JSON.stringify(row), /PRIVATE/);
  assert.equal(publicDayObservation({ date, asOf: 'bad' }), null);
  assert.equal(publicDayObservation({ date, asOf: { private: 'PRIVATE' } }), null);
});
test('special market session is based on shared open and close times', () => {
  const day = '2026-11-19',
    o = { ...obs('09:30'), date: day, asOf: day + 'T09:30:00+09:00' };
  const rows = buildDayNarrative(day, [o]);
  assert.equal(rows[0].count, 1);
  assert.equal(rows[1].start, 600);
  assert.equal(rows[3].end, 990);
});
test('sector ladder needs three stocks, has deterministic leader selection and dated daily lags', () => {
  const days = [
    snapshot('2026-12-08', [5, 1, 0]),
    snapshot('2026-12-09', [1, 4, 0]),
    snapshot(date, [2, 1, 4]),
  ];
  const model = buildSectorLadder(days, date, '로봇');
  assert.equal(model.leader.symbol, '000001');
  assert.equal(model.anchor, '2026-12-08');
  assert.equal(model.rows.find((s) => s.symbol === '000002').lag, 1);
  assert.equal(model.rows.find((s) => s.symbol === '000003').lag, 2);
  assert.equal(model.rows.find((s) => s.symbol === '000003').gapPP, 2);
  assert.equal(model.positive, 3);
  assert.equal(buildSectorLadder([snapshot(date, [5, 4])], date, '로봇').kind, 'empty');
  assert.equal(buildSectorLadder(days, date, '로봇', { by: 'score' }).kind, 'pending');
  assert.equal(
    buildSectorLadder(days, date, '로봇', { by: 'score', scores: new Map([['000003', 99]]) }).leader
      .symbol,
    '000003',
  );
});
test('ladder does not turn missing history or intraday observations into a lag', () => {
  const days = [snapshot('2026-12-08', [5, 1, 0]), snapshot(date, [2, 4, 4])];
  assert.equal(buildSectorLadder(days, date, '로봇').rows[0].lag, null);
  const intraday = snapshot();
  intraday.asOf = at('10:00');
  assert.equal(buildSectorLadder([intraday], date, '로봇').anchor, null);
});
test('value chain hides missing and mismatched registry codes, quotes only matching identities and flags missing sources', () => {
  const document = {
      sectors: [
        {
          sector: '로봇',
          stages: [
            {
              label: '부품',
              members: [
                { symbol: '000001', name: '기업000001', sourceUrl: 'https://example.com' },
                { symbol: '999999', name: '없음', sourceUrl: 'javascript:alert(1)' },
              ],
            },
          ],
        },
      ],
    },
    registry = [s('000001')];
  assert.equal(valueChainWarnings(document, registry).length, 2);
  const model = valueChainFor(
    document,
    '피지컬 AI/휴머노이드 로봇',
    registry,
    new Map([['000001', { name: '다른 회사', market: 'KOSPI', changePct: 5 }]]),
  );
  assert.equal(model.stages[0].members.length, 1);
  assert.equal(model.stages[0].members[0].changePct, null);
  assert.equal(valueChainFor(document, '반도체', registry), null);
});
