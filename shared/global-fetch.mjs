import { globalQuoteSources, normalizeGlobalChart } from '../shared/market-indicator-quotes.mjs';
export async function collectGlobalQuotes(fetch = globalThis.fetch) {
  const rows = [],
    errors = [];
  let rateLimited = false;
  for (let offset = 0; offset < globalQuoteSources.length; offset += 3) {
    const results = await Promise.allSettled(
      globalQuoteSources.slice(offset, offset + 3).map(async (source) => {
        if (rateLimited) throw Error('RATE_LIMIT');
        const r = await fetch(
          'https://query1.finance.yahoo.com/v8/finance/chart/' +
            encodeURIComponent(source.symbol) +
            '?interval=5m&range=1d',
          { redirect: 'error', signal: AbortSignal.timeout(18000) },
        );
        if (r.status === 429) {
          rateLimited = true;
          throw Error('RATE_LIMIT');
        }
        if (!r.ok) throw Error('HTTP_' + r.status);
        return normalizeGlobalChart(await r.json(), source);
      }),
    );
    for (let i = 0; i < results.length; i++) {
      const r = results[i],
        id = globalQuoteSources[offset + i].id;
      if (r.status === 'fulfilled') rows.push(r.value);
      else
        errors.push({
          id,
          error: /^(HTTP_\d+|RATE_LIMIT|QUOTE_[A-Z_]+|YIELD_UNIT)$/.test(r.reason?.message || '')
            ? r.reason.message
            : 'SOURCE_UNAVAILABLE',
        });
    }
  }
  return { rows, errors };
}
