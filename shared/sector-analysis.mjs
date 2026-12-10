import { canonicalSector, getSector, MIN_SECTOR_STOCKS } from './sector-classification.mjs';
import { krxDayStatus, previousKrxTradingDay } from './krx-calendar.mjs';
export const SECTOR_STAGE_RULES = Object.freeze({
  minimum: MIN_SECTOR_STOCKS,
  baseline: 20,
  progressingDays: 3,
  hotDays: 5,
  turnoverMultiple: 2,
  rsSurgePP: 5,
});
export function sectorHref(name) {
  const sector = canonicalSector(name);
  return sector ? '#sectors/detail/' + encodeURIComponent(sector) : '#sectors';
}
export function sectorFromPath(path) {
  try {
    const raw = path.replace(/^#/, '');
    if (!raw.startsWith('sectors/detail/')) return null;
    const name = decodeURIComponent(raw.slice(15));
    return name.length <= 80 ? canonicalSector(name) : null;
  } catch {
    return null;
  }
}
export function tradingWindow(date, count) {
  const days = [];
  let d = date;
  for (let i = 0; i < count; i++) {
    if (krxDayStatus(d) !== 'trading') break;
    days.push(d);
    d = previousKrxTradingDay(d);
  }
  return days;
}
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
// Input snapshots must already be filtered with market.ts eligibleStocks; classification is shared.
export function sectorGroups(snapshot) {
  const groups = new Map();
  for (const s of snapshot?.stocks || []) {
    const name = getSector(s);
    if (!name || !finite(s.changePct) || !finite(s.turnoverKRW)) continue;
    const g = groups.get(name) || {
      name,
      stocks: [],
      turnoverKRW: 0,
      changePct: 0,
      up: 0,
      count: 0,
    };
    g.stocks.push(s);
    g.turnoverKRW += s.turnoverKRW;
    g.changePct += s.changePct;
    g.up += s.changePct > 0 ? 1 : 0;
    g.count++;
    groups.set(name, g);
  }
  return [...groups.values()]
    .map((g) => ({ ...g, changePct: g.changePct / g.count }))
    .sort(
      (a, b) =>
        b.changePct - a.changePct ||
        b.turnoverKRW - a.turnoverKRW ||
        a.name.localeCompare(b.name, 'ko'),
    );
}
export function classifySectorStage({ count, streak, turnoverMultiple, rs5, rs20, complete }) {
  const r = SECTOR_STAGE_RULES;
  if (count < r.minimum) return { kind: 'empty', label: '표본 부족' };
  if (!complete || ![turnoverMultiple, rs5, rs20].every(finite))
    return { kind: 'pending', label: '계산 대기' };
  if (streak >= r.hotDays && turnoverMultiple >= r.turnoverMultiple && rs5 - rs20 >= r.rsSurgePP)
    return { kind: null, label: '과열' };
  if (streak >= r.progressingDays && rs5 > 0) return { kind: null, label: '진행' };
  return { kind: null, label: streak > 0 && rs5 > 0 ? '초기' : '해당 없음' };
}
export function buildSectorAnalysis(snapshots, date, name) {
  const sector = canonicalSector(name),
    byDate = new Map(snapshots.map((s) => [s.date, s]));
  const group = sectorGroups(byDate.get(date)).find((g) => g.name === sector);
  if (!group)
    return {
      sector,
      group: null,
      stage: { kind: 'empty', label: '수집 종목 없음' },
      history: [],
      count: 0,
    };
  const dates = tradingWindow(date, 40),
    currentIds = new Set(group.stocks.map((s) => s.market + ':' + s.symbol + ':' + s.name));
  // Fixed selected-day constituents. Missing a constituent invalidates that day, not a zero return.
  const history = dates.map((d) => {
    const snap = byDate.get(d),
      rows = (snap?.stocks || []).filter((s) =>
        currentIds.has(s.market + ':' + s.symbol + ':' + s.name),
      );
    const complete =
      rows.length === currentIds.size &&
      rows.every((s) => finite(s.changePct) && finite(s.turnoverKRW));
    return {
      date: d,
      count: rows.length,
      complete,
      changePct: complete ? rows.reduce((a, s) => a + s.changePct, 0) / rows.length : null,
      turnoverKRW: complete ? rows.reduce((a, s) => a + s.turnoverKRW, 0) : null,
      benchmark: finite(snap?.metrics?.kospiChangePct) ? snap.metrics.kospiChangePct : null,
    };
  });
  const rs = (n, offset = 0) => {
    const rows = history.slice(offset, offset + n);
    if (rows.length !== n || rows.some((x) => !x.complete || !finite(x.benchmark))) return null;
    return (
      (rows.reduce((v, x) => v * (1 + x.changePct / 100), 1) -
        rows.reduce((v, x) => v * (1 + x.benchmark / 100), 1)) *
      100
    );
  };
  const baseline = history.slice(1, 21),
    average =
      baseline.length === 20 && baseline.every((x) => x.complete)
        ? baseline.reduce((v, x) => v + x.turnoverKRW, 0) / 20
        : null;
  const turnoverMultiple = average > 0 ? group.turnoverKRW / average : null,
    rs5 = rs(5),
    rs20 = rs(20);
  let streak = 0;
  for (const row of history) {
    if (!row.complete || !(row.changePct > 0)) break;
    streak++;
  }
  const streakCensored = streak === history.length || !history[streak]?.complete;
  return {
    sector,
    group,
    count: group.count,
    history: history
      .map((row, i) => ({ ...row, rs5: rs(5, i), rs20: rs(20, i) }))
      .slice(0, 21)
      .reverse(),
    streak,
    streakCensored,
    average,
    turnoverMultiple,
    rs5,
    rs20,
    stage: classifySectorStage({
      count: group.count,
      streak,
      turnoverMultiple,
      rs5,
      rs20,
      complete: dates.length >= 21 && baseline.every((x) => x.complete),
    }),
  };
}
