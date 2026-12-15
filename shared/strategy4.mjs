import { withWilderRsi } from '../src/kospi-pension-signal-data.mjs';
export function simulate(
  rows,
  { rule = 'A', hold = 5, bps = 10, capital = 100, excluded = [] } = {},
) {
  if (
    !['A', 'B'].includes(rule) ||
    !Number.isInteger(hold) ||
    hold < 1 ||
    hold > 120 ||
    !Number.isFinite(bps) ||
    bps < 0 ||
    bps > 500 ||
    !(capital > 0 && Number.isFinite(capital))
  )
    throw Error('BAD_PARAMETERS');
  const cost = bps / 10000;
  let cash = capital,
    peak = cash,
    bottom = 0,
    peakIndex = 0,
    recovery = null,
    underwater = false,
    entry = null;
  const trades = [],
    curve = [];
  if (
    rows.some(
      (r, i) =>
        !Number.isFinite(r.kospiClose) || r.kospiClose <= 0 || (i && r.date <= rows[i - 1].date),
    )
  )
    throw Error('BAD_SERIES');
  const data = withWilderRsi(rows.map((r) => ({ ...r, close: r.kospiClose })));
  for (const [i, r] of data.entries()) {
    const s = data[i - 1],
      prev = data[i - 2];
    if (entry && i - entry.index === hold) {
      cash = entry.units * r.close * (1 - cost);
      trades.push({
        signal: entry.signal,
        start: entry.date,
        end: r.date,
        pct: 100 * (cash / entry.cash - 1),
      });
      entry = null;
    } else if (
      !entry &&
      s &&
      Number.isFinite(s.below20Pct) &&
      (rule === 'A'
        ? s.below20Pct >= 85 && s.rsi != null && s.rsi <= 35
        : prev?.below20Pct >= 90 && s.below20Pct < 90)
    ) {
      entry = {
        index: i,
        cash,
        units: cash / (r.close * (1 + cost)),
        date: r.date,
        signal: s.date,
      };
    }
    const value = entry ? entry.units * r.close : cash;
    if (value >= peak) {
      if (underwater) {
        recovery = i - peakIndex;
        underwater = false;
      }
      peak = value;
      peakIndex = i;
    }
    const draw = 100 * (value / peak - 1);
    if (draw < bottom) {
      bottom = draw;
      underwater = true;
      recovery = null;
    }
    curve.push(value);
  }
  const wins = trades.filter((t) => t.pct > 0),
    loss = trades.filter((t) => t.pct < 0);
  const mean = (a) => a.reduce((n, t) => n + t.pct, 0) / a.length;
  const missing = excluded.some((d) => d >= rows[0]?.date && d <= rows.at(-1)?.date);
  if (missing || !trades.length) return null;
  return {
    trades,
    curve,
    open: !!entry,
    mdd: bottom,
    recovery,
    win: (100 * wins.length) / trades.length,
    payoff: wins.length && loss.length ? -mean(wins) / mean(loss) : null,
    expectancy: mean(trades),
    total: 100 * (curve.at(-1) / capital - 1),
  };
}
