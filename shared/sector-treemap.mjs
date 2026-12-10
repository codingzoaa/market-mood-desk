/** Hierarchy uses the same canonical classifications and identity-checked quotes as the table. */
export function sectorTree(stocks, quotes, metric = 'turnoverKRW') {
  if (!['turnoverKRW', 'marketCap'].includes(metric)) throw Error('INVALID_TREEMAP_METRIC');
  const sectors = new Map();
  let missing = 0;
  for (const stock of stocks) {
    const quote = quotes.get(stock.symbol);
    const value =
      quote?.name === stock.name && quote?.market === stock.market ? quote[metric] : null;
    if (!Number.isFinite(value) || value <= 0) {
      missing++;
      continue;
    }
    if (!sectors.has(stock.sector)) sectors.set(stock.sector, new Map());
    const subs = sectors.get(stock.sector);
    if (!subs.has(stock.subSector)) subs.set(stock.subSector, []);
    subs.get(stock.subSector).push({ ...stock, value, changePct: quote.changePct });
  }
  const children = [...sectors].map(([name, subs]) => ({
    name,
    children: [...subs].map(([name, children]) => ({
      name,
      children,
      value: children.reduce((n, x) => n + x.value, 0),
    })),
  }));
  for (const sector of children) sector.value = sector.children.reduce((n, x) => n + x.value, 0);
  return {
    children,
    missing,
    count: stocks.length - missing,
    value: children.reduce((n, x) => n + x.value, 0),
  };
}
/** Balanced binary rectangles conserve area and keep the parent hierarchy intact. */
export function tileRectangles(items, x, y, width, height) {
  const sorted = items
    .filter((n) => Number.isFinite(n.value) && n.value > 0)
    .slice()
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ko'));
  function split(nodes, x, y, w, h) {
    if (!nodes.length) return [];
    if (nodes.length === 1) return [{ node: nodes[0], x, y, width: w, height: h }];
    const total = nodes.reduce((n, v) => n + v.value, 0);
    let sum = 0,
      index = 0;
    while (index < nodes.length - 1 && sum < total / 2) {
      sum += nodes[index++].value;
    }
    const ratio = sum / total;
    return w >= h
      ? [
          ...split(nodes.slice(0, index), x, y, w * ratio, h),
          ...split(nodes.slice(index), x + w * ratio, y, w * (1 - ratio), h),
        ]
      : [
          ...split(nodes.slice(0, index), x, y, w, h * ratio),
          ...split(nodes.slice(index), x, y + h * ratio, w, h * (1 - ratio)),
        ];
  }
  return split(sorted, x, y, Math.max(0, width), Math.max(0, height));
}
export function changeColor(value) {
  if (!Number.isFinite(value)) return '#e5e9e7';
  const opacity = Math.min(0.9, 0.12 + Math.sqrt(Math.min(Math.abs(value), 30) / 30) * 0.78);
  return value > 0
    ? `rgba(233,53,69,${opacity})`
    : value < 0
      ? `rgba(45,112,229,${opacity})`
      : '#eef1ef';
}
