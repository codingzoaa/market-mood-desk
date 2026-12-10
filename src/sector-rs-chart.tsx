import { useState, type RefObject } from 'react';
import { fmtPct } from '../shared/format.mjs';
import { niceFiveTicks } from '../shared/investor-chart.mjs';
const pp = (n: number) => fmtPct(n).replace('%', '%p');
const phases = [
  ['강세 지속', '#26876d'],
  ['둔화', '#e49a38'],
  ['개선 중', '#3977e8'],
  ['약세 지속', '#a5aeb8'],
] as const;
const phase = (r: any) => (r.rs20 >= 0 ? (r.rs5 >= 0 ? 0 : 1) : r.rs5 >= 0 ? 2 : 3);
export default function SectorRsChart({
  rows,
  selected,
  onSelect,
  chartRef,
}: {
  rows: any[];
  selected: any;
  onSelect: (symbol: string) => void;
  chartRef: RefObject<SVGSVGElement | null>;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const xTicks = niceFiveTicks(
      rows.map((r) => r.rs20),
      { includeZero: true, minStep: 0.5 },
    ),
    yTicks = niceFiveTicks(
      rows.map((r) => r.rs5),
      { includeZero: true, minStep: 0.5 },
    );
  const W = 650,
    H = 330,
    L = 64,
    R = 24,
    T = 32,
    B = 44,
    x = (v: number) => L + ((v - xTicks[0]) / (xTicks[4] - xTicks[0])) * (W - L - R),
    y = (v: number) => H - B - ((v - yTicks[0]) / (yTicks[4] - yTicks[0])) * (H - T - B);
  const sorted = [...rows].sort(
    (a, b) =>
      (b.rsComposite ?? b.rs20) - (a.rsComposite ?? a.rs20) || a.symbol.localeCompare(b.symbol),
  );
  const labels = new Set(
    [...sorted.slice(0, 2), ...sorted.slice(-2), selected].filter(Boolean).map((r) => r.symbol),
  );
  const focused = rows.find((r) => r.symbol === hover) || selected;
  return (
    <div className="sector-rs-chart">
      <svg
        ref={chartRef}
        className="sector-rotation-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label="KOSPI200 대비 20일과 5일 상대강도"
      >
        <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="#f6f8f5" />
        {xTicks.map((v) => (
          <g key={'x' + v}>
            <line
              x1={x(v)}
              x2={x(v)}
              y1={T}
              y2={H - B}
              stroke={v === 0 ? '#718278' : '#dce5df'}
              strokeDasharray={v === 0 ? undefined : '3 4'}
            />
            <text x={x(v)} y={H - B + 19} textAnchor="middle">
              {v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}
            </text>
          </g>
        ))}
        {yTicks.map((v) => (
          <g key={'y' + v}>
            <line
              x1={L}
              x2={W - R}
              y1={y(v)}
              y2={y(v)}
              stroke={v === 0 ? '#718278' : '#dce5df'}
              strokeDasharray={v === 0 ? undefined : '3 4'}
            />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">
              {v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}
            </text>
          </g>
        ))}
        <text x={L} y={18}>
          5일 상대강도 RS5 (%p)
        </text>
        <text x={W - R} y={H - 6} textAnchor="end">
          20일 상대강도 RS20 (%p)
        </text>
        {rows.map((r: any, i: number) => (
          <g
            key={r.symbol}
            role="button"
            tabIndex={0}
            aria-label={`${r.sector} · ${r.name} · RS20 ${pp(r.rs20)} · RS5 ${pp(r.rs5)}`}
            aria-pressed={r.symbol === selected?.symbol}
            onMouseEnter={() => setHover(r.symbol)}
            onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(r.symbol)}
            onBlur={() => setHover(null)}
            onClick={() => {
              setHover(r.symbol);
              onSelect(r.symbol);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setHover(r.symbol);
                onSelect(r.symbol);
              }
            }}
          >
            <title>
              {r.sector} · {r.name} · RS20 {pp(r.rs20)} · RS5 {pp(r.rs5)}
            </title>
            <circle cx={x(r.rs20)} cy={y(r.rs5)} r="13" fill="transparent" />
            {r.symbol === selected?.symbol && (
              <circle
                cx={x(r.rs20)}
                cy={y(r.rs5)}
                r="11"
                fill="none"
                stroke="#173c32"
                strokeWidth="2"
              />
            )}
            <circle
              cx={x(r.rs20)}
              cy={y(r.rs5)}
              r={r.symbol === selected?.symbol ? 7 : 5}
              fill={phases[phase(r)][1]}
              stroke="white"
            />
            {labels.has(r.symbol) && (
              <text
                className={
                  r.symbol === selected?.symbol ? 'selected-sector-label' : 'sector-point-label'
                }
                x={Math.max(L + 24, Math.min(W - R - 24, x(r.rs20)))}
                y={Math.max(T + 12, Math.min(H - B - 8, y(r.rs5) + (i % 2 ? -15 : 21)))}
                textAnchor="middle"
              >
                {r.sector}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className="sector-rs-legend" aria-label="산점도 색상 범례">
        {phases.map(([name, color]) => (
          <span key={name}>
            <i style={{ background: color }} />
            {name}
          </span>
        ))}
      </div>
      {focused && (
        <div className="sector-rs-tooltip" role={hover ? 'tooltip' : 'status'}>
          <strong>
            {focused.sector} · {focused.name} ({focused.symbol})
          </strong>
          <span>
            {phases[phase(focused)][0]} · RS5 {pp(focused.rs5)} · RS20 {pp(focused.rs20)}
          </span>
        </div>
      )}
      {selected && (
        <p className="sector-rotation-selection" role="status">
          <strong>
            선택 ETF: {selected.sector} · {selected.name} ({selected.symbol}) ·{' '}
            {phases[phase(selected)][0]}
          </strong>
          <span>
            RS5 {pp(selected.rs5)} · RS20 {pp(selected.rs20)} · 강조한 표 행과 동일한 ETF
          </span>
        </p>
      )}
    </div>
  );
}
