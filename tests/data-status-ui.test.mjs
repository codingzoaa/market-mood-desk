import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { publicHealthRows, observationCoverage } from '../shared/data-health.mjs';
await build({
  entryPoints: ['src/operations-panel.tsx', 'src/data-state.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'work/data-status-ui',
  packages: 'external',
  jsx: 'automatic',
});
const dom = new JSDOM('<div id="root"></div>', { url: 'https://market-note.test/#data-status' });
for (const key of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Event', 'MouseEvent'])
  globalThis[key] = dom.window[key];
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react'),
  { act } = React,
  { createRoot } = await import('react-dom/client');
const { default: Panel } = await import('../work/data-status-ui/operations-panel.js');
const { default: DataState } = await import('../work/data-status-ui/data-state.js');
const classification = {
  registry: [
    {
      symbol: '005930',
      name: '삼성전자',
      market: 'KOSPI',
      sector: '반도체',
      subSector: '메모리',
      themes: [],
    },
    {
      symbol: '999999',
      name: '미확인',
      market: 'KOSDAQ',
      sector: '기타',
      subSector: '기타',
      themes: [],
    },
  ],
  checkedAt: '2026-12-10T09:00:00+09:00',
  registryError: false,
};
const now = new Date('2026-12-10T10:00:00+09:00');
const payload = {
  version: 1,
  observedAt: now.toISOString(),
  observations: observationCoverage(['2026-12-09'], now),
  sources: publicHealthRows(
    {
      ls: {
        firstObservedAt: now.toISOString(),
        lastSuccessAt: now.toISOString(),
        lastAttemptAt: now.toISOString(),
        outcome: 'success',
      },
    },
    [],
    now,
  ),
};
const click = async (el) => {
  assert.ok(el);
  await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true })));
};
test('user status shows exclusive classification totals, missing days, unknown failure history and safe retries', async () => {
  let fail = false;
  globalThis.fetch = async () => {
    if (fail) throw Error('private-token=secret internal/path');
    return Response.json(payload);
  };
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(React.createElement(Panel, { classification, snapshots: [] })),
    );
    assert.match(
      document.querySelector('.data-status-kpis').textContent,
      /2종목.*1종목.*1종목.*50.00%/,
    );
    assert.equal(document.querySelectorAll('.data-status-table tbody tr').length, 7);
    assert.match(
      document.querySelector('.data-status-observations').textContent,
      /저장 관측일 1일/,
    );
    assert.equal(document.querySelectorAll('[aria-label="누락 관측일"] li').length, 19);
    assert.match(document.querySelector('.data-status-table').textContent, /미확인/);
    assert.match(document.querySelector('.data-status-table').textContent, /✓ 정상/);
    fail = true;
    await click(
      [...document.querySelectorAll('button')].find((x) => x.textContent === '상태 새로고침'),
    );
    assert.ok(document.querySelector('.user-data-status>.data-state-error'));
    assert.equal(document.body.textContent.includes('secret'), false);
    assert.equal(document.querySelectorAll('.data-status-ready').length, 0);
    fail = false;
    await click(document.querySelector('.user-data-status>.data-state-error button'));
    assert.equal(document.querySelector('.user-data-status>.data-state-error'), null);
    assert.ok(document.querySelector('.data-status-ready'));
  } finally {
    await act(async () => root.unmount());
  }
});
test('zero classification denominator is unavailable, never NaN or 100%', async () => {
  globalThis.fetch = async () => Response.json(payload);
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(
        React.createElement(Panel, { classification: { ...classification, registry: [] } }),
      ),
    );
    assert.match(document.querySelector('.data-status-kpis').textContent, /완료 비율—/);
    assert.doesNotMatch(document.querySelector('.data-status-kpis').textContent, /NaN|100.00%/);
  } finally {
    await act(async () => root.unmount());
  }
});
test('error retry is an operable button and preserves the provided callback', async () => {
  let clicks = 0;
  const root = createRoot(document.getElementById('root'));
  try {
    await act(async () =>
      root.render(React.createElement(DataState, { kind: 'error', onRetry: () => clicks++ })),
    );
    await click(document.querySelector('button'));
    assert.equal(clicks, 1);
  } finally {
    await act(async () => root.unmount());
  }
});
