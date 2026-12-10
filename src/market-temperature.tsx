import { useEffect, useMemo, useState } from 'react';
import type { Snapshot } from './market';
import type { MarketDetails } from './market-details';
import {
  temperatureInputs,
  calculateTemperature,
  temperatureHistory,
  TEMPERATURE_RULES,
} from '../shared/market-temperature.mjs';
import { tradingWindow } from '../shared/sector-analysis.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { liveMarketDetails } from './live';
import DataState from './data-state';
const labels = {
  breadth: '상승/하락',
  highs: '52주 신고가/신저가',
  flows: '외국인+기관 수급',
  volatility: '변동폭 대체',
};
export default function MarketTemperature({
  snapshots,
  current,
  demo,
}: {
  snapshots: Snapshot[];
  current?: Snapshot;
  demo: boolean;
}) {
  const date = current?.date,
    dates = useMemo(
      () =>
        date
          ? tradingWindow(date, 20).filter((d) => d !== date && snapshots.some((s) => s.date === d))
          : [],
      [date, snapshots.map((s) => s.date).join(',')],
    );
  const [loaded, setLoaded] = useState<{
      key: string;
      details: Map<string, MarketDetails>;
      failed: number;
    } | null>(null),
    [retry, setRetry] = useState(0),
    key = dates.join(',');
  useEffect(() => {
    setLoaded(null);
    if (demo || !dates.length) return;
    const abort = new AbortController();
    const pending = [...dates],
      details = new Map<string, MarketDetails>();
    let failed = 0;
    const run = async () => {
      while (pending.length && !abort.signal.aborted) {
        const day = pending.shift()!;
        try {
          const result = await liveMarketDetails(day, abort.signal);
          if (result) details.set(day, result);
        } catch {
          if (!abort.signal.aborted) failed++;
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(4, pending.length) }, run)).then(() => {
      if (!abort.signal.aborted) setLoaded({ key, details, failed });
    });
    return () => abort.abort();
  }, [key, demo, retry]);
  const maps = new Map<string, MarketDetails>(loaded?.key === key ? loaded.details : []);
  if (current?.details) maps.set(current.date, current.details);
  const inputs = temperatureInputs(current, current?.details),
    result = calculateTemperature(inputs.values),
    history = date ? temperatureHistory(snapshots, date, maps) : [];
  const path = (start = false) =>
    history
      .map((p: any, i: number) => {
        if (p.score === null) {
          start = false;
          return '';
        }
        const d =
          (start ? 'L' : 'M') +
          (25 + (i / Math.max(1, history.length - 1)) * 530) +
          ',' +
          (85 - p.score * 0.65);
        start = true;
        return d;
      })
      .join(' ');
  return (
    <section className="panel market-temperature" aria-label="시장 온도 종합 지표">
      <div className="section-title">
        <h2>
          시장 온도 <small>참고 지표</small>
        </h2>
        <span>{result.count}/4개 요소</span>
      </div>
      {result.score === null ? (
        <DataState kind="pending">확인된 구성 요소가 없습니다.</DataState>
      ) : (
        <div className="temperature-current">
          <strong>
            {result.score.toFixed(1)}
            <small>/100 · {result.label}</small>
          </strong>
          <meter
            min="0"
            max="100"
            value={result.score}
            aria-label={'시장 온도 ' + result.score.toFixed(1) + '점 · ' + result.count + '개 요소'}
          />
        </div>
      )}
      <p className="footnote">
        {fmtMarketTime(current?.asOf)} · {inputs.volatilityBasis} · 참고용 · 투자 권유 아님
      </p>
      <details>
        <summary>최근 20거래일 추이 · 계산식·표본</summary>
        {history.some((p: any) => p.score !== null) ? (
          <svg
            viewBox="0 0 585 110"
            role="img"
            aria-label="최근 20거래일 시장 온도 추이. 누락일은 선을 연결하지 않으며 날짜별 값은 아래 표에 제공합니다."
          >
            {[0, 50, 100].map((v) => (
              <g key={v}>
                <line x1="25" x2="555" y1={85 - v * 0.65} y2={85 - v * 0.65} stroke="#dce4df" />
                <text x="0" y={89 - v * 0.65}>
                  {v}
                </text>
              </g>
            ))}
            <path d={path()} fill="none" stroke="#246957" strokeWidth="2.5" />
            {history.map(
              (p: any, i: number) =>
                p.score !== null && (
                  <circle
                    key={p.date}
                    cx={25 + (i / Math.max(1, history.length - 1)) * 530}
                    cy={85 - p.score * 0.65}
                    r="3"
                    fill="#246957"
                  >
                    <title>
                      {p.date} · {p.score.toFixed(1)}점 · {p.count}개 요소
                    </title>
                  </circle>
                ),
            )}
          </svg>
        ) : (
          <DataState kind="empty">과거 구성 요소를 확인하지 못했습니다.</DataState>
        )}
        {!demo && dates.length > 0 && !loaded && <p role="status">과거 관측 자료 확인 중…</p>}
        {loaded?.key === key && loaded.failed > 0 && (
          <DataState kind="error" compact onRetry={() => setRetry((v) => v + 1)}>
            과거 {loaded.failed}일 연결을 확인하지 못했습니다.
          </DataState>
        )}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>요소</th>
                <th>원래 가중치</th>
                <th>확인값</th>
                <th>적용 가중치</th>
                <th>표본·기준 시각</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(TEMPERATURE_RULES.weights).map(([k, w]) => (
                <tr key={k}>
                  <th>{labels[k]}</th>
                  <td>{Number(w)}%</td>
                  <td>
                    {inputs.values[k] === null ? '자료 없음' : inputs.values[k].toFixed(1) + '/100'}
                  </td>
                  <td>{result.weights[k]?.toFixed(1) ?? '—'}%</td>
                  <td>
                    {inputs.samples[k] ?? '—'} · {fmtMarketTime(inputs.asOf[k])}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          점수 = 확인된 요소 점수 × 원래 가중치 ÷ 확인된 가중치 합계. 상승/하락 =
          상승÷(상승+하락)×100. 신고가/신저가 = 신고가÷(신고가+신저가)×100이며 양쪽 확인값과 완전한
          표본이 필요합니다. 현재 신저가 집계는 미연동입니다.
        </p>
        <p>
          수급 = 50 + (검증된 KRX+NXT 외국인·기관 순매수 합계 ÷{' '}
          {TEMPERATURE_RULES.flowFullScaleEok.toLocaleString('ko-KR')}억)×50. 변동폭 = 100 − 코스피
          수집 구간 (최고÷최저−1)×100 ÷ {TEMPERATURE_RULES.rangeFullScalePct}% ×100. 두 점수는
          0~100으로 제한합니다. 변동폭은 VKOSPI·하루 전체 변동폭과 다릅니다.
        </p>
        <p>
          구간 하한: {TEMPERATURE_RULES.bands.map((b) => b.label + ' ' + b.min).join(' / ')}. 결측
          요소는 제외·재가중하므로 날짜별 점수와 사용 요소 수를 함께 비교하세요.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>거래일</th>
                <th>점수</th>
                <th>요소 수</th>
              </tr>
            </thead>
            <tbody>
              {history.map((p: any) => (
                <tr key={p.date}>
                  <th>{p.date}</th>
                  <td>{p.score === null ? '—' : p.score.toFixed(1)}</td>
                  <td>{p.count}/4</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
