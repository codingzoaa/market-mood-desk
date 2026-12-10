import { tradingWindow } from './sector-analysis.mjs';
export const TEMPERATURE_RULES = Object.freeze({
  weights: { breadth: 35, highs: 25, flows: 25, volatility: 15 },
  flowFullScaleEok: 10000,
  rangeFullScalePct: 5,
  bands: [
    { min: 80, label: '과열' },
    { min: 60, label: '강세' },
    { min: 40, label: '중립' },
    { min: 20, label: '약세' },
    { min: 0, label: '침체' },
  ],
});
export const finite = (v) => typeof v === 'number' && Number.isFinite(v);
export const clamp100 = (v) => (finite(v) ? Math.max(0, Math.min(100, v)) : null);
const dateOf = (at) => {
  try {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(at));
  } catch {
    return null;
  }
};
export function temperatureInputs(snapshot, details, highLow) {
  const date = snapshot?.date,
    d = details?.date === date ? details : null,
    result = { breadth: null, highs: null, flows: null, volatility: null },
    samples = {},
    asOf = {};
  const boards = ['KOSPI', 'KOSDAQ'];
  if (
    d &&
    boards.every(
      (k) =>
        dateOf(d.indices?.[k]?.asOf) === date &&
        finite(d.indices[k].advances) &&
        d.indices[k].advances >= 0 &&
        finite(d.indices[k].declines) &&
        d.indices[k].declines >= 0,
    )
  ) {
    const up = boards.reduce((n, k) => n + d.indices[k].advances, 0),
      down = boards.reduce((n, k) => n + d.indices[k].declines, 0);
    if (up + down > 0) {
      result.breadth = (100 * up) / (up + down);
      samples.breadth = up + down;
      asOf.breadth = boards.map((k) => d.indices[k].asOf).sort()[0];
    }
  }
  // Explicit complete-universe counts only. Missing low flags never imply zero lows.
  if (
    highLow &&
    highLow.date === date &&
    highLow.verified === true &&
    dateOf(highLow.asOf) === date &&
    Number.isInteger(highLow.highs) &&
    highLow.highs >= 0 &&
    Number.isInteger(highLow.lows) &&
    highLow.lows >= 0 &&
    highLow.highs + highLow.lows > 0 &&
    Number.isInteger(highLow.sampleSize) &&
    highLow.sampleSize >= highLow.highs + highLow.lows
  ) {
    result.highs = (100 * highLow.highs) / (highLow.highs + highLow.lows);
    samples.highs = highLow.sampleSize;
    asOf.highs = highLow.asOf;
  }
  const f = d?.flowsIntegrated;
  if (
    f?.status === 'verified' &&
    f.scope === 'KRX+NXT' &&
    f.date === date &&
    dateOf(f.asOf) === date &&
    boards.every((k) => finite(f.segments?.[k]?.foreign) && finite(f.segments?.[k]?.institution))
  ) {
    const net = boards.reduce((n, k) => n + f.segments[k].foreign + f.segments[k].institution, 0);
    result.flows = clamp100(50 + (50 * net) / TEMPERATURE_RULES.flowFullScaleEok);
    samples.flows = 2;
    asOf.flows = f.asOf;
  }
  const index = d?.indices?.KOSPI;
  const series = (index?.series || []).filter(
    (p) => finite(p.value) && p.value > 0 && /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(p.time),
  );
  if (dateOf(index?.asOf) === date && new Set(series.map((p) => p.time)).size >= 2) {
    const values = series.map((p) => p.value),
      range = (Math.max(...values) / Math.min(...values) - 1) * 100;
    result.volatility = clamp100(100 - (range / TEMPERATURE_RULES.rangeFullScalePct) * 100);
    samples.volatility = series.length;
    asOf.volatility = index.asOf;
  }
  return {
    values: result,
    samples,
    asOf,
    volatilityBasis: 'VKOSPI 미연동 · 코스피 수집 구간 고저 변동폭 대체',
  };
}
export function calculateTemperature(values) {
  const w = TEMPERATURE_RULES.weights,
    available = Object.keys(w).filter(
      (k) => finite(values?.[k]) && values[k] >= 0 && values[k] <= 100,
    ),
    total = available.reduce((n, k) => n + w[k], 0),
    score = total ? available.reduce((n, k) => n + (values[k] * w[k]) / total, 0) : null;
  return {
    score,
    label: score === null ? '계산 대기' : TEMPERATURE_RULES.bands.find((b) => score >= b.min).label,
    count: available.length,
    available,
    missing: Object.keys(w).filter((k) => !available.includes(k)),
    weights: Object.fromEntries(available.map((k) => [k, (w[k] / total) * 100])),
  };
}
export function temperatureHistory(snapshots, date, detailsByDate = new Map()) {
  const byDate = new Map(snapshots.map((s) => [s.date, s]));
  return tradingWindow(date, 20)
    .reverse()
    .map((day) => {
      const s = byDate.get(day),
        inputs = temperatureInputs(s, detailsByDate.get(day) || s?.details);
      return { date: day, ...calculateTemperature(inputs.values) };
    });
}
