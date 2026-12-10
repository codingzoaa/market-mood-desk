import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectorTree, tileRectangles, changeColor } from '../shared/sector-treemap.mjs';
const stocks = [
  { symbol: 'A', name: 'A', market: 'KOSPI', sector: '반도체', subSector: '메모리' },
  { symbol: 'B', name: 'B', market: 'KOSDAQ', sector: '반도체', subSector: '장비' },
  { symbol: 'C', name: 'C', market: 'KOSPI', sector: '로봇', subSector: '부품' },
];
const quotes = new Map(
  stocks.map((x, i) => [
    x.symbol,
    { ...x, turnoverKRW: (i + 1) * 100, marketCap: 1000, changePct: i - 1 },
  ]),
);
test('treemap preserves sector/subsector/stock totals and switches weight metric', () => {
  const tree = sectorTree(stocks, quotes);
  assert.equal(tree.count, 3);
  assert.equal(tree.value, 600);
  assert.equal(tree.children.find((x) => x.name === '반도체').value, 300);
  assert.equal(sectorTree(stocks, quotes, 'marketCap').value, 3000);
  assert.throws(() => sectorTree(stocks, quotes, 'price'), /INVALID/);
});
test('unverified identities and unavailable sizes are excluded without equal-weight substitution', () => {
  const wrong = new Map(quotes);
  wrong.set('A', { ...quotes.get('A'), name: '다른 종목' });
  wrong.set('B', { ...quotes.get('B'), marketCap: null });
  wrong.set('C', { ...quotes.get('C'), marketCap: 0 });
  assert.equal(sectorTree(stocks, wrong, 'marketCap').count, 0);
  assert.equal(sectorTree(stocks, wrong, 'marketCap').missing, 3);
});
test('rectangles conserve area, stay bounded, and do not overlap', () => {
  const nodes = Array.from({ length: 50 }, (_, i) => ({ name: String(i), value: i + 1 }));
  const rects = tileRectangles(nodes, 0, 0, 1000, 560);
  assert.equal(rects.length, 50);
  const total = nodes.reduce((n, x) => n + x.value, 0);
  for (const r of rects) {
    assert.ok(Math.abs((r.width * r.height) / 560000 - r.node.value / total) < 1e-12);
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1000 + 1e-8 && r.y + r.height <= 560 + 1e-8);
  }
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i],
        b = rects[j];
      assert.ok(
        Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) < 1e-8 ||
          Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) < 1e-8,
      );
    }
  assert.deepEqual(tileRectangles([], 0, 0, 100, 100), []);
});
test('Korean market colors keep positive red and negative blue; missing values are grey', () => {
  assert.match(changeColor(1), /233,53,69/);
  assert.match(changeColor(-1), /45,112,229/);
  assert.equal(changeColor(null), '#e5e9e7');
});
