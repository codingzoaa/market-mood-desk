import { sectorGroups, tradingWindow } from './sector-analysis.mjs';
import { canonicalSector, MIN_SECTOR_STOCKS } from './sector-classification.mjs';
import { marketSession, minutes } from './market-session.mjs';
export const LADDER_RULES = Object.freeze({
  minimum: MIN_SECTOR_STOCKS,
  thresholdPct: 3,
  days: 20,
});
const key = (s) => s.market + ':' + s.symbol + ':' + s.name;
const closed = (s) => {
  try {
    const at = new Date(s.stockAsOf || s.asOf);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(at)
      .replace(':', '');
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(at);
    return date === s.date && minutes(parts) >= minutes(marketSession(s.date).close);
  } catch {
    return false;
  }
};
export function buildSectorLadder(
  snapshots,
  date,
  sector,
  { by = 'turnover', scores = new Map(), sort = 'change' } = {},
) {
  const snap = snapshots.find((s) => s.date === date),
    group = sectorGroups(snap).find((g) => g.name === canonicalSector(sector));
  if (!group || group.count < LADDER_RULES.minimum)
    return { kind: 'empty', rows: [], count: group?.count || 0 };
  const members = [...group.stocks].sort(
    (a, b) =>
      (by === 'score'
        ? (scores.get(b.symbol) ?? -Infinity) - (scores.get(a.symbol) ?? -Infinity)
        : b.turnoverKRW - a.turnoverKRW) ||
      b.turnoverKRW - a.turnoverKRW ||
      a.symbol.localeCompare(b.symbol),
  );
  if (by === 'score' && !members.some((s) => Number.isFinite(scores.get(s.symbol))))
    return { kind: 'pending', rows: [], count: group.count };
  const leader = members[0],
    dates = tradingWindow(date, LADDER_RULES.days).reverse(),
    days = new Map(
      snapshots.filter(closed).map((s) => [s.date, new Map(s.stocks.map((x) => [key(x), x]))]),
    );
  let anchor = null;
  for (const d of dates) {
    const s = days.get(d)?.get(key(leader));
    if (Number.isFinite(s?.changePct) && s.changePct >= LADDER_RULES.thresholdPct) anchor = d;
  }
  const lag = (s) => {
    if (!anchor) return null;
    const window = dates.slice(dates.indexOf(anchor));
    for (let i = 0; i < window.length; i++) {
      const row = days.get(window[i])?.get(key(s));
      if (!Number.isFinite(row?.changePct)) return null;
      if (row.changePct >= LADDER_RULES.thresholdPct) return i;
    }
    return null;
  };
  const rows = members
    .slice(1)
    .map((s) => ({ ...s, gapPP: s.changePct - leader.changePct, lag: lag(s) }));
  rows.sort((a, b) =>
    sort === 'lag'
      ? (a.lag ?? Infinity) - (b.lag ?? Infinity) || b.changePct - a.changePct
      : b.changePct - a.changePct || b.turnoverKRW - a.turnoverKRW,
  );
  return {
    kind: null,
    leader,
    rows,
    count: group.count,
    anchor,
    coRise: (group.up / group.count) * 100,
    positive: group.up,
    resolution: '일별 마감 후 관측 · 인과관계 아님',
  };
}
