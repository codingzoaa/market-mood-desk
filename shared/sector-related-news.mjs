export function sectorRelatedNews(payloads, stocks, date) {
  const start = Date.parse(date + 'T00:00:00+09:00') - 6 * 86400000,
    end = Date.parse(date + 'T23:59:59.999+09:00'),
    seen = new Set(),
    rows = [];
  for (const data of payloads)
    for (const item of Array.isArray(data?.items)
      ? data.items
      : Array.isArray(data?.news)
        ? data.news
        : []) {
      if (
        !item ||
        typeof item.headline !== 'string' ||
        item.headline.length > 1000 ||
        typeof item.source !== 'string' ||
        !item.source.trim()
      )
        continue;
      if (
        !stocks.some(
          (s) =>
            (Array.isArray(item.symbols) && item.symbols.includes(s.symbol)) ||
            (s.name.length >= 2 && item.headline.includes(s.name)),
        )
      )
        continue;
      const time = Date.parse(item.published);
      if (!Number.isFinite(time) || time < start || time > end) continue;
      let url;
      try {
        url = new URL(item.link);
      } catch {
        continue;
      }
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const key = item.headline.trim();
      if (seen.has(key)) continue;
      seen.add(key);
      // Deliberately retain only redistributable headline metadata, never article text.
      rows.push({
        headline: key,
        link: url.href,
        source: item.source.slice(0, 100),
        published: item.published,
      });
    }
  return rows.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}
