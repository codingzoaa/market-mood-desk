import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { DATA_STATES, dateDataState } from '../shared/data-state.mjs';
import { fmtPct } from '../shared/format.mjs';
import {
  fmtChange,
  changeAria,
  flowLabel,
  heatTextColor,
  contrastRatio,
} from '../shared/change-display.mjs';
await build({
  entryPoints: ['src/data-state.tsx', 'src/change-pct.tsx'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: 'work/data-state-test',
  packages: 'external',
  jsx: 'automatic',
});
const { default: DataState } = await import('../work/data-state-test/data-state.js');
const { default: ChangePct } = await import('../work/data-state-test/change-pct.js');
test('all six data states retain a text label, icon and readable contrast', () => {
  for (const [kind, state] of Object.entries(DATA_STATES)) {
    const d = new JSDOM(
      renderToStaticMarkup(
        React.createElement(DataState, { kind, lastSuccessAt: '2026-12-09T16:10:00+09:00' }),
      ),
    ).window.document;
    assert.match(d.querySelector('[role=status]').textContent, new RegExp(state.label));
    assert.equal(d.querySelector('.data-state-icon').getAttribute('aria-hidden'), 'true');
    assert.ok(contrastRatio(state.color, state.background) >= 4.5);
    assert.equal(d.querySelectorAll('button').length, kind === 'error' ? 1 : 0);
  }
});
test('stale state always identifies last success or explicitly unknown time', () => {
  assert.match(
    renderToStaticMarkup(
      React.createElement(DataState, { kind: 'stale', lastSuccessAt: '2026-12-09T16:10:00+09:00' }),
    ),
    /12.09 16:10 KST/,
  );
  assert.match(
    renderToStaticMarkup(
      React.createElement(DataState, { kind: 'stale', lastSuccessAt: 'secret' }),
    ),
    /시각 미확인/,
  );
});
test('calendar states distinguish holiday, future, close-pending and missing history', () => {
  const now = new Date('2026-12-10T15:29:00+09:00');
  assert.equal(dateDataState('2026-12-25', { now }), 'holiday');
  assert.equal(dateDataState('2026-12-11', { now }), 'future');
  assert.equal(dateDataState('2026-12-10', { now }), 'empty');
  assert.equal(
    dateDataState('2026-12-10', { now: new Date('2026-12-10T15:30:00+09:00') }),
    'pending',
  );
  assert.equal(dateDataState('2026-12-09', { now }), 'empty');
  assert.equal(dateDataState('2026-12-10', { now, hasData: true }), null);
  assert.equal(
    dateDataState('2028-01-03', { now: new Date('2028-01-03T16:00:00+09:00') }),
    'pending',
  );
});
test('signed numeric formatting stays compatible while change cues and aria expose meaning', () => {
  assert.equal(fmtPct(2), '+2.00%');
  assert.equal(fmtChange(2), '+2.00% ▲');
  assert.equal(fmtChange(-2), '-2.00% ▼');
  assert.equal(fmtChange(0), '0.00% –');
  assert.equal(fmtChange(NaN), '—');
  for (const [value, label] of [
    [2, '상승 2.00%'],
    [-2, '하락 2.00%'],
    [0, '보합 0.00%'],
    [null, '자료 없음'],
  ]) {
    assert.equal(changeAria(value), label);
    const d = new JSDOM(renderToStaticMarkup(React.createElement(ChangePct, { value }))).window
      .document;
    assert.equal(d.querySelector('span').getAttribute('aria-label'), label);
  }
  assert.equal(flowLabel(-2), '순매도');
  assert.equal(flowLabel(2), '순매수');
});
test('heatmap text chooses black or white with AA contrast across the full grey scale', () => {
  for (let n = 0; n < 256; n++) {
    const color = '#' + n.toString(16).padStart(2, '0').repeat(3);
    assert.ok(contrastRatio(heatTextColor(color), color) >= 4.5);
  }
  for (const bg of [
    '#ef283a',
    '#d3293b',
    '#a53846',
    '#79414a',
    '#414954',
    '#3b5275',
    '#315c9d',
    '#245cca',
    '#1764ed',
  ])
    assert.ok(contrastRatio(heatTextColor(bg), bg) >= 4.5);
  assert.equal(heatTextColor('rgba(233,53,69,0.12)'), '#000000');
});
