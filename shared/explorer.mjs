import { previousKrxTradingDay, krxDayStatus } from './krx-calendar.mjs';
import { getSector } from './sector-classification.mjs';
import { closeStrongStocks } from '../src/leader-card-model.mjs';
const valid = (s) =>
  Number.isFinite(s?.changePct) && Number.isFinite(s.turnoverKRW) && s.turnoverKRW >= 0;
const key = (s) => [s.market, s.symbol, s.name].join('/');
export function movements(current, prior) {
  const result = new Map();
  if (
    !current ||
    !prior ||
    krxDayStatus(current.date) !== 'trading' ||
    previousKrxTradingDay(current.date) !== prior.date ||
    prior.source !== current.source
  )
    return result;
  const old = new Map(prior.stocks.filter(valid).map((s) => [key(s), s]));
  for (const s of current.stocks.filter(valid)) {
    const before = old.get(key(s));
    if (!before) continue;
    const a = closeStrongStocks([before]).length,
      b = closeStrongStocks([s]).length;
    result.set(s.symbol, b > a ? '신규' : b < a ? '이탈' : b ? '유지' : '해당 없음');
  }
  return result;
}
export function filterExplorer(
  rows,
  { query = '', market = '', sector = '', category = '', sort = 'turnoverKRW', stars = [] },
) {
  return rows
    .filter(
      (s) =>
        (!market || market === s.market) &&
        (!sector || getSector(s) === sector) &&
        (s.name + s.symbol).toLowerCase().includes(query.trim().toLowerCase()) &&
        (!category ||
          {
            강세: s.changePct >= 4,
            주도주: closeStrongStocks([s]).length > 0,
            관심: stars.includes(s.symbol),
            신규: s.move === '신규',
            이탈: s.move === '이탈',
            'RS20 양수': s.rs20 > 0,
            '역사적 신고가': s.isAllTimeHigh,
            '52주 신고가': s.is52WeekHigh,
            상한가: s.isLimitUp,
          }[category]),
    )
    .sort(
      (a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || a.symbol.localeCompare(b.symbol),
    );
}
