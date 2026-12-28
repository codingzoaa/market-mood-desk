import { globalQuoteSources, normalizeGlobalChart } from '../shared/market-indicator-quotes.mjs';
// 야후는 User-Agent가 없는 요청을 429로 거절합니다. Cloudflare Worker의 fetch는 기본값을 붙이지 않습니다.
export const YAHOO_HEADERS = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) MarketNote quotes', Accept: 'application/json' };
export async function collectGlobalQuotes(fetch = globalThis.fetch) {
  const rows = [],
    errors = [];
  let rateLimited = false;
  for (let offset = 0; offset < globalQuoteSources.length; offset += 3) {
    const results = await Promise.allSettled(
      globalQuoteSources.slice(offset, offset + 3).map(async (source) => {
        if (rateLimited) throw Error('RATE_LIMIT');
        const url = (host) =>
          'https://' + host + '/v8/finance/chart/' + encodeURIComponent(source.symbol) + '?interval=5m&range=' + (source.id === 'nasdaqFutures' ? '5d' : '1d');
        let r = await fetch(url('query1.finance.yahoo.com'), { headers: YAHOO_HEADERS, redirect: 'error', signal: AbortSignal.timeout(18000) }).catch(() => null);
        // query2 serves the same chart API; try it once when query1 fails or rate-limits.
        if (!r || !r.ok)
          r = await fetch(url('query2.finance.yahoo.com'), { headers: YAHOO_HEADERS, redirect: 'error', signal: AbortSignal.timeout(18000) });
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
