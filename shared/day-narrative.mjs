import { canonicalSector } from './sector-classification.mjs';
import { marketSession, minutes } from './market-session.mjs';
import { fmtChange } from './change-display.mjs';
export const NARRATIVE_RULES = Object.freeze({
  maxGapMinutes: 10,
  turnoverSurgeEok: 500,
  maxObservations: 192,
  maxLines: 5,
});
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const day = (at) => {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(at));
  } catch {
    return null;
  }
};
const clock = (at) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Seoul',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(at));
const min = (at) => {
  const s = clock(at);
  return Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
};
export function publicDayObservation(raw) {
  if (
    !raw ||
    typeof raw.asOf !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(raw.date) ||
    day(raw.asOf) !== raw.date
  )
    return null;
  const metrics = Object.fromEntries(
    ['kospi', 'kosdaq', 'kospiChangePct', 'kosdaqChangePct']
      .filter((k) => finite(raw.metrics?.[k]))
      .map((k) => [k, raw.metrics[k]]),
  );
  const leaders = (Array.isArray(raw.leaders) ? raw.leaders : [])
    .filter(
      (x) =>
        x &&
        /^[0-9A-Z]{6}$/.test(x.symbol) &&
        typeof x.name === 'string' &&
        finite(x.changePct) &&
        finite(x.turnoverKRW),
    )
    .slice(0, 10)
    .map((x) => ({
      symbol: x.symbol,
      name: x.name.slice(0, 80),
      market: ['KOSPI', 'KOSDAQ'].includes(x.market) ? x.market : undefined,
      sector: typeof x.sector === 'string' ? canonicalSector(x.sector.slice(0, 80)) : undefined,
      changePct: x.changePct,
      turnoverKRW: x.turnoverKRW,
    }));
  const sectors = (Array.isArray(raw.sectors) ? raw.sectors : [])
    .filter((x) => x && typeof x.name === 'string' && finite(x.change))
    .slice(0, 10)
    .map((x) => ({
      name: canonicalSector(x.name.slice(0, 80)),
      change: x.change,
      rank: finite(x.rank) ? x.rank : null,
      count: finite(x.count) ? x.count : null,
    }));
  return {
    date: raw.date,
    asOf: raw.asOf,
    metrics,
    leaders,
    sectors: sectors.filter((x) => x.name),
  };
}
export function buildDayNarrative(date, observations = [], flowHistory = []) {
  const session = marketSession(date),
    open = minutes(session.open),
    close = minutes(session.close),
    rows = [
      ...new Map(
        (Array.isArray(observations) ? observations : [])
          .map(publicDayObservation)
          .filter((x) => x?.date === date)
          .map((x) => [x.asOf, x]),
      ).values(),
    ]
      .sort((a, b) => Date.parse(a.asOf) - Date.parse(b.asOf))
      .slice(-NARRATIVE_RULES.maxObservations);
  const windows = [
    ['장전', 0, open],
    ['장 초반', open, open + 60],
    ['장중', open + 60, close - 60],
    ['장 후반', close - 60, close],
    ['마감 후', close, 1440],
  ];
  return windows.map(([label, start, end]) => {
    const points = rows.filter((p) => min(p.asOf) >= start && min(p.asOf) < end),
      flows = (Array.isArray(flowHistory) ? flowHistory : [])
        .filter((p) => day(p.asOf) === date && min(p.asOf) >= start && min(p.asOf) < end)
        .sort((a, b) => Date.parse(a.asOf) - Date.parse(b.asOf));
    const lines = [],
      first = points[0],
      last = points.at(-1),
      gap = points.some(
        (p, i) =>
          i &&
          Date.parse(p.asOf) - Date.parse(points[i - 1].asOf) >
            NARRATIVE_RULES.maxGapMinutes * 60000,
      );
    if (points.length >= 2) {
      for (const [key, name] of [
        ['kospiChangePct', '코스피'],
        ['kosdaqChangePct', '코스닥'],
      ])
        if (finite(first.metrics[key]) && finite(last.metrics[key]))
          lines.push(
            `${name} ${clock(first.asOf)} ${fmtChange(first.metrics[key])} → ${clock(last.asOf)} ${fmtChange(last.metrics[key])} (차이 ${fmtChange(last.metrics[key] - first.metrics[key]).replace('%', '%p')})`,
          );
      const before = first.sectors[0],
        after = last.sectors[0];
      if (before && after)
        lines.push(
          before.name === after.name
            ? `관측 표본 1위 섹터 ${after.name} 유지`
            : `관측 표본 1위 ${before.name} → ${after.name}`,
        );
      const old = new Map(first.leaders.map((s) => [s.symbol, s]));
      const surge = last.leaders
        .map((s) => ({
          ...s,
          delta:
            old.get(s.symbol)?.name === s.name
              ? s.turnoverKRW - old.get(s.symbol).turnoverKRW
              : null,
        }))
        .filter((s) => finite(s.delta) && s.delta >= NARRATIVE_RULES.turnoverSurgeEok * 1e8)
        .sort((a, b) => b.delta - a.delta)[0];
      if (surge)
        lines.push(
          `${surge.name} 관측 간 누적 거래대금 +${Math.round(surge.delta / 1e8).toLocaleString('ko-KR')}억`,
        );
    }
    for (const [key, name] of [
      ['foreign', '외국인'],
      ['institution', '기관'],
      ['individual', '개인'],
    ]) {
      for (let i = 1; i < flows.length; i++) {
        const a = flows[i - 1],
          b = flows[i];
        if (Date.parse(b.asOf) - Date.parse(a.asOf) > NARRATIVE_RULES.maxGapMinutes * 60000)
          continue;
        const sum = (p) =>
          ['KOSPI', 'KOSDAQ'].every((m) => finite(p.markets?.[m]?.[key]))
            ? p.markets.KOSPI[key] + p.markets.KOSDAQ[key]
            : null;
        const x = sum(a),
          y = sum(b);
        if (finite(x) && finite(y) && x * y < 0) {
          lines.push(
            `KRX 현물 ${name} ${clock(b.asOf)} ${y > 0 ? '순매수' : '순매도'} 전환 관측 (${x > 0 ? '+' : ''}${x}억 → ${y > 0 ? '+' : ''}${y}억)`,
          );
          break;
        }
      }
    }
    return {
      label,
      start,
      end,
      count: points.length,
      flowCount: flows.length,
      kind: points.length || flows.length ? 'partial' : 'empty',
      from: first?.asOf || flows[0]?.asOf,
      to: last?.asOf || flows.at(-1)?.asOf,
      gap,
      lines: lines.slice(0, NARRATIVE_RULES.maxLines),
    };
  });
}
