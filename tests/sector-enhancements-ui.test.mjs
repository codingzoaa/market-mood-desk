import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
await build({
  entryPoints: ['src/leadership-panel.tsx', 'src/sector-treemap.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'work/sector-enhancements',
  packages: 'external',
  jsx: 'automatic',
});
const dom = new JSDOM('<div id="root"></div>', { url: 'https://market-note.test/#leaders' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Event', 'MouseEvent'])
  globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react'),
  { act } = React,
  { createRoot } = await import('react-dom/client');
const { default: LeadershipPanel } =
  await import('../work/sector-enhancements/leadership-panel.js');
const { default: SectorTreemap } = await import('../work/sector-enhancements/sector-treemap.js');
const stocks = [
  {
    symbol: 'A',
    name: '삼성전자',
    market: 'KOSPI',
    sector: '반도체',
    subSector: '메모리',
    themes: [],
    changePct: 4,
    turnoverKRW: 100e8,
  },
  {
    symbol: 'B',
    name: '이랜시스',
    market: 'KOSDAQ',
    sector: '로봇',
    subSector: '부품',
    themes: [],
    changePct: 20,
    turnoverKRW: 50e8,
  },
];
const snapshots = [
  {
    date: '2026-12-10',
    asOf: '2026-12-10T15:30:00+09:00',
    source: '테스트',
    stocks,
    metrics: { kospiChangePct: 1, kosdaqChangePct: 2 },
  },
];
const click = async (el) => {
  assert.ok(el);
  await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};
test('leadership defaults to five columns, expands optional metrics and discloses partial scores', async () => {
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(
        React.createElement(LeadershipPanel, {
          snapshots,
          date: '2026-12-10',
          demo: false,
          onStock: () => {},
        }),
      ),
    );
    assert.equal(document.querySelectorAll('.leadership-rank-desktop th').length, 5);
    assert.match(
      document.querySelector('.leadership-rank-desktop').textContent,
      /일부 지표 · 55.0% 반영/,
    );
    await click(document.querySelector('.leadership-settings input[type=checkbox]'));
    assert.equal(document.querySelectorAll('.leadership-rank-desktop th').length, 6);
    const input = document.querySelector('[aria-label="rs1 가중치"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '0');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(input.value, '0');
    assert.match(document.querySelector('.leadership-rank-desktop').textContent, /35.7% 반영/);
  } finally {
    await act(async () => root.unmount());
  }
});
test('treemap links to sector details, changes size metric, and handles unavailable caps', async () => {
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(
        React.createElement(SectorTreemap, {
          stocks,
          quotes: new Map(stocks.map((x) => [x.symbol, x])),
          date: '2026-12-10',
        }),
      ),
    );
    assert.ok(document.querySelector('svg a[href="#stockmap/robot"]'));
    assert.equal(document.querySelectorAll('svg rect').length, 6);
    const select = document.querySelector('select');
    await act(async () => {
      select.value = 'marketCap';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(document.querySelector('svg'), null);
    assert.match(document.body.textContent, /확인된 자료가 없습니다/);
  } finally {
    await act(async () => root.unmount());
  }
});
