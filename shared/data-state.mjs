import { krxDayStatus, krxHolidayName } from './krx-calendar.mjs';
import { marketSession, minutes } from './market-session.mjs';
import { fmtMarketTime } from './market-time.mjs';
export const DATA_STATES = Object.freeze({
  empty: { label: '데이터 없음', icon: '∅', color: '#52635a', background: '#f0f3f1' },
  stale: { label: '수집 지연', icon: '◷', color: '#785005', background: '#fff3d6' },
  holiday: { label: '휴장', icon: '☾', color: '#52635a', background: '#f0f3f1' },
  pending: { label: '검증·집계 대기', icon: '◴', color: '#68508b', background: '#f2ecfa' },
  future: { label: '예정', icon: '◇', color: '#365d81', background: '#edf3fa' },
  error: { label: '불러오기 실패', icon: '!', color: '#a71f34', background: '#fff0f2' },
});
export function dateDataState(
  date,
  { hasData = false, failed = false, pending = false, now = new Date() } = {},
) {
  if (failed) return 'error';
  if (!date) return hasData ? null : 'empty';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
  let status;
  try {
    status = krxDayStatus(date);
  } catch {
    return 'error';
  }
  if (status === 'holiday' || status === 'weekend') return 'holiday';
  if (date > today) return 'future';
  if (hasData) return null;
  if (status === 'unknown') return 'pending';
  if (
    pending ||
    (date === today &&
      minutes(fmtMarketTime(now.toISOString(), 'time').replace(':', '')) >=
        minutes(marketSession(date).close))
  )
    return 'pending';
  return 'empty';
}
export function stateDateNote(date) {
  try {
    return krxHolidayName(date) || '';
  } catch {
    return '';
  }
}
