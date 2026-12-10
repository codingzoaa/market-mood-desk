import {sectorHref} from '../shared/sector-analysis.mjs';
import {heatTextColor} from '../shared/change-display.mjs';
import DataState from './data-state';
import { useMemo } from 'react';
import { rotations, type Snapshot } from './market';
import { getSector } from '../shared/sector-classification.mjs';
import { rotationOpacity, ROTATION_ROW_LIMIT } from '../shared/sector-presentation.mjs';
export default function SectorRotationPanel({
  snapshots,
  date,
  topN,
  market,
  onDateSelect,
}: {
  snapshots: Snapshot[];
  date: string;
  topN: number;
  market: string;
  onDateSelect: (date: string) => void;
}) {
  const data = useMemo(
    () => rotations(snapshots, date, topN, market),
    [snapshots, date, topN, market],
  );
  const pending = (snapshots.find((s) => s.date === date)?.stocks || []).filter(
    (s) => (market === 'ALL' || s.market === market) && !getSector(s),
  );
  return (
    <section className="panel rotation-panel">
      <div className="section-title">
        <div>
          <span className="eyebrow">SECTOR ROTATION</span>
          <h2>섹터 순환매</h2>
        </div>
        <span className="muted">선택일 기준 최근 4주</span>
      </div>
      <p className="rotation-definition">
        저장된 날짜의 +4% 이상 종목 거래대금 중 섹터 구성비(%)입니다. 순매수나 실제 자금 이동을
        나타내지 않습니다.
      </p>
      <p className="footnote">
        행: 최근 4주 전체 수집 표본의 대금 합계 상위 {ROTATION_ROW_LIMIT}개 · 필터와 독립 / 셀: 선택
        시장·대금 상위 {topN}종목 적용
      </p>
      <p className="footnote">
        현재 공통 분류로 과거 표본을 다시 계산합니다. 분류 수정 시 과거 구성비도 바뀔 수 있습니다.
        날짜별 분류 스냅샷은 사용하지 않습니다.
      </p>
      {!data.rows.length ? (
        <DataState kind="empty">확인된 섹터 구성비가 없습니다.</DataState>
      ) : (
        <>
          <p className="rotation-scroll-hint">
            좌우로 스크롤해 날짜를 확인하세요. 섹터명은 고정됩니다.
          </p>
          <div
            className="rotation-scroll"
            role="region"
            aria-label="날짜별 섹터 구성비"
            tabIndex={0}
          >
            <table className="rotation-matrix" style={{ minWidth: 150 + data.dates.length * 48 }}>
              <thead>
                <tr>
                  <th scope="col">섹터 / 일자</th>
                  {data.dates.map((d) => (
                    <th key={d} scope="col">
                      <time dateTime={d}>{d.slice(5).replace('-', '/')}</time>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.name}>
                    <th scope="row"><a href={sectorHref(row.name)}>{row.name} ↗</a></th>
                    {row.values.map((v, i) => (
                      <td key={data.dates[i]}>
                        <button
                          className={
                            v === null ? 'rotation-missing' : v === 0 ? 'rotation-zero' : ''
                          }
                          title={`${data.dates[i]} · ${row.name} · ${v === null ? '비교 가능한 대금 표본 없음' : v.toFixed(2) + '%'}`}
                          aria-label={`${data.dates[i]} ${row.name} 대금 비중 ${v === null ? '확인 불가' : v.toFixed(2) + '%'}`}
                          onClick={() => onDateSelect(data.dates[i])}
                          style={
                            v === null
                              ? undefined
                              : {
                                  background:
                                    v === 0 ? '#fafbf9' : `rgba(43,111,79,${rotationOpacity(v)})`,
                                  color: heatTextColor(v===0?'#fafbf9':`rgba(43,111,79,${rotationOpacity(v)})`),
                                }
                          }
                        >
                          {v === null ? '—' : v.toFixed(1)}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="heat-legend">
        <span>색상은 제곱근 눈금 · 0은 표본 내 비중 0%, —는 확인 불가</span>
        <span>
          낮음 <i className="heat-low" />
          <i className="heat-high" /> 높음
        </span>
      </div>
      {pending.length > 0 && (
        <details>
          <summary>분류 대기 종목 {pending.length}개 · 집계 제외</summary>
          <p>{pending.map((s) => s.name).join(' · ')}</p>
        </details>
      )}
    </section>
  );
}
