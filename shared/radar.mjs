import { groupBriefingNews } from './market-briefing.mjs';
import { mergeBriefingIssues } from './briefing-structure.mjs';
import { morningImportance } from './briefing-selection.mjs';
import { getSector } from './sector-classification.mjs';
export function issuesAt(news, cutoff, registry = []) {
  const end = Date.parse(cutoff);
  const rows = news.filter(
    (r) => Date.parse(r.published) > end - 86400000 && Date.parse(r.published) <= end,
  );
  return mergeBriefingIssues(groupBriefingNews(rows, { cutoff, registry }))
    .map((g) => ({ ...g, id: g.id.split('#')[0], score: morningImportance(g.title) }))
    .sort(
      (a, b) => b.score - a.score || Date.parse(b.firstPublished) - Date.parse(a.firstPublished),
    );
}
export function radarSample(stocks, issues) {
  const groups = new Map();
  for (const s of stocks) {
    const name = getSector(s);
    if (!name || !Number.isFinite(s.turnoverKRW) || s.turnoverKRW < 0) continue;
    if (!groups.has(name))
      groups.set(name, {
        name,
        symbols: [],
        amount: 0,
        count: issues.filter((x) => x.relatedThemes.includes(name)).length,
      });
    const g = groups.get(name);
    g.symbols.push(s.symbol);
    g.amount += s.turnoverKRW;
  }
  return [...groups.values()].map((g) => ({ ...g, symbols: g.symbols.sort().join(',') }));
}
export function radarRows(days) {
  return (days[0]?.groups || []).map((g) => {
    const prev = days.slice(1).map((d) => d?.groups.find((p) => p.name === g.name));
    const ratio = (k) => {
      if (
        prev.length !== 20 ||
        prev.some(
          (p) => !p || !Number.isFinite(p[k]) || (k === 'amount' && p.symbols !== g.symbols),
        )
      )
        return null;
      const total = prev.reduce((n, p) => n + p[k], 0);
      return total > 0 ? (g[k] * 20) / total : null;
    };
    return { name: g.name, count: g.count, a: ratio('count'), v: ratio('amount') };
  });
}
