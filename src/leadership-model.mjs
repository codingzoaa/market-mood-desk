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
const pctRank = (values, v) =>
  v == null || !values.length
    ? null
    : (100 * (values.filter((x) => x < v).length + 0.5 * values.filter((x) => x === v).length)) /
      values.length;
export function buildLeadership(snapshots, date) {
  const history = snapshots
    .filter((s) => s.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date));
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
      const x = day.stocks.find((x) => x.symbol === s.symbol && x.market === s.market);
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
    const peers = groups.get(sector(s)) || [],
      others = peers.filter((x) => x.symbol !== s.symbol);
    const groupTotal = peers.reduce((a, x) => a + x.turnoverKRW, 0);
    const marketShare = share(s.turnoverKRW, marketTotal.get(s.market));
    const p = prevStocks.find((x) => x.symbol === s.symbol && x.market === s.market);
    const priorShare = p ? share(p.turnoverKRW, prevTotals.get(s.market)) : null;
    return {
      ...s,
      sector: sector(s),
      rs1: relativeReturn(s.changePct, index(today, s.market)),
      rs5: rsN(s, 5),
      rs20: rsN(s, 20),
      marketShare,
      shareDelta: marketShare != null && priorShare != null ? marketShare - priorShare : null,
      sectorRS: others.length
        ? relativeReturn(s.changePct, avg(others.map((x) => x.changePct)))
        : null,
      sectorShare: peers.length > 1 ? share(s.turnoverKRW, groupTotal) : null,
      breadth: others.length
        ? (100 * others.filter((x) => x.changePct > 0).length) / others.length
        : null,
      peerCount: peers.length,
    };
  });
  const factors = [
    ['rs1', 30],
    ['marketShare', 25],
    ['sectorRS', 20],
    ['sectorShare', 15],
    ['breadth', 10],
  ];
  const pools = Object.fromEntries(
    factors.map(([k]) => [k, rows.map((s) => s[k]).filter(Number.isFinite)]),
  );
  for (const s of rows) {
    s.score = factors.every(([k]) => Number.isFinite(s[k]))
      ? factors.reduce((a, [k, w]) => a + (pctRank(pools[k], s[k]) * w) / 100, 0)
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
