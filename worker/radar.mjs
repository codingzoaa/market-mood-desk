import { tradingWindow } from '../shared/sector-analysis.mjs';
import { issuesAt, radarSample, radarRows } from '../shared/radar.mjs';
import { briefingStocks } from '../shared/market-briefing.mjs';
import { marketSession } from '../shared/market-session.mjs';
const prefix = 'radar:v1:';
export async function recordRadar(env, snapshot) {
  const { date } = snapshot,
    t = snapshot.stockAsOf || snapshot.asOf,
    close = Date.parse(date + 'T15:30:00+09:00');
  if (
    !Number.isFinite(Date.parse(t)) ||
    Date.parse(t) < close ||
    Date.parse(t) >= close + 300000 ||
    marketSession(date).shift ||
    !tradingWindow(date, 1).length
  )
    return;
  const news = await env.DB.prepare('SELECT payload FROM state WHERE id=?')
    .bind('market-briefing:v1:news:' + date)
    .first();
  if (!news) return;
  const feed = JSON.parse(news.payload),
    age = Date.parse(t) - Date.parse(feed.newsUpdatedAt);
  if (!(age >= 0 && age <= 45 * 60000) || !feed.news?.length) return;
  const stocks = briefingStocks(snapshot),
    issues = issuesAt(feed.news, t, stocks);
  if (!stocks.length || !issues.length) return;
  const sample = { date, asOf: t, newsAt: feed.newsUpdatedAt, groups: radarSample(stocks, issues) };
  await env.DB.prepare('INSERT OR IGNORE INTO state(id,payload) VALUES(?,?)')
    .bind(prefix + date, JSON.stringify(sample))
    .run();
}
export async function getRadar(env, date) {
  const days = tradingWindow(date, 21);
  if (!days.length) return { date, rows: [], samples: 0 };
  const { results } = await env.DB.prepare(
    'SELECT payload FROM state WHERE id IN (' + days.map(() => '?').join(',') + ')',
  )
    .bind(...days.map((d) => prefix + d))
    .all();
  const saved = new Map(
    results.map((r) => {
      const s = JSON.parse(r.payload);
      return [s.date, s];
    }),
  );
  return {
    date,
    asOf: saved.get(date)?.asOf,
    samples: saved.size,
    rows: radarRows(days.map((d) => saved.get(d))),
  };
}
