import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { SECTOR_ETFS } from '../shared/sector-etfs.mjs';
await build({
  entryPoints: ['src/sector-detail.tsx', 'src/day-over-day.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'work/phase2-ui',
  packages: 'external',
  jsx: 'automatic',
});
const dom = new JSDOM('<div id="root"></div>', { url: 'https://market-note.test/#sectors' });
for (const key of [
  'window',
  'document',
  'HTMLElement',
  'Event',
  'MouseEvent',
  'location',
  'localStorage',
])
  globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react'),
  { act } = React,
  { createRoot } = await import('react-dom/client'),
  { default: Detail } = await import('../work/phase2-ui/sector-detail.js'),
  { default: Comparison } = await import('../work/phase2-ui/day-over-day.js');
const date = '2026-12-10',
  snapshot = {
    date,
    asOf: date + 'T15:30:00+09:00',
    stocks: Array.from({ length: 3 }, (_, i) => ({
      symbol: String(i + 1).padStart(6, '0'),
      name: '기업' + i,
      market: 'KOSPI',
      sector: '로봇',
      themes: [],
      changePct: i + 1,
      turnoverKRW: 1e10,
      price: 1000,
    })),
    metrics: { kospiChangePct: 1 },
    note: '',
    source: 'LS증권 KRX',
  };
const settle = async () => {
  await act(async () => await new Promise((r) => setTimeout(r, 20)));
};
test('hub renders same-date quotes, incomplete history, metadata-only news, safe ETF date and retries', async () => {
  let calls = 0,
    stale = false,
    selected = null;
  globalThis.fetch = async (url) => {
    calls++;
    return Response.json(
      String(url).includes('sector-etfs')
        ? {
            methodology: 'sector-etf-rs-v1',
            total: 20,
            benchmark: { symbol: '101' },
            date: stale ? '2026-12-09' : date,
            rows: SECTOR_ETFS.map((e) => ({
              ...e,
              status: 'READY',
              todayChangePct: 2,
              return5: 1,
              return20: 2,
              return60: 3,
              rs5: 1,
              rs20: 1,
              rs60: 1,
              rsComposite: 1,
              avgTurnover20: 1e9,
            })),
          }
        : {
            date,
            news: [
              {
                headline: '기업0 공시',
                source: '공식',
                published: date + 'T10:00:00+09:00',
                link: 'https://example.com/a',
                body: 'ARTICLE_BODY_MUST_NOT_APPEAR',
              },
            ],
          },
    );
  };
  const root = createRoot(document.getElementById('root'));
  const render = async (name) => {
    await act(async () =>
      root.render(
        React.createElement(Detail, {
          name,
          snapshots: [snapshot],
          date,
          demo: false,
          onStock: (s) => (selected = s),
        }),
      ),
    );
    await settle();
  };
  try {
    await render('로봇');
    assert.match(document.body.textContent, /계산 대기/);
    assert.match(document.body.textContent, /기업0 공시/);
    assert.doesNotMatch(document.body.textContent, /ARTICLE_BODY/);
    assert.equal(
      document.querySelectorAll('.sector-detail table')[0].querySelectorAll('tbody tr').length,
      3,
    );
    assert.match(document.querySelector('[aria-label="상승 1.00%"]').textContent, /▲/);
    await act(async () => document.querySelector('.sector-detail table button').click());
    assert.equal(selected.symbol, '000001');
    await render('반도체');
    assert.match(document.body.textContent, /수집 보통주가 없습니다/);
    assert.ok(document.querySelector('.data-state-empty'));
    assert.equal(document.querySelector('.data-state-pending'), null);
    assert.doesNotMatch(document.body.textContent, /기업0 공시/);
    stale = true;
    await render('로봇');
    assert.match(document.body.textContent, /선택 날짜의 ETF 기록을 확인하지 못했습니다/);
    stale = false;
    const retry = [...document.querySelectorAll('button')].find(
      (x) => x.textContent === '다시 시도',
    );
    await act(async () => retry.click());
    await settle();
    assert.doesNotMatch(document.body.textContent, /선택 날짜의 ETF 기록을 확인하지 못했습니다/);
    assert.ok(calls > 0);
  } finally {
    await act(async () => root.unmount());
  }
});
test('comparison tolerates initial empty state and does not request live data in demo mode', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error('should not fetch');
  };
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(React.createElement(Comparison, { snapshots: [], demo: true })),
    );
    assert.match(document.body.textContent, /직전 거래일/);
    await act(async () =>
      root.render(
        React.createElement(Comparison, { snapshots: [snapshot], current: snapshot, demo: true }),
      ),
    );
    assert.match(document.body.textContent, /2026-12-09/);
    assert.equal(calls, 0);
  } finally {
    await act(async () => root.unmount());
  }
});
