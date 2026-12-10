import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { valueChainWarnings } from '../shared/value-chain.mjs';
await build({
  entryPoints: [
    'src/market-temperature.tsx',
    'src/sector-ladder.tsx',
    'src/value-chain.tsx',
    'src/day-narrative.tsx',
  ],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'work/phase3-ui',
  packages: 'external',
  jsx: 'automatic',
});
const dom = new JSDOM('<div id="root"></div>', { url: 'https://market-note.test/' });
for (const k of [
  'window',
  'document',
  'HTMLElement',
  'Event',
  'MouseEvent',
  'location',
  'localStorage',
])
  globalThis[k] = dom.window[k];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react'),
  { createRoot } = await import('react-dom/client'),
  { act } = React;
const { default: Temperature } = await import('../work/phase3-ui/market-temperature.js'),
  { default: Ladder } = await import('../work/phase3-ui/sector-ladder.js'),
  { default: Chain } = await import('../work/phase3-ui/value-chain.js'),
  { default: Narrative } = await import('../work/phase3-ui/day-narrative.js');
const date = '2026-12-10',
  stocks = ['108490', '277810', '058610'].map((symbol, i) => ({
    symbol,
    name: ['로보티즈', '레인보우로보틱스', '에스피지'][i],
    market: 'KOSDAQ',
    sector: '로봇',
    themes: [],
    changePct: 4 + i,
    turnoverKRW: (3 - i) * 1e10,
    price: 1000,
  })),
  snapshot = { date, asOf: date + 'T16:10:00+09:00', stocks, metrics: {}, source: 'LS증권 KRX' };
const mount = async (Component, props, run) => {
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () => root.render(React.createElement(Component, props)));
    await run(root);
  } finally {
    await act(async () => root.unmount());
  }
};
test('market temperature exposes partial coverage and formula without calling live APIs in demo', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    throw Error();
  };
  const index = { asOf: snapshot.asOf, advances: 100, declines: 0, series: [] };
  await mount(
    Temperature,
    {
      snapshots: [snapshot],
      current: { ...snapshot, details: { date, indices: { KOSPI: index, KOSDAQ: index } } },
      demo: true,
    },
    async () => {
      assert.equal(document.querySelector('meter').value, 100);
      assert.match(document.body.textContent, /1\/4개 요소/);
      assert.match(document.body.textContent, /신저가 집계는 미연동/);
      assert.match(document.body.textContent, /참고용 · 투자 권유 아님/);
      assert.equal(calls, 0);
    },
  );
});
test('sector ladder toggles leader criteria, preserves members and opens stock details', async () => {
  let selected = null;
  await mount(
    Ladder,
    { snapshots: [snapshot], date, name: '로봇', onStock: (s) => (selected = s) },
    async () => {
      assert.equal(document.querySelectorAll('.sector-ladder li').length, 2);
      await act(async () => document.querySelector('.ladder-leader button').click());
      assert.equal(selected.symbol, '108490');
      const select = document.querySelector('select');
      await act(async () => {
        select.value = 'score';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      assert.match(document.querySelector('.sector-ladder').textContent, /기존 주도주 점수 1위/);
      assert.match(document.body.textContent, /인과관계/);
    },
  );
});
test('value chain only shows registry members and exact-date quote identities, marks uncertainty', async () => {
  await mount(
    Chain,
    { name: '로봇', registry: stocks, snapshots: [snapshot], date, onStock: () => {} },
    async () => {
      assert.equal(document.querySelectorAll('.value-chain-member').length, 2);
      assert.ok(document.querySelector('[aria-label="상승 4.00%"]'));
      assert.match(document.body.textContent, /사업영역 초안 · 검토 필요/);
      assert.ok(
        [...document.querySelectorAll('.value-chain-member a')].every(
          (a) => a.protocol === 'https:',
        ),
      );
    },
  );
  await mount(
    Chain,
    { name: '로봇', registry: [], snapshots: [snapshot], date, onStock: () => {} },
    async () => assert.equal(document.querySelectorAll('.value-chain-member').length, 0),
  );
});
test('narrative keeps absent sessions explicit and never fills unobserved time windows', async () => {
  await mount(Narrative, { date, observations: [] }, async () => {
    assert.equal(document.querySelectorAll('.day-narrative>ol>li').length, 5);
    assert.equal(document.querySelectorAll('.data-state-empty').length, 5);
    assert.match(document.body.textContent, /복원하지 않습니다/);
  });
});
test('curated value chain codes and company names match the existing registry', () => {
  const data = JSON.parse(readFileSync('src/data/value-chains.json', 'utf8')),
    rows = ['src/data/stock-map.json', 'src/data/stock-map-verified.json'].flatMap((p) => {
      const d = JSON.parse(readFileSync(p, 'utf8'));
      return Array.isArray(d) ? d : d.entries || [];
    });
  assert.deepEqual(valueChainWarnings(data, rows), []);
  assert.equal(data.sectors.length, 5);
  assert.ok(
    data.sectors
      .flatMap((s) => s.stages.flatMap((x) => x.members))
      .every((m) => m.sourceUrl.startsWith('https://')),
  );
});

test('historical temperature reads at most four dates concurrently and leaves missing fields empty', async () => {
  const { tradingWindow } = await import('../shared/sector-analysis.mjs');
  const dates = tradingWindow(date, 20);
  let active = 0,
    peak = 0,
    calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 1));
    active--;
    const day = new URL(url).searchParams.get('date');
    return Response.json({
      details: { date: day, asOf: day + 'T15:30:00+09:00', indices: {}, errors: {} },
    });
  };
  await mount(
    Temperature,
    {
      snapshots: dates.map((day) => ({ ...snapshot, date: day, asOf: day + 'T16:10:00+09:00' })),
      current: snapshot,
      demo: false,
    },
    async () => {
      await act(async () => await new Promise((r) => setTimeout(r, 50)));
      assert.equal(calls, 19);
      assert.ok(peak <= 4);
      assert.equal(document.querySelector('meter'), null);
      assert.match(document.body.textContent, /확인된 구성 요소가 없습니다/);
    },
  );
});
