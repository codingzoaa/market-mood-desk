import { isDebugMode } from '../shared/debug-mode.mjs';
import { programObservationLabel } from '../shared/program-display.mjs';
import { fmtPct } from '../shared/format.mjs';
import { flowChartTicks, amountAxisTicks, observedChartEnd } from '../shared/flow-chart-layout.mjs';
import useFlowChartLayout from './use-flow-chart-layout';
import ObservationTime, { chartObservation } from './observation-time';
import {
  marketSession,
  sessionRecoveryAllowed,
  minutes,
  timeOf,
} from '../shared/market-session.mjs';
import { useState } from 'react';
import type { Board, MarketDetails } from './market-details';
const minute = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(2));
const label = (t: string) =>
  t.slice(0, 2) + ':' + t.slice(2, 4) + (t.length === 6 ? ':' + t.slice(4) : '');
const fmt = (v: number | null | undefined, unit = '억') =>
  unit === '%'
    ? fmtPct(v)
    : v === null || v === undefined
      ? '—'
      : (v > 0 ? '+' : '') + v.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) + unit;
export default function ProgramFlow({
  details,
  board,
  onBoard,
  alwaysOpen = false,
  onExpand,
  initialDelta = false,
}: {
  initialDelta?: boolean;
  onExpand?: (mode: boolean) => void;
  alwaysOpen?: boolean;
  details?: MarketDetails;
  board: Board;
  onBoard?: (board: Board) => void;
}) {
  const session = marketSession(details?.date),
    chart = useFlowChartLayout();
  const [delta, setDelta] = useState(initialDelta),
    [hover, setHover] = useState<string | null>(null),
    [visible, setVisible] = useState({ netBuy: true, changePct: true });
  const feed = details?.programFlow,
    history = feed?.markets[board] || [];
  const points = history.map((p, i) => ({
    ...p,
    netBuy: delta
      ? i > 0 && minute(p.time) - minute(history[i - 1].time) === 5
        ? p.netBuy - history[i - 1].netBuy
        : null
      : p.netBuy,
  }));
  const picked = points.find((p) => p.time === hover) || points.at(-1),
    amount = Math.max(1, ...points.map((p) => Math.abs(p.netBuy || 0))) * 1.12,
    percent = Math.max(0.1, ...points.map((p) => Math.abs(p.changePct || 0))) * 1.12;
  const timing = programObservationLabel(picked),
    debug = isDebugMode();
  const amountTicks = amountAxisTicks(visible.netBuy ? points.map((p) => p.netBuy) : []),
    chartEnd = observedChartEnd(points, session.open, session.flowEnd);
  const x = (t: string) =>
      chart.left +
      ((minute(t) - minutes(session.open)) / (minutes(chartEnd) - minutes(session.open))) *
        chart.plotWidth,
    y = (v: number, max: number | 'amount') =>
      max === 'amount'
        ? 210 - ((v - amountTicks[0]) / (amountTicks.at(-1)! - amountTicks[0])) * 168
        : 126 - (v / max) * 84;

  return (
    <details
      open={alwaysOpen ? true : undefined}
      className={
        'flow-chart program-flow flow-disclosure' + (alwaysOpen ? ' flow-always-open' : '')
      }
      aria-label="비차익 프로그램 흐름"
    >
      <summary
        onClick={alwaysOpen ? (e) => e.preventDefault() : undefined}
        className="flow-chart-heading"
      >
        <h3>비차익 프로그램 흐름</h3>
        <ObservationTime
          at={chartObservation(details?.date, history.at(-1)?.sourceTime || history.at(-1)?.time)}
        />
        {onExpand && (
          <button
            type="button"
            className="chart-enlarge"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onExpand(delta);
            }}
          >
            크게 보기 ↗
          </button>
        )}
        <span className="flow-disclosure-hint">
          <span className="when-closed">펼치기</span>
          <span className="when-open">접기</span>
        </span>
      </summary>
      <div className="flow-disclosure-body">
        {onBoard && (
          <div className="flow-chart-tabs" aria-label="비차익 프로그램 시장">
            {(['KOSPI', 'KOSDAQ'] as const).map((b) => (
              <button
                type="button"
                key={b}
                aria-pressed={b === board}
                onClick={() => {
                  onBoard(b);
                  setHover(null);
                }}
              >
                {b === 'KOSPI' ? '코스피' : '코스닥'}
              </button>
            ))}
          </div>
        )}
        <div className="flow-chart-mode">
          <div className="flow-chart-tabs">
            {[false, true].map((d) => (
              <button
                key={String(d)}
                type="button"
                aria-pressed={d === delta}
                onClick={() => setDelta(d)}
              >
                {d ? '5분 변화량' : '누적 순매수'}
              </button>
            ))}
          </div>
          <span>지수: 전일 종가 대비</span>
        </div>
        <div className="flow-chart-readout" style={{ flexWrap: 'wrap' }} aria-live="polite">
          <span className="program-observation" title={timing.detail}>
            {picked ? timing.label : '수집 대기'}
          </span>
          {(['netBuy', 'changePct'] as const).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={visible[k]}
              onClick={() => setVisible((v) => ({ ...v, [k]: !v[k] }))}
              style={{
                border: 0,
                background: 'transparent',
                font: 'inherit',
                padding: '7px 0',
                cursor: 'pointer',
                color: k === 'netBuy' ? '#df8250' : '#173c32',
                opacity: visible[k] ? 1 : 0.4,
              }}
            >
              {k === 'netBuy' ? '비차익' : '지수'}{' '}
              <b>{fmt(picked?.[k], k === 'netBuy' ? '억' : '%')}</b>
            </button>
          ))}
          {debug && picked?.sourceTime && (
            <span className="program-debug-source">{timing.detail}</span>
          )}
        </div>
        {points.length ? (
          <svg
            ref={chart.ref}
            style={{ fontSize: chart.fontSize }}
            viewBox="0 0 760 248"
            className="flow-chart-svg"
            role="group"
            aria-label={`${board} 비차익 ${delta ? '5분 변화량' : '누적 순매수'}와 지수`}
            onMouseLeave={() => setHover(null)}
          >
            <text x="8" y="16">
              억원
            </text>
            <text x={760 - chart.right + 12} y="16">
              %
            </text>
            {amountTicks.map((value, i) => {
              const t = -1 + (i * 2) / (amountTicks.length - 1);
              return (
                <g key={value}>
                  <line
                    x1={chart.left}
                    x2={760 - chart.right}
                    y1={126 - t * 84}
                    y2={126 - t * 84}
                    stroke={value === 0 ? '#bccbc3' : '#e6ede7'}
                    strokeDasharray={value === 0 ? undefined : '3 4'}
                  />
                  <text x={chart.left - 9} y={126 - t * 84 + 4} textAnchor="end">
                    {value.toLocaleString('ko-KR')}
                  </text>
                  <text x={760 - chart.right + 9} y={126 - t * 84 + 4}>
                    {fmtPct(t * percent).replace('%', '')}
                  </text>
                </g>
              );
            })}
            {(['netBuy', 'changePct'] as const)
              .filter((k) => visible[k])
              .map((k) => (
                <g key={k}>
                  {points.map((p, i) => {
                    const v = p[k],
                      prev = points[i - 1],
                      pv = prev?.[k],
                      max = k === 'netBuy' ? 'amount' : percent,
                      color = k === 'netBuy' ? '#df8250' : '#173c32';
                    return v === null ? null : (
                      <g key={p.time}>
                        {prev &&
                          pv !== null &&
                          pv !== undefined &&
                          minute(p.time) - minute(prev.time) === 5 && (
                            <line
                              x1={x(prev.time)}
                              x2={x(p.time)}
                              y1={y(pv, max)}
                              y2={y(v, max)}
                              stroke={color}
                              strokeWidth="2"
                              strokeDasharray={k === 'changePct' ? '5 3' : undefined}
                            />
                          )}
                        <circle
                          cx={x(p.time)}
                          cy={y(v, max)}
                          r={p.time === picked?.time ? 3 : 1.5}
                          fill={color}
                        />
                      </g>
                    );
                  })}
                </g>
              ))}
            {picked && (
              <line
                x1={x(picked.time)}
                x2={x(picked.time)}
                y1="33"
                y2="215"
                stroke="#95a99b"
                strokeDasharray="3 3"
              />
            )}
            {points.map((p) => (
              <rect
                key={p.time}
                x={x(p.time) - 3.6}
                y="32"
                width="7.2"
                height="185"
                fill="transparent"
                tabIndex={0}
                role="button"
                aria-label={`${label(p.time)} 비차익 ${fmt(p.netBuy)} 지수 ${fmt(p.changePct, '%')}`}
                onMouseEnter={() => setHover(p.time)}
                onFocus={() => setHover(p.time)}
                onClick={() => setHover(p.time)}
              />
            ))}
            {flowChartTicks(
              [...new Set([...session.ticks.filter((t) => t <= chartEnd), chartEnd])],
              session.open,
              chartEnd,
              chart.width,
            ).map((t) => (
              <text key={t} x={x(t)} y="238" textAnchor="middle">
                {label(t)}
              </text>
            ))}
          </svg>
        ) : (
          <div className="flow-chart-empty" role="status">
            비차익 프로그램 데이터를 수집하고 있습니다.
            <small>확인된 5분 관측값부터 표시됩니다.</small>
          </div>
        )}
        {!!Object.keys(feed?.errors || {}).length && (
          <p className="flow-chart-note" role="status">
            비차익 수급 갱신 지연 · 마지막 정상 수집 값을 표시합니다.
          </p>
        )}
      </div>
    </details>
  );
}
