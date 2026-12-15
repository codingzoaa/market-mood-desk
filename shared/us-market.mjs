// https://www.nyse.com/trade/hours-calendars — US cash equities only.
const closed = new Set(
  '2026-01-01 2026-01-19 2026-02-16 2026-04-03 2026-05-25 2026-06-19 2026-07-03 2026-09-07 2026-11-26 2026-12-25 2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24'.split(
    ' ',
  ),
);
const half = new Set(['2026-11-27', '2026-12-24', '2027-11-26']);
export function nySession({ date, weekday, minute }) {
  if (['Sat', 'Sun'].includes(weekday)) return 'weekend';
  if (!/^202[67]-/.test(date)) return 'unknown';
  if (closed.has(date)) return 'holiday';
  return minute < 570
    ? 'pre'
    : minute < (half.has(date) ? 780 : 960)
      ? 'regular'
      : half.has(date)
        ? 'earlyClose'
        : 'post';
}
export const sectorFunds = {
  XLK: '기술',
  XLC: '통신서비스',
  XLY: '경기소비재',
  XLP: '필수소비재',
  XLF: '금융',
  XLI: '산업재',
  XLV: '헬스케어',
  XLE: '에너지',
  XLU: '유틸리티',
  XLRE: '부동산',
  XLB: '소재',
};
export const usExtras = {
  VIX: 'VIX (pt)',
  US2Y: '미국채 2년 (%)',
  DXY: '달러인덱스 (pt)',
  HG: '구리 (USD/lb)',
};
// Reserved for a contracted end-of-day feed. Never synthesize turnover from last price.
export function validateUSClose(batch, provider, now) {
  const fail = () => {
    throw Error('US_CLOSE_INVALID');
  };
  if (
    !provider ||
    batch?.provider !== provider ||
    !/^\d{4}-\d{2}-\d{2}$/.test(batch.date) ||
    !Array.isArray(batch.rows) ||
    batch.rows.length > 25
  )
    fail();
  const quoteDate = new Date(batch.date + 'T12:00Z');
  if (!Number.isFinite(+quoteDate) || quoteDate.toISOString().slice(0, 10) !== batch.date) fail();
  const allowed = new Set([...Object.keys(sectorFunds), ...Object.keys(usExtras)]);
  const seen = new Set();
  const rows = batch.rows.map(({ symbol, value, changePct, asOf, turnoverUSD }) => {
    const at = Date.parse(asOf);
    if (
      !Number.isFinite(at) ||
      at > +now ||
      +now - at > 8 * 86400000 ||
      !Number.isFinite(value) ||
      value <= 0 ||
      !Number.isFinite(changePct) ||
      changePct < -100 ||
      seen.has(symbol)
    )
      fail();
    const fmt = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const [day, time] = fmt.format(at).split(' ');
    if (
      day !== batch.date ||
      !['post', 'earlyClose'].includes(
        nySession({
          date: day,
          weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][quoteDate.getUTCDay()],
          minute: +time.slice(0, 2) * 60 + Number(time.slice(3)),
        }),
      )
    )
      fail();
    seen.add(symbol);
    if (allowed.has(symbol)) return { symbol, value, changePct, asOf };
    if (!/^[A-Z]{1,5}(\.[A-Z])?$/.test(symbol) || !Number.isFinite(turnoverUSD) || turnoverUSD <= 0)
      fail();
    return { symbol, value, changePct, asOf, turnoverUSD };
  });
  if (rows.filter((r) => r.turnoverUSD).length > 10) fail();
  return { date: batch.date, provider, rows };
}
