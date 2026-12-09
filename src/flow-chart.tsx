import { intradayInvestorColors as colors } from '../shared/investor-colors.mjs';
import { fmtPct } from '../shared/format.mjs';
import { flowChartTicks, amountAxisTicks, observedChartEnd } from '../shared/flow-chart-layout.mjs';
import useFlowChartLayout from './use-flow-chart-layout';
import ObservationTime, { chartObservation } from './observation-time';
import FullscreenPanel from './fullscreen-panel';
import {
  marketSession,
  sessionRecoveryAllowed,
  minutes,
  timeOf,
} from '../shared/market-session.mjs';
import ProgramFlow from './program-flow';
import { useState } from 'react';
import type { Board, MarketDetails } from './market-details';
import { flowSeries, minuteOf } from './flow-series';
const fmt = (v: number | null, unit = '억') =>
  unit === '%'
    ? fmtPct(v)
    : v === null
      ? '—'
      : (v > 0 ? '+' : '') +
        v.toLocaleString('ko-KR', { maximumFractionDigits: unit === '%' ? 2 : 1 }) +
        unit;
const label = (t: string) => t.slice(0, 2) + ':' + t.slice(2, 4);
export default function FlowChart({
  details,
  alwaysOpen = false,
  focusChart,
  initialBoard = 'KOSPI',
  initialDelta = false,
}: {
  initialBoard?: Board;
  initialDelta?: boolean;
  details?: MarketDetails;
  alwaysOpen?: boolean;
  focusChart?: 'flow' | 'program';
}) {
  const [expanded, setExpanded] = useState<'flow' | 'program' | null>(null),
    [programDelta, setProgramDelta] = useState(false);
  const session = marketSession(details?.date),
    chart = useFlowChartLayout();
  const [board, setBoard] = useState<Board>(initialBoard),
    [delta, setDelta] = useState(initialDelta),
    [hover, setHover] = useState<string | null>(null);
  const [visible, setVisible] = useState({
    individual: true,
    foreign: true,
    institution: true,
    changePct: true,
  });
  const points = flowSeries(details?.flowHistory || [], board, delta),
    picked = points.find((p) => p.time === hover) || points.at(-1);
  const amount =
      Math.max(
        1,
        ...points.flatMap((p) => [
          Math.abs(p.individual || 0),
          Math.abs(p.foreign || 0),
          Math.abs(p.institution || 0),
        ]),
      ) * 1.12,
    percent = Math.max(0.1, ...points.map((p) => Math.abs(p.changePct ?? 0))) * 1.12;
  const amountTicks = amountAxisTicks(
      points.flatMap((p) =>
        (['individual', 'foreign', 'institution'] as const)
          .filter((k) => visible[k])
          .map((k) => p[k]),
      ),
    ),
    chartEnd = observedChartEnd(points, session.open, session.flowEnd);
  const x = (t: string) =>
      chart.left +
      ((minuteOf(t) - minutes(session.open)) / (minutes(chartEnd) - minutes(session.open))) *
        chart.plotWidth,
    y = (v: number, max: number | 'amount') =>
      max === 'amount'
        ? 210 - ((v - amountTicks[0]) / (amountTicks.at(-1)! - amountTicks[0])) * 168
        : 126 - (v / max) * 84;

  return (
    <div className={'flow-charts' + (focusChart ? ' flow-focus-' + focusChart : '')}>
      {focusChart !== 'program' && (
        <details
          open={alwaysOpen ? true : undefined}
          className={'flow-chart flow-disclosure' + (alwaysOpen ? ' flow-always-open' : '')}
          aria-label="수급과 지수 흐름"
        >
          <summary
            onClick={alwaysOpen ? (e) => e.preventDefault() : undefined}
            className="flow-chart-heading"
          >
            <h3>수급과 지수 흐름</h3>
            <ObservationTime
              at={points.at(-1)?.asOf || chartObservation(details?.date, points.at(-1)?.time)}
            />
            {!focusChart && (
              <button
                type="button"
                className="chart-enlarge"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setExpanded('flow');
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
            <div className="flow-chart-tabs" aria-label="수급과 지수 시장">
              {(['KOSPI', 'KOSDAQ'] as const).map((b) => (
                <button
                  type="button"
                  key={b}
                  aria-pressed={b === board}
                  onClick={() => {
                    setBoard(b);
                    setHover(null);
                  }}
                >
                  {b === 'KOSPI' ? '코스피' : '코스닥'}
                </button>
              ))}
            </div>
            <div className="flow-chart-mode">
              <div className="flow-chart-tabs">
                {[false, true].map((d) => (
                  <button
                    type="button"
                    key={String(d)}
                    aria-pressed={d === delta}
                    onClick={() => setDelta(d)}
                  >
                    {d ? '5분 변화량' : '누적 순매수'}
                  </button>
                ))}
              </div>
              <span>지수: 전일 종가 대비</span>
            </div>
            <div className="flow-chart-readout" aria-live="polite">
              <span>{picked ? label(picked.time) : '수집 대기'}</span>
              {(['individual', 'foreign', 'institution', 'changePct'] as const).map((key) => {
                const name = {
                  individual: '개인',
                  foreign: '외국인',
                  institution: '기관',
                  changePct: '지수',
                }[key];
                return (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={visible[key]}
                    aria-label={`${name} 그래프 ${visible[key] ? '끄기' : '켜기'}`}
                    title={`${name} 그래프 ${visible[key] ? 'OFF' : 'ON'}`}
                    onClick={() => setVisible((current) => ({ ...current, [key]: !current[key] }))}
                    style={{
                      color: colors[key],
                      opacity: visible[key] ? 1 : 0.4,
                      textDecoration: visible[key] ? 'none' : 'line-through',
                      background: 'transparent',
                      border: 0,
                      padding: '7px 0',
                      font: 'inherit',
                      cursor: 'pointer',
                    }}
                  >
                    {name} <b>{fmt(picked?.[key] ?? null, key === 'changePct' ? '%' : '억')}</b>
                  </button>
                );
              })}
            </div>
            {points.length > 0 ? (
              <svg
                ref={chart.ref}
                style={{ fontSize: chart.fontSize }}
                viewBox="0 0 760 248"
                className="flow-chart-svg"
                role="group"
                aria-label={`${board} 개인·외국인·기관 ${delta ? '5분 순매수 변화량' : '누적 순매수'} 및 지수 등락률`}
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
                {(['individual', 'foreign', 'institution', 'changePct'] as const)
                  .filter((key) => visible[key])
                  .map((key) => (
                    <g key={key}>
                      {points.map((p, i) => {
                        const v = p[key],
                          prev = points[i - 1],
                          pv = prev?.[key],
                          max = key === 'changePct' ? percent : 'amount';
                        return v === null ? null : (
                          <g key={p.time}>
                            {prev &&
                              pv !== null &&
                              minuteOf(p.time) - minuteOf(prev.time) === 5 && (
                                <line
                                  x1={x(prev.time)}
                                  x2={x(p.time)}
                                  y1={y(pv, max)}
                                  y2={y(v, max)}
                                  stroke={colors[key]}
                                  strokeWidth={key === 'changePct' ? 2.5 : 1.8}
                                  strokeDasharray={key === 'changePct' ? '5 3' : undefined}
                                />
                              )}
                            <circle
                              cx={x(p.time)}
                              cy={y(v, max)}
                              r={points.length === 1 || p.time === picked?.time ? 3 : 1.5}
                              fill={colors[key]}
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
                    aria-label={`${label(p.time)} 개인 ${fmt(p.individual)}, 외국인 ${fmt(p.foreign)}, 기관 ${fmt(p.institution)}, 지수 ${fmt(p.changePct, '%')}`}
                    onMouseEnter={() => setHover(p.time)}
                    onFocus={() => setHover(p.time)}
                    onClick={() => setHover(p.time)}
                  >
                    <title>{`${label(p.time)} · 개인 ${fmt(p.individual)} · 외국인 ${fmt(p.foreign)} · 기관 ${fmt(p.institution)} · 지수 ${fmt(p.changePct, '%')}`}</title>
                  </rect>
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
                이 날짜의 5분 수급 이력이 없습니다.
                <small>수집된 시점부터 그래프가 표시됩니다.</small>
              </div>
            )}
          </div>
        </details>
      )}
      {focusChart !== 'flow' && (
        <ProgramFlow
          initialDelta={initialDelta}
          onExpand={
            !focusChart
              ? (mode) => {
                  setProgramDelta(mode);
                  setExpanded('program');
                }
              : undefined
          }
          alwaysOpen={alwaysOpen}
          details={details}
          board={board}
          onBoard={(b) => {
            setBoard(b);
            setHover(null);
          }}
        />
      )}
      {expanded && (
        <FullscreenPanel
          windowed
          title={expanded === 'flow' ? '수급과 지수 흐름' : '비차익 프로그램 흐름'}
          onClose={() => setExpanded(null)}
        >
          <FlowChart
            details={details}
            alwaysOpen
            focusChart={expanded}
            initialBoard={board}
            initialDelta={expanded === 'flow' ? delta : programDelta}
          />
        </FullscreenPanel>
      )}
    </div>
  );
}
