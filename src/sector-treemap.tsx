import DataState from './data-state';
import {fmtChange} from '../shared/change-display.mjs';
import {heatTextColor} from '../shared/change-display.mjs';
import ChangePct from './change-pct';
import { useMemo, useState } from 'react';
import { sectorTree, tileRectangles, changeColor } from '../shared/sector-treemap.mjs';
import { fmtPct } from '../shared/format.mjs';
import { sectorNoteHref } from './sector-notes.mjs';
import type { StockMapEntry } from './stock-map';

const money = (n: number) =>
  Number.isFinite(n) ? (n / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '억' : '—';
export default function SectorTreemap({
  stocks,
  quotes,
  date,
}: {
  stocks: StockMapEntry[];
  quotes: Map<string, any>;
  date?: string;
}) {
  const [metric, setMetric] = useState('turnoverKRW');
  const [selected, setSelected] = useState<string | null>(null);
  const tree = useMemo(() => sectorTree(stocks, quotes, metric), [stocks, quotes, metric]);
  const sectors = useMemo(() => tileRectangles(tree.children, 0, 0, 1000, 560), [tree]);
  const all = tree.children.flatMap((s) => s.children.flatMap((x) => x.children));
  const active = all.find((s) => s.market + ':' + s.symbol === selected);
  return (
    <section className="panel sector-treemap" aria-label="종목 섹터 트리맵">
      <div className="sector-treemap-toolbar">
        <h3>대분류 → 세부섹터 → 종목</h3>
        <label>
          크기 기준{' '}
          <select
            aria-label="트리맵 크기 기준"
            value={metric}
            onChange={(e) => setMetric(e.target.value)}
          >
            <option value="turnoverKRW">거래대금</option>
            <option value="marketCap">시가총액</option>
          </select>
        </label>
      </div>
      <p className="sector-map-ledger">
        {date || '기준일 자료 없음'} · {tree.count}/{stocks.length}종목 표시 · 금액 미확인·0 이하{' '}
        {tree.missing}종목 제외 · 상승 빨강 / 하락 파랑 / 보합·미확인 회색 · 선택하면 섹터 상세로
        이동
      </p>
      {!tree.count ? (
        <DataState kind="empty">선택한 크기 기준의 확인된 자료가 없습니다. 종목별 보기에서 분류를 확인할 수 있습니다.</DataState>
      ) : (
        <div className="sector-treemap-scroll">
          <svg
            viewBox="0 0 1000 560"
            role="group"
            aria-label="섹터별 면적은 선택 금액, 색은 당일 등락률"
          >
            {sectors.map((r) => (
              <g key={r.node.name}>
                <rect
                  x={r.x}
                  y={r.y}
                  width={r.width}
                  height={r.height}
                  fill="#f1f5f2"
                  stroke="white"
                  strokeWidth="3"
                />
                <a href={sectorNoteHref(r.node.name)} aria-label={r.node.name + ' 자료 상세 보기'}>
                  <title>
                    {r.node.name} · {money(r.node.value)}
                  </title>
                  {r.width > 75 && r.height > 50 && (
                    <text x={r.x + 5} y={r.y + 15} fontSize="12" fontWeight="700" fill="#173c32">
                      {r.node.name}
                    </text>
                  )}
                </a>
                {tileRectangles(
                  r.node.children,
                  r.x + Math.min(2, r.width / 10),
                  r.y + (r.height > 50 ? 22 : 0),
                  r.width - Math.min(4, r.width / 5),
                  Math.max(0, r.height - (r.height > 50 ? 24 : 0)),
                )
                  .filter((s) => s.width > 0 && s.height > 0)
                  .map((sub) => (
                    <g key={sub.node.name}>
                      <rect
                        x={sub.x}
                        y={sub.y}
                        width={sub.width}
                        height={sub.height}
                        fill="#dce7df"
                      />
                      {sub.width > 100 && sub.height > 35 && (
                        <text x={sub.x + 3} y={sub.y + 12} fontSize="11" fill="#304e3d">
                          {sub.node.name}
                        </text>
                      )}
                      {tileRectangles(
                        sub.node.children,
                        sub.x,
                        sub.y + (sub.height > 35 ? 15 : 0),
                        sub.width,
                        Math.max(0, sub.height - (sub.height > 35 ? 15 : 0)),
                      ).map((cell) => (
                        <a
                          key={cell.node.market + ':' + cell.node.symbol}
                          href={sectorNoteHref(r.node.name)}
                          onMouseEnter={() =>
                            setSelected(cell.node.market + ':' + cell.node.symbol)
                          }
                          onFocus={() => setSelected(cell.node.market + ':' + cell.node.symbol)}
                          aria-label={`${cell.node.name} ${fmtPct(cell.node.changePct)} ${money(cell.node.value)} · ${r.node.name} 상세`}
                        >
                          <title>
                            {cell.node.name} · {sub.node.name} · {fmtChange(cell.node.changePct)} ·{' '}
                            {money(cell.node.value)}
                          </title>
                          <rect
                            x={cell.x}
                            y={cell.y}
                            width={cell.width}
                            height={cell.height}
                            fill={changeColor(cell.node.changePct)}
                            stroke="white"
                            strokeWidth="1"
                          />
                          {cell.width > 72 && cell.height > 32 && (
                            <>
                              <text x={cell.x + 4} y={cell.y + 14} fontSize="12" fill={heatTextColor(changeColor(cell.node.changePct),'#dce7df')}>
                                {cell.node.name.length > Math.floor(cell.width / 12)
                                  ? cell.node.name.slice(0, Math.floor(cell.width / 12) - 1) + '…'
                                  : cell.node.name}
                              </text>
                              <text x={cell.x + 4} y={cell.y + 29} fontSize="11" fill={heatTextColor(changeColor(cell.node.changePct),'#dce7df')}>
                                {fmtChange(cell.node.changePct)}
                              </text>
                            </>
                          )}
                        </a>
                      ))}
                    </g>
                  ))}
              </g>
            ))}
          </svg>
        </div>
      )}
      <p className="sector-treemap-selection" role="status">
        {active
          ? `${active.name} · ${active.sector} / ${active.subSector} · ${fmtPct(active.changePct)} · ${money(active.value)}`
          : '종목에 마우스를 올리거나 Tab으로 이동하면 상세 값이 표시됩니다.'}
      </p>
    </section>
  );
}
