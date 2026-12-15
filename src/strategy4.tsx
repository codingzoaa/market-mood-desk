import { useEffect, useMemo, useState } from 'react';
import { loadMarketBreadth, type BreadthDataset } from './market-breadth-data';
import { simulate } from '../shared/strategy4.mjs';
import { fmtPct } from '../shared/format.mjs';
export default function StrategyLab() {
  const [data, set] = useState<BreadthDataset>(),
    [error, fail] = useState(false),
    [rule, choose] = useState('A'),
    [hold, days] = useState(5),
    [bps, cost] = useState(10);
  useEffect(() => {
    const ac = new AbortController();
    loadMarketBreadth('./market-breadth.json', ac.signal)
      .then(set)
      .catch(() => {
        if (!ac.signal.aborted) fail(true);
      });
    return () => ac.abort();
  }, []);
  const [part, pick] = useState(0);
  const periods = useMemo(() => {
    if (!data) return [];
    const cuts = [
      ...(data.excludedDates || []),
      ...data.rows.filter((r) => r.below20Pct == null).map((r) => r.date),
    ].sort();
    return Array.from({ length: cuts.length + 1 }, (_, i) =>
      data.rows.filter((r) => (!i || r.date > cuts[i - 1]) && (!cuts[i] || r.date < cuts[i])),
    )
      .filter((p) => p.length > 1)
      .reverse();
  }, [data]);
  const sample = periods[part];
  const r = useMemo(
    () => (sample ? simulate(sample, { rule, hold, bps }) : null),
    [sample, rule, hold, bps],
  );
  const max = r ? Math.max(...r.curve) : 0,
    min = r ? Math.min(...r.curve) : 0;
  return (
    <section className="mn4-panel">
      <h2>코스피 지수 실험 · {data?.status === 'validated' ? '검증 자료' : '잠정 자료'}</h2>
      <div className="mn4-actions">
        <select
          aria-label="제외일을 분리한 연속 관측 구간"
          value={part}
          onChange={(e) => pick(Number(e.target.value))}
        >
          {periods.map((p, i) => (
            <option key={i} value={i}>
              {p[0].date} ~ {p.at(-1)?.date}
            </option>
          ))}
        </select>
        <select aria-label="실험 규칙" value={rule} onChange={(e) => choose(e.target.value)}>
          <option value="A">A · 20일선 하회 ≥85% 및 RSI(14) ≤35</option>
          <option value="B">B · 하회율 90% 이상 → 미만</option>
        </select>
        <label>
          보유 관측일{' '}
          <input
            type="number"
            min={1}
            max={120}
            value={hold}
            onChange={(e) => days(Math.min(120, Math.max(1, Math.floor(Number(e.target.value)))))}
          />
        </label>
        <label>
          편도 비용(bp){' '}
          <input
            type="number"
            value={bps}
            min={0}
            max={500}
            onChange={(e) => cost(Math.min(500, Math.max(0, Number(e.target.value))))}
          />
        </label>
      </div>
      <p>
        신호 다음 관측일 종가에 자본 100 전액 진입 · 설정일 이후 종가 청산 · 중복 보유 및 청산일
        재진입 없음 · 비용은 수수료와 슬리피지 합산. 지수 자체를 사용하며 배당·개별 기업행동·실제
        매매 가능성은 모형에 포함하지 않습니다.
      </p>
      <p>
        제외일·결측일로 나눈 구간 · {sample?.[0].date} ~ {sample?.at(-1)?.date} ·{' '}
        {sample?.length ?? '—'}개 관측 · 당시 확정 시각과 사후 수정 여부는 미확인 · 참고용 · 투자
        권유 아님
      </p>
      {!r ? (
        <p>
          {error
            ? '자료 로드 실패'
            : data
              ? '제외일 또는 완료 거래 부족으로 계산 보류'
              : '자료 확인 중'}
        </p>
      ) : (
        <>
          <strong>
            평가 수익률 {fmtPct(r.total)} · MDD {fmtPct(r.mdd)} · 회복{' '}
            {r.mdd === 0 ? '해당 없음' : r.recovery == null ? '미회복' : r.recovery + '관측일'}
          </strong>
          <svg viewBox="0 0 800 160" role="img" aria-label="일별 평가자산 추이" width="100%">
            <polyline
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              points={r.curve
                .map((v: number, i: number) =>
                  [
                    (800 * i) / (r.curve.length - 1),
                    155 - (150 * (v - min)) / (max - min || 1),
                  ].join(','),
                )
                .join(' ')}
            />
          </svg>
          <p>
            완료 {r.trades.length}건 · 승률 {r.win.toFixed(1)}% · 평균이익/평균손실{' '}
            {r.payoff?.toFixed(2) ?? '—'} · 거래당 평균 {fmtPct(r.expectancy)}{' '}
            {r.open && '· 미청산 1건은 평가에만 반영'}
          </p>
          <details>
            <summary>거래 목록 · 신호일 / 진입 / 청산 / 비용 차감 후</summary>
            {r.trades.map((t: any) => (
              <p key={t.start}>
                {t.signal} · {t.start} → {t.end} · {fmtPct(t.pct)}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
