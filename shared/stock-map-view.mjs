import { getSector } from './sector-classification.mjs';
import { krxDayStatus, previousKrxTradingDay } from './krx-calendar.mjs';

/** Evidence labels describe provenance, never a probability of investment success. */
export function classificationBasis(stock) {
  const v = stock.verification;
  if (
    !getSector(stock) ||
    stock.reviewRequired ||
    /기타|미분류|검토|분류 대기/.test(stock.subSector || '')
  )
    return {
      kind: 'pending',
      label: '분류 검토',
      review: true,
      description: '분류 또는 세부 분류 근거 추가 확인 필요',
    };
  if (stock.manualEditedAt || stock.sharedEditedAt)
    return {
      kind: 'manual',
      label: '수동 수정',
      review: false,
      description: '사용자가 확인한 공통 분류 · 수정 이력에서 근거 확인',
    };
  if (v?.status === 'verified' && v.method === 'COMPANY_BUSINESS_REVIEW_V1')
    return {
      kind: 'business',
      label: '기업 사업 확인',
      review: false,
      description: `기업 공식 사업 자료 참고 · ${v.businessReviewedAt || v.checkedAt || ''}`,
    };
  if (v?.status === 'verified' && v.classificationMethod === 'LS_T1532_THEME_V1')
    return {
      kind: 'theme',
      label: 'LS 테마 참고',
      review: true,
      description: `LS 테마는 본업과 다를 수 있어 세부 검토 대상 · ${(v.lsThemes || []).join(' · ')}`,
    };
  if (v?.status === 'verified' && v.industry)
    return {
      kind: 'official',
      label: '공식 업종 확인',
      review: false,
      description: `공식 업종 ${v.industry} · 대분류와 완전히 일치하지 않을 수 있음`,
    };
  return {
    kind: 'unconfirmed',
    label: '근거 재확인',
    review: true,
    description: '기존 분류 유지 · 확인 가능한 분류 근거 추가 필요',
  };
}
export function safeBusinessSource(value, domains) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' && !u.username && !u.password && domains.includes(u.hostname)
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function pageWindow(total, requested, size = 50) {
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Math.floor(requested) || 1));
  return { page, pages, start: (page - 1) * size, end: Math.min(total, page * size) };
}
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const identity = (s) => `${s.market}:${s.symbol}:${s.name?.trim()}`;
const kstDate = (value) => {
  const n = Date.parse(value);
  return Number.isFinite(n) ? new Date(n + 9 * 3600000).toISOString().slice(0, 10) : null;
};
/** Only exact-date quotes and exact-identity history are joined. No backfill. */
export function stockMapQuotes(snapshots, date, details) {
  const result = new Map();
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return result;
  const days = new Map(
    snapshots
      .filter((s) => s.date <= date)
      .map((s) => [s.date, new Map(s.stocks.map((x) => [identity(x), x]))]),
  );
  const current = days.get(date);
  if (!current) return result;
  const caps =
    details?.date === date && kstDate(details?.heatmap?.asOf) === date
      ? new Map(details.heatmap.stocks.map((s) => [identity(s), s.marketCap]))
      : new Map();
  const dates = [];
  let cursor = date;
  for (let i = 0; i < 20; i++) {
    if (krxDayStatus(cursor) !== 'trading') break;
    dates.push(cursor);
    cursor = previousKrxTradingDay(cursor);
  }
  for (const [key, stock] of current) {
    const history = dates.map((d) => days.get(d)?.get(key)?.changePct);
    const return20 =
      dates.length === 20 && history.every(finite)
        ? (history.reduce((a, v) => a * (1 + v / 100), 1) - 1) * 100
        : null;
    result.set(stock.symbol, {
      name: stock.name,
      market: stock.market,
      changePct: finite(stock.changePct) ? stock.changePct : null,
      turnoverKRW: finite(stock.turnoverKRW) ? stock.turnoverKRW : null,
      marketCap: finite(caps.get(key)) ? caps.get(key) : null,
      return20,
    });
  }
  return result;
}
