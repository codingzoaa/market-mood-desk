import { previousKrxTradingDay, krxDayStatus } from './krx-calendar.mjs';
import { sectorGroups } from './sector-analysis.mjs';
import { MIN_SECTOR_STOCKS } from './sector-classification.mjs';
import { fmtChange } from './change-display.mjs';
export const DAY_OVER_DAY_RULES = Object.freeze({ indexPP: 0.2, breadthPP: 5, maximumLines: 5 });
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
function flow(snapshot) {
  const d = snapshot?.details;
  if (d?.date !== snapshot?.date) return null;
  const x = d.flowsIntegrated;
  return x?.status === 'verified' && x.date === snapshot.date && x.scope === 'KRX+NXT' ? x : null;
}
export function buildDayOverDay(today, prev) {
  if (
    !today ||
    !prev ||
    krxDayStatus(today.date) !== 'trading' ||
    prev.date !== previousKrxTradingDay(today.date)
  )
    return { kind: 'empty', lines: [], missing: ['전 거래일 기록 없음'] };
  const lines = [],
    missing = [];
  for (const [key, label] of [
    ['kospiChangePct', '코스피'],
    ['kosdaqChangePct', '코스닥'],
  ]) {
    const a = today.metrics?.[key],
      b = prev.metrics?.[key];
    if (finite(a) && finite(b)) {
      if (Math.abs(a - b) + 1e-9 >= DAY_OVER_DAY_RULES.indexPP)
        lines.push(
          `${label} 등락률 ${fmtChange(b)} → ${fmtChange(a)} (전일 대비 ${fmtChange(a - b).replace('%', '%p')})`,
        );
    } else missing.push(label);
  }
  const a = flow(today),
    b = flow(prev);
  if (a && b) {
    for (const [key, label] of [
      ['foreign', '외국인'],
      ['institution', '기관'],
      ['individual', '개인'],
    ]) {
      const sum = (x) =>
        ['KOSPI', 'KOSDAQ'].every((m) => finite(x.segments?.[m]?.[key]))
          ? x.segments.KOSPI[key] + x.segments.KOSDAQ[key]
          : null;
      const x = sum(a),
        y = sum(b);
      if (finite(x) && finite(y) && x * y < 0)
        lines.push(
          `${label} 전일 ${y > 0 ? '순매수' : '순매도'}(${y > 0 ? '+' : ''}${y.toLocaleString('ko-KR')}억) → ${x > 0 ? '순매수' : '순매도'}(${x > 0 ? '+' : ''}${x.toLocaleString('ko-KR')}억) 전환 · KRX+NXT`,
        );
    }
  } else missing.push('동일 범위 KRX+NXT 수급');
  const top = (s) =>
      sectorGroups(s)
        .filter((x) => x.count >= MIN_SECTOR_STOCKS)
        .slice(0, 3)
        .map((x) => x.name),
    now = top(today),
    before = top(prev);
  if (now.length === 3 && before.length === 3) {
    const entered = now.filter((n) => !before.includes(n)),
      left = before.filter((n) => !now.includes(n));
    if (entered.length || left.length)
      lines.push(
        `종목 평균 TOP3 · ${entered.length ? '신규 ' + entered.join('·') : ''}${entered.length && left.length ? ' / ' : ''}${left.length ? '이탈 ' + left.join('·') : ''}`,
      );
  } else missing.push('TOP3 최소 3종목 표본');
  const breadth = (s) => {
      const x = s.metrics;
      return finite(x?.advances) && finite(x?.declines) && x.advances + x.declines > 0
        ? (x.advances / (x.advances + x.declines)) * 100
        : null;
    },
    x = breadth(today),
    y = breadth(prev);
  if (finite(x) && finite(y)) {
    if (Math.abs(x - y) >= DAY_OVER_DAY_RULES.breadthPP)
      lines.push(
        `상승 종목 비율 ${y.toFixed(2)}% → ${x.toFixed(2)}% · ${fmtChange(x - y).replace('%', '%p')}`,
      );
  } else missing.push('시장 전체 상승·하락 종목 수');
  // Only compare a fully verified common universe; missing flags never mean false.
  const highs = (s) =>
    s.stocks?.length && s.stocks.every((x) => typeof x.is52WeekHigh === 'boolean')
      ? s.stocks.filter((x) => x.is52WeekHigh).length
      : null;
  const same =
    today.stocks?.length === prev.stocks?.length &&
    today.stocks?.every((s) =>
      prev.stocks.some((p) => p.symbol === s.symbol && p.market === s.market && p.name === s.name),
    );
  if (same && highs(today) !== null && highs(prev) !== null) {
    const delta = highs(today) - highs(prev);
    if (delta)
      lines.push(
        `동일 표본 52주 신고가 ${highs(prev)} → ${highs(today)}종목 (${delta > 0 ? '+' : ''}${delta})`,
      );
  } else missing.push('동일 표본 52주 신고가 확인값');
  return {
    kind: null,
    lines: lines.slice(0, DAY_OVER_DAY_RULES.maximumLines),
    missing,
    sampleCounts: { today: today.stocks.length, prev: prev.stocks.length },
    comparisonDate: prev.date,
    totalLines: lines.length,
  };
}

/** Only verified closing-price flags for the exact quoted identity/date/price may enrich a sample. */
export function withVerifiedHighs(snapshot, payload) {
  if (!snapshot || payload?.date !== snapshot.date || !Array.isArray(payload.stockHighlights))
    return snapshot;
  const flags = new Map(
    payload.stockHighlights
      .filter(
        (x) =>
          x &&
          x.date === snapshot.date &&
          x.closingVerified === true &&
          typeof x.isClosing52WeekHigh === 'boolean',
      )
      .map((x) => [x.symbol, x]),
  );
  return {
    ...snapshot,
    stocks: snapshot.stocks.map((s) => {
      const x = flags.get(s.symbol);
      return x && x.price === s.price ? { ...s, is52WeekHigh: x.isClosing52WeekHigh } : s;
    }),
  };
}
