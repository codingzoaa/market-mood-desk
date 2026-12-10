import { getSector } from '../shared/sector-classification.mjs';
// All denominators are explicitly the captured ordinary-stock sample.
export function relativeReturn(stock, market) {
  return Number.isFinite(stock) && Number.isFinite(market) && market > -100
    ? 100 * ((1 + stock / 100) / (1 + market / 100) - 1)
    : null;
}
const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
const share = (v, t) => (t > 0 ? (100 * v) / t : null);
const index = (snap, market) =>
  market === 'KOSPI' ? snap.metrics.kospiChangePct : snap.metrics.kosdaqChangePct;
const valid = (s) =>
  Number.isFinite(s.changePct) && Number.isFinite(s.turnoverKRW) && s.turnoverKRW >= 0;
const sector = getSector;
const bound = (a, v, upper) => {
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (a[m] < v || (upper && a[m] === v)) lo = m + 1;
    else hi = m;
  }
  return lo;
};
const pctRank = (values, v) =>
  v == null || !values.length
    ? null
    : (50 * (bound(values, v, false) + bound(values, v, true))) / values.length;
export const LEADERSHIP_WEIGHTS = Object.freeze({
  rs1: 30,
  marketShare: 25,
  sectorRS: 20,
  sectorShare: 15,
  breadth: 10,
});
const key = (s) => s.market + ':' + s.symbol;
export function createLeadershipBuilder(snapshots, weights = LEADERSHIP_WEIGHTS) {
  const factors = Object.keys(LEADERSHIP_WEIGHTS).map((k) => [
    k,
    weights[k] ?? LEADERSHIP_WEIGHTS[k],
  ]);
  if (factors.some(([, w]) => !Number.isFinite(w) || w < 0))
    throw Error('INVALID_LEADERSHIP_WEIGHT');
  const totalWeight = factors.reduce((n, [, w]) => n + w, 0);
  const ordered = [...new Map(snapshots.map((s) => [s.date, s])).values()].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const stockMaps = new Map(ordered.map((s) => [s, new Map(s.stocks.map((x) => [key(x), x]))]));
  const cache = new Map();
  return (date) => {
    if (cache.has(date)) return cache.get(date);
    const result = calculateLeadership(ordered, date, factors, totalWeight, stockMaps);
    cache.set(date, result);
    return result;
  };
}
export function buildLeadership(snapshots, date, weights = LEADERSHIP_WEIGHTS) {
  return createLeadershipBuilder(snapshots, weights)(date);
}
function calculateLeadership(snapshots, date, factors, totalWeight, stockMaps) {
  const history = snapshots.filter((s) => s.date <= date);
  const today = history.at(-1);
  if (!today || today.date !== date)
    return { rows: [], sectors: [], count: 0, history: history.length };
  const stocks = today.stocks.filter(valid),
    total = stocks.filter((s) => sector(s)).reduce((s, x) => s + x.turnoverKRW, 0);
  const groups = new Map();
  for (const s of stocks) {
    const k = sector(s);
    if (k) {
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(s);
    }
  }
  const groupStats = new Map(
    [...groups].map(([name, ss]) => [
      name,
      {
        count: ss.length,
        turnover: ss.reduce((n, x) => n + x.turnoverKRW, 0),
        change: ss.reduce((n, x) => n + x.changePct, 0),
        positive: ss.filter((x) => x.changePct > 0).length,
      },
    ]),
  );
  const marketTotal = new Map(
    ['KOSPI', 'KOSDAQ'].map((m) => [
      m,
      stocks.filter((s) => s.market === m).reduce((a, s) => a + s.turnoverKRW, 0),
    ]),
  );
  const prev = history.at(-2);
  const prevStocks = prev?.stocks.filter(valid) || [];
  const prevTotals = new Map(
    ['KOSPI', 'KOSDAQ'].map((m) => [
      m,
      prevStocks.filter((s) => s.market === m).reduce((a, s) => a + s.turnoverKRW, 0),
    ]),
  );
  const rsN = (s, n) => {
    if (history.length < n) return null;
    const days = history.slice(-n);
    let a = 1,
      m = 1;
    for (const day of days) {
      const x = stockMaps.get(day).get(key(s));
      const v = index(day, s.market);
      if (
        !x ||
        !Number.isFinite(x.changePct) ||
        x.changePct <= -100 ||
        !Number.isFinite(v) ||
        v <= -100
      )
        return null;
      a *= 1 + x.changePct / 100;
      m *= 1 + v / 100;
    }
    return 100 * (a / m - 1);
  };
  const rows = stocks.map((s) => {
    const peers = groupStats.get(sector(s)),
      peerCount = peers?.count || 0,
      otherCount = Math.max(0, peerCount - 1);
    const groupTotal = peers?.turnover || 0;
    const marketShare = share(s.turnoverKRW, marketTotal.get(s.market));
    const p = prev && stockMaps.get(prev).get(key(s));
    const priorShare = p && valid(p) ? share(p.turnoverKRW, prevTotals.get(s.market)) : null;
    return {
      ...s,
      sector: sector(s),
      rs1: relativeReturn(s.changePct, index(today, s.market)),
      rs5: rsN(s, 5),
      rs20: rsN(s, 20),
      marketShare,
      shareDelta: marketShare != null && priorShare != null ? marketShare - priorShare : null,
      sectorRS: otherCount
        ? relativeReturn(s.changePct, (peers.change - s.changePct) / otherCount)
        : null,
      sectorShare: peerCount > 1 ? share(s.turnoverKRW, groupTotal) : null,
      breadth: otherCount
        ? (100 * (peers.positive - (s.changePct > 0 ? 1 : 0))) / otherCount
        : null,
      peerCount,
    };
  });
  const pools = Object.fromEntries(
    factors.map(([k]) => [
      k,
      rows
        .map((s) => s[k])
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
    ]),
  );
  for (const s of rows) {
    const available = factors.filter(([k, w]) => w > 0 && Number.isFinite(s[k]));
    const weight = available.reduce((n, [, w]) => n + w, 0);
    s.scoreCoverage = totalWeight > 0 ? (100 * weight) / totalWeight : 0;
    s.missingFactors = factors.filter(([k, w]) => w > 0 && !Number.isFinite(s[k])).map(([k]) => k);
    s.score =
      s.sector && weight > 0
        ? available.reduce((n, [k, w]) => n + (pctRank(pools[k], s[k]) * w) / weight, 0)
        : null;
  }
  rows.sort(
    (a, b) =>
      (b.score ?? -1) - (a.score ?? -1) ||
      b.turnoverKRW - a.turnoverKRW ||
      a.symbol.localeCompare(b.symbol),
  );
  let rank = 0;
  for (const s of rows) s.rank = s.score == null ? null : ++rank;
  const sectors = [...groups]
    .map(([name, ss]) => {
      const turnover = ss.reduce((a, x) => a + x.turnoverKRW, 0);
      return {
        name,
        count: ss.length,
        change: avg(ss.map((x) => x.changePct)),
        turnover,
        share: share(turnover, total),
        breadth: (100 * ss.filter((x) => x.changePct > 0).length) / ss.length,
        leaders: rows.filter((x) => x.sector === name).slice(0, 3),
      };
    })
    .sort((a, b) => b.turnover - a.turnover);
  return {
    rows,
    sectors,
    count: stocks.length,
    history: history.length,
    asOf: today.stockAsOf || today.asOf,
    source: today.source,
  };
}
