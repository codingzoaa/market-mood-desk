import ChangePct from './change-pct';
import { sortSectorPerformance, sectorObservationCount } from '../shared/sector-presentation.mjs';
import { useEffect, useMemo, useState } from 'react';
import type { Snapshot } from './market';
import { sectorPerformance } from './v2-model.mjs';
import { fmtPct } from '../shared/format.mjs';
import {
  MIN_SECTOR_STOCKS,
  splitSectorSamples,
  getSector,
} from '../shared/sector-classification.mjs';

export default function SectorWorkspace({
  snapshots,
  date,
  onSelect,
  hideHeading = false,
  onHeatmap,
}: {
  hideHeading?: boolean;
  onHeatmap?: (board: 'KOSPI' | 'KOSDAQ') => void;
  snapshots: Snapshot[];
  date: string;
  onSelect: (sector: string) => void;
}) {
  const [period, setPeriod] = useState(1),
    [mode, setMode] = useState('rank'),
    [sort, setSort] = useState('change');
  const available = sectorObservationCount(snapshots, date);
  const periodData = useMemo(
    () => new Map([1, 5, 20].map((n) => [n, sectorPerformance(snapshots, date, n)])),
    [snapshots, date],
  );
  const data = periodData.get(period)!;
  useEffect(() => {
    if (period !== 1 && (available < period || !data.rows.length)) setPeriod(1);
  }, [available, period, data]);
  const samples = splitSectorSamples(data.rows);
  const ranked = sortSectorPerformance(samples.ranked, sort),
    insufficient = sortSectorPerformance(samples.insufficient, sort);
  const maxChange = Math.max(1, ...data.rows.map((r: any) => Math.abs(r.change)));
  const pending = snapshots.find((s) => s.date === date)?.stocks.filter((s) => !getSector(s)) || [];
  const tile = (s: any, index: number, limited = false) => (
    <button
      className={'v2-sector-tile ' + (s.change >= 0 ? 'rising' : 'falling')}
      key={s.name}
      onClick={() => onSelect(s.name)}
    >
      <span className="v2-rank">{limited ? '—' : index + 1}</span>
      <div>
        <strong>{s.name}</strong>
        <small>{s.leaders.map((x: any) => x.name).join(' · ')}</small>
        {limited && <span className="badge">표본 부족</span>}
      </div>
      <b className={s.change > 0 ? 'positive' : s.change < 0 ? 'negative' : ''}>
        <ChangePct value={s.change}/>
        <span className="sector-change-meter" aria-hidden="true">
          <i style={{ width: (Math.abs(s.change) / maxChange) * 100 + '%' }} />
        </span>
      </b>
      <span className="v2-sector-amount">
        {Math.round(s.turnover / 1e8).toLocaleString('ko-KR')}억
        <small>
          상승 {s.up}/{s.count}
          <span className="sector-breadth-meter" role="img" aria-label={`상승 ${s.up}/${s.count}`}>
            <i style={{ width: (s.up / s.count) * 100 + '%' }} />
          </span>
        </small>
      </span>
    </button>
  );
  return (
    <section className="panel v2-sector-workspace">
      <div className="section-title">
        <div>
          {hideHeading ? <h3>주도 섹터 · 종목 평균 기준</h3> : <h2>주도 섹터 · 종목 평균 기준</h2>}
          <p className="v2-caption">
            {data.from || date} ~ {date} · 저장 관측일 기준 수익률
          </p>
        </div>
        <div className="v2-toolbar">
          <div className="v2-segment" aria-label="섹터 비교 기간">
            {[
              [1, '1일'],
              [5, '1주'],
              [20, '1개월'],
            ].map(([value, label]) => (
              <button
                key={value}
                aria-pressed={period === value}
                disabled={available < Number(value) || !periodData.get(Number(value))?.rows.length}
                title={
                  available < Number(value)
                    ? `${value}개 관측일 필요 · ${available}개 확보`
                    : !periodData.get(Number(value))?.rows.length
                      ? '기간 전체의 공통 종목 자료가 없습니다.'
                      : undefined
                }
                onClick={() => setPeriod(Number(value))}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="v2-segment" aria-label="섹터 정렬">
            {[
              ['change', '등락률 순'],
              ['turnover', '거래대금 순'],
              ['composite', '종합'],
            ].map(([key, label]) => (
              <button key={key} aria-pressed={sort === key} onClick={() => setSort(key)}>
                {label}
              </button>
            ))}
          </div>
          <div className="v2-segment" aria-label="섹터 표시 방식">
            <button aria-pressed={mode === 'rank'} onClick={() => setMode('rank')}>
              순위
            </button>
            <button aria-pressed={mode === 'heatmap'} onClick={() => setMode('heatmap')}>
              히트맵
            </button>
          </div>
        </div>
      </div>
      <p className="v2-caption">
        관측일 {available}개 확보 · 1주 5개·1개월 20개 필요 · 종합: 등락률·거래대금 백분위 각 50%
      </p>
      {onHeatmap && (
        <div className="sector-heatmap-actions">
          <span>업종 히트맵</span>
          {(['KOSPI', 'KOSDAQ'] as const).map((board) => (
            <button className="btn small" key={board} onClick={() => onHeatmap(board)}>
              {board === 'KOSPI' ? '코스피' : '코스닥'} ↗
            </button>
          ))}
        </div>
      )}
      <p className="v2-caption">
        종목 평균 기준 · 순위는 {MIN_SECTOR_STOCKS}종목 이상인 섹터만 표시합니다. ETF 순위는 구성
        종목·가중치·관측 범위가 달라 결과가 다를 수 있습니다.
      </p>
      {!data.rows.length ? (
        <p className="v2-empty">
          비교 가능한 자료가 부족합니다. {data.required}개 관측일 중 {data.available}개 확보.
        </p>
      ) : (
        <>
          <div
            className={mode === 'heatmap' ? 'v2-sector-heatmap' : 'v2-sector-ranks'}
            aria-label="섹터 순위"
          >
            {ranked.map((s: any, i: number) => tile(s, i))}
          </div>
          {!ranked.length && (
            <p className="v2-empty">최소 {MIN_SECTOR_STOCKS}종목 기준을 충족한 섹터가 없습니다.</p>
          )}
          {insufficient.length > 0 && (
            <section className="sector-insufficient" aria-label="표본 부족 섹터">
              <h3>표본 부족 · 순위 제외</h3>
              <div className={mode === 'heatmap' ? 'v2-sector-heatmap' : 'v2-sector-ranks'}>
                {insufficient.map((s: any, i: number) => tile(s, i, true))}
              </div>
            </section>
          )}
        </>
      )}
      {pending.length > 0 && (
        <details className="sector-pending-classifications">
          <summary>분류 대기 종목 {pending.length}개 · 순위 제외</summary>
          <p>{pending.map((s) => s.name).join(' · ')}</p>
        </details>
      )}
      <details className="info-disclosure">
        <summary>계산 기준</summary>
        <p>
          선택 기간의 모든 저장 관측일에 존재하는 종목만 일별 수익률을 복리 누적한 뒤 섹터별 단순
          평균합니다. 누락일은 임의 보정하지 않으며 실제 거래일 수익률과 다를 수 있습니다.
          거래대금은 마지막 관측일 누적값입니다.
        </p>
      </details>
    </section>
  );
}
