import { krxDayStatus, previousKrxTradingDay } from './krx-calendar.mjs';
import { marketSession, minutes } from './market-session.mjs';
import { fmtMarketTime } from './market-time.mjs';
export const HEALTH_LIMITS = Object.freeze({
  intradayStaleMinutes: 10,
  afterCloseGraceMinutes: 30,
  globalStaleMinutes: 35,
  briefingMorningMinutes: 110,
  briefingIntradayMinutes: 65,
  failureDays: 7,
  attemptBucketMinutes: 5,
});
export const HEALTH_SOURCES = Object.freeze([
  { id: 'ls', label: 'LS증권 · 국내 시세', end: 'collectEnd' },
  { id: 'krx', label: 'KRX · 지수·현물 수급(LS 경유)', end: 'flowEnd' },
  { id: 'naver', label: '네이버증권 · 업종 히트맵', end: '2000' },
  { id: 'news', label: 'LS증권 · 종목 뉴스', end: '1700', start: '0850' },
  {
    id: 'briefing',
    label: '뉴스 · 장전·장중 브리핑',
    end: '2010',
    start: '0700',
    staleMinutes: HEALTH_LIMITS.briefingIntradayMinutes,
    morningGrace: true,
  },
  {
    id: 'events',
    label: '공식 일정 · 경제지표',
    end: '2010',
    start: '0700',
    staleMinutes: HEALTH_LIMITS.briefingIntradayMinutes,
    morningGrace: true,
  },
  { id: 'global', label: '글로벌 지표 · Yahoo Finance', always: true, staleMinutes: 35 },
]);
export const HEALTH_REASONS = Object.freeze({
  COLLECTION_FAILED: '수집 연결 또는 응답 검증 실패',
  PARTIAL_DATA: '일부 항목 수집 실패',
  SOURCE_UNAVAILABLE: '원본 소스 연결 실패',
  INVALID_RESPONSE: '응답 형식 검증 실패',
});
export const safeHealthReason = (code) =>
  Object.hasOwn(HEALTH_REASONS, code) ? code : 'COLLECTION_FAILED';
const timestamp = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T/.test(value) &&
  Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
const dayOf = (now) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
export function sourceHealthKind(source, head, now = new Date()) {
  if (!head?.firstObservedAt) return 'pending';
  if (head.outcome === 'failure') return 'error';
  if (!head.lastSuccessAt || !Number.isFinite(Date.parse(head.lastSuccessAt))) return 'pending';
  const age = (+now - Date.parse(head.lastSuccessAt)) / 60000;
  if (age < -2) return 'error';
  if (source.always)
    return age > (source.staleMinutes || HEALTH_LIMITS.globalStaleMinutes) ? 'stale' : null;
  const today = dayOf(now),
    status = krxDayStatus(today),
    clock = minutes(fmtMarketTime(now.toISOString(), 'time').replace(':', ''));
  if (status === 'unknown') return 'pending';
  const session = marketSession(today),
    start = minutes(source.start || session.open),
    end = minutes(session[source.end] || source.end);
  if (status === 'trading' && clock >= start && clock <= end)
    return age >
      (source.morningGrace && clock < 520
        ? HEALTH_LIMITS.briefingMorningMinutes
        : source.staleMinutes || HEALTH_LIMITS.intradayStaleMinutes)
      ? 'stale'
      : null;
  const expectedDate = status === 'trading' && clock > end ? today : previousKrxTradingDay(today);
  if (krxDayStatus(expectedDate) !== 'trading') return 'pending';
  const endTime = marketSession(expectedDate)[source.end] || source.end;
  const required =
    Date.parse(expectedDate + 'T' + endTime.slice(0, 2) + ':' + endTime.slice(2) + ':00+09:00') -
    HEALTH_LIMITS.afterCloseGraceMinutes * 60000;
  return Date.parse(head.lastSuccessAt) < required ? 'stale' : null;
}
export function observationCoverage(dates, now = new Date()) {
  const today = dayOf(now),
    session = marketSession(today),
    clock = minutes(fmtMarketTime(now.toISOString(), 'time').replace(':', ''));
  let cursor =
    krxDayStatus(today) === 'trading' && clock >= minutes(session.close)
      ? today
      : previousKrxTradingDay(today);
  const expected = [];
  for (let i = 0; i < 20; i++) {
    if (krxDayStatus(cursor) !== 'trading') break;
    expected.push(cursor);
    cursor = previousKrxTradingDay(cursor);
  }
  const valid = [
    ...new Set(dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today)),
  ].sort();
  const available = new Set(valid);
  return {
    count: valid.length,
    first: valid[0] || null,
    last: valid.at(-1) || null,
    expected,
    missing: expected.filter((d) => !available.has(d)),
    calendarComplete: expected.length === 20,
  };
}
export function publicHealthRows(heads, events, now = new Date()) {
  const cutoff = +now - HEALTH_LIMITS.failureDays * 86400000;
  return HEALTH_SOURCES.map((source) => {
    const raw =
        heads[source.id]?.firstObservedAt && timestamp(heads[source.id].firstObservedAt)
          ? heads[source.id]
          : null,
      head = raw
        ? {
            firstObservedAt: timestamp(raw.firstObservedAt),
            lastSuccessAt: timestamp(raw.lastSuccessAt),
            lastAttemptAt: timestamp(raw.lastAttemptAt),
            outcome: raw.outcome === 'failure' ? 'failure' : 'success',
            reason: raw.reason ? safeHealthReason(raw.reason) : null,
          }
        : null;
    const failed = events
      .filter(
        (e) =>
          e.source === source.id &&
          Number.isFinite(Date.parse(e.at)) &&
          Date.parse(e.at) >= cutoff &&
          Date.parse(e.at) <= +now,
      )
      .sort((a, b) => a.at.localeCompare(b.at));
    return {
      id: source.id,
      label: source.label,
      ...head,
      kind: sourceHealthKind(source, head, now),
      failureCount: head ? failed.length : null,
      historyComplete: !!head && Date.parse(head.firstObservedAt) <= cutoff,
      lastFailureAt: timestamp(failed.at(-1)?.at),
      lastFailureReason: failed.length ? safeHealthReason(failed.at(-1).reason) : null,
    };
  });
}
