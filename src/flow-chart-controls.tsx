import { intradayInvestorColors as colors } from '../shared/investor-colors.mjs';
import type { Board } from './market-details';
export type FlowSeriesKey = 'individual' | 'foreign' | 'institution' | 'changePct';
type Props = {
  board: Board;
  delta: boolean;
  visible: Record<FlowSeriesKey, boolean>;
  values?: Partial<Record<FlowSeriesKey, number | null>>;
  timeLabel: string;
  onBoard: (board: Board) => void;
  onDelta: (delta: boolean) => void;
  onSeries: (key: FlowSeriesKey) => void;
  formatValue: (value: number | null, unit?: string) => string;
};
export default function FlowChartControls({
  board,
  delta,
  visible,
  values,
  timeLabel,
  onBoard,
  onDelta,
  onSeries,
  formatValue,
}: Props) {
  return (
    <>
      <div className="flow-chart-tabs" aria-label="수급과 지수 시장">
        {(['KOSPI', 'KOSDAQ'] as const).map((b) => (
          <button type="button" key={b} aria-pressed={b === board} onClick={() => onBoard(b)}>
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
              onClick={() => onDelta(d)}
            >
              {d ? '5분 변화량' : '누적 순매수'}
            </button>
          ))}
        </div>
        <span>지수: 전일 종가 대비</span>
      </div>
      <div className="flow-chart-readout" aria-live="polite">
        <span>{timeLabel}</span>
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
              onClick={() => onSeries(key)}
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
              {name} <b>{formatValue(values?.[key] ?? null, key === 'changePct' ? '%' : '억')}</b>
            </button>
          );
        })}
      </div>
    </>
  );
}
