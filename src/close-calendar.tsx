import { sectorHref } from '../shared/sector-analysis.mjs';
import ChangePct from './change-pct';
import { dateDataState } from '../shared/data-state.mjs';
import DataState from './data-state';
import { fmtPct } from '../shared/format.mjs';
import { reviewSectorMetrics, sectorReportReason } from '../shared/sector-review-metrics.mjs';
import { krxCalendar, krxHolidayName } from '../shared/krx-calendar.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { sectorReviewState } from '../shared/sector-review-state.mjs';
import { separatePendingReviewSectors } from '../shared/sector-classification.mjs';
import InfoDisclosure from './info-disclosure';
import { calendarContinuity } from './calendar-continuity.mjs';
import { useEffect, useMemo, useState } from 'react';
import { sectorFrequency } from './calendar-summary.mjs';
import {
  closeReviewIndex as sourceReviews,
  loadCloseReview,
  type CloseReview,
} from './close-reviews';
import { classifyReviews } from './classification-sync.mjs';
import type { StockMapEntry } from './stock-map';
import { dayKey, shiftDay, type Snapshot } from './market';
export default function CloseCalendar({
  snapshots = [],
  registry = [],
  hideHeading = false,
  onSector,
}: {
  hideHeading?: boolean;
  onSector?: (sector: string, date: string) => void;
  snapshots?: Snapshot[];
  registry?: StockMapEntry[];
}) {
  const [loaded, setLoaded] = useState<Record<string, CloseReview>>({}),
    [loadError, setLoadError] = useState(false),
    [retry, setRetry] = useState(0);
  const closeReviews = useMemo(
    () =>
      calendarContinuity(
        separatePendingReviewSectors(
          classifyReviews(
            sourceReviews.map((review) => loaded[review.date] || review),
            registry,
          ),
        ),
      ),
    [registry, loaded],
  );
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const latest = closeReviews.at(-1)?.date || dayKey(now);
  const [selected, setSelected] = useState(latest),
    [end, setEnd] = useState(latest),
    [expanded, setExpanded] = useState(true);
  useEffect(() => {
    if (!expanded || !sourceReviews.some((review) => review.date === selected) || loaded[selected])
      return;
    let active = true;
    setLoadError(false);
    loadCloseReview(selected)
      .then((review) => {
        if (active) setLoaded((previous) => ({ ...previous, [selected]: review }));
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [selected, expanded, retry, loaded]);
  const [reviewStatus, setReviewStatus] = useState<{
    date: string;
    status: 'pending' | 'published';
    reason: string;
    checkedAt?: string;
    sources?: string[];
  } | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch('./sector-review-status.json', { cache: 'no-store', signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw Error('STATUS_UNAVAILABLE');
        return response.json();
      })
      .then((data) => {
        if (
          !abort.signal.aborted &&
          typeof data?.date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(data.date) &&
          ['pending', 'published'].includes(data.status) &&
          typeof data.reason === 'string' &&
          data.reason.length <= 1000
        ) {
          setReviewStatus({
            date: data.date,
            status: data.status,
            reason: data.reason,
            checkedAt: typeof data.checkedAt === 'string' ? data.checkedAt : undefined,
            sources: Array.isArray(data.sources)
              ? data.sources
                  .filter(
                    (x: unknown): x is string => typeof x === 'string' && /^https:\/\//.test(x),
                  )
                  .slice(0, 5)
              : [],
          });
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, []);
  const [comparisonDays, setComparisonDays] = useState(7);
  const comparison = sectorFrequency(closeReviews, end, comparisonDays, snapshots);
  const statusFor = (date: string) =>
    sectorReviewState(date, {
      registered: closeReviews.some((r) => r.date === date),
      pending: reviewStatus?.date === date && reviewStatus.status === 'pending',
      now,
    });
  const refreshed = reviewStatus?.checkedAt ? fmtMarketTime(reviewStatus.checkedAt) : null;
  const endDay = new Date(end + 'T12:00:00Z').getUTCDay();
  const friday = shiftDay(end, endDay === 0 ? -2 : 5 - endDay);
  const monday = shiftDay(friday, -25);
  const days = Array.from({ length: 20 }, (_, i) =>
    shiftDay(monday, Math.floor(i / 5) * 7 + (i % 5)),
  );
  const maxEnd = String(krxCalendar.coverageYears.at(-1)) + '-12-31';
  const review = closeReviews.find((r) => r.date === selected);
  return (
    <section className="close-calendar" aria-label="장 마감 강세 섹터 리뷰">
      {reviewStatus?.status === 'pending' &&
        !closeReviews.some((r) => r.date === reviewStatus.date) && (
          <div className="panel feature-notice" role="status" aria-label="캘린더 최신 검증 상태">
            <strong>{reviewStatus.date} 리뷰 검증 대기</strong>
            <p>{reviewStatus.reason}</p>
            {reviewStatus.sources?.length ? (
              <p>
                {reviewStatus.sources.map((source, i) => (
                  <a href={source} target="_blank" rel="noopener noreferrer" key={source}>
                    검증 근거 {i + 1} ↗{' '}
                  </a>
                ))}
              </p>
            ) : null}
          </div>
        )}
      <InfoDisclosure title="기간별 섹터 비교" panel>
        <section className="panel calendar-comparison">
          <div className="section-title">
            <h2>기간별 섹터 비교</h2>
            <div className="calendar-actions">
              {[7, 28].map((days) => (
                <button
                  key={days}
                  type="button"
                  className="btn small"
                  aria-pressed={comparisonDays === days}
                  onClick={() => setComparisonDays(days)}
                >
                  {days === 7 ? '최근 1주' : '최근 4주'}
                </button>
              ))}
            </div>
          </div>
          <p className="footnote">
            {comparison.start} ~ {comparison.end} · 리뷰 {comparison.reviewDays}일 · 직전 동일 기간
            대비 · 공통 대분류·별칭 통합, 하루 한 번 집계
          </p>
          {comparison.rows.length ? (
            <div className="calendar-frequency">
              <table>
                <thead>
                  <tr>
                    <th>순위</th>
                    <th>섹터</th>
                    <th>등장</th>
                    <th>표본 평균 등락률</th>
                    <th>표본 평균 대금 비중</th>
                    <th>순위 변화</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows
                    .slice(0, 8)
                    .map(
                      (row: {
                        name: string;
                        count: number;
                        rank: number;
                        previousRank: number | null;
                        previousCount: number;
                        averageChange: number | null;
                        averageShare: number | null;
                        metricDays: number;
                        shareDays: number;
                      }) => (
                        <tr key={row.name}>
                          <td>{row.rank}</td>
                          <th scope="row">{row.name}</th>
                          <td>
                            {row.count}일 <small>(이전 {row.previousCount}일)</small>
                          </td>
                          <td>
                            <ChangePct value={row.averageChange} />
                            <small>
                              {' '}
                              · {row.metricDays}/{row.count}일 확보
                            </small>
                          </td>
                          <td>
                            {row.averageShare === null
                              ? '—'
                              : row.averageShare.toLocaleString('ko-KR', {
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                }) + '%'}
                            <small>
                              {' '}
                              · {row.shareDays}/{row.count}일 확보
                            </small>
                          </td>
                          <td>
                            {row.previousRank === null
                              ? '신규'
                              : row.previousRank === row.rank
                                ? '유지'
                                : row.previousRank > row.rank
                                  ? '↑ ' + (row.previousRank - row.rank)
                                  : '↓ ' + (row.rank - row.previousRank)}
                          </td>
                        </tr>
                      ),
                    )}
                </tbody>
              </table>
            </div>
          ) : (
            <DataState kind="empty">이 기간의 리뷰 자료가 없습니다.</DataState>
          )}
          <p className="footnote">
            등록된 상세 섹터 전체에서 집계하며 미등록일은 제외합니다. 등장 빈도 순위이며 수익률·강도
            순위가 아닙니다. 동률은 표본 평균 등락률·평균 대금 비중 순으로 정렬합니다. 미확보 값은
            —이며 확보한 날짜만 평균합니다. 신규는 직전 기간에 미등장했다는 뜻입니다.
          </p>
        </section>
      </InfoDisclosure>
      <div className="panel close-calendar-grid-panel">
        <div className="section-title">
          <div>
            {!hideHeading && (
              <>
                <span className="eyebrow">CLOSING SECTOR REVIEW</span>
                <h2>강세 섹터 캘린더</h2>
              </>
            )}
          </div>
          <div className="calendar-actions">
            <button
              className="btn small"
              aria-label="이전 4주"
              onClick={() => setEnd(shiftDay(end, -28))}
            >
              ←
            </button>
            <button
              className="btn small"
              disabled={!closeReviews.length}
              onClick={() => {
                setEnd(latest);
                setSelected(latest);
                setExpanded(true);
              }}
            >
              최신 리뷰
            </button>
            <button
              className="btn small"
              aria-label="다음 4주"
              disabled={end >= maxEnd}
              onClick={() => setEnd(shiftDay(end, 28) > maxEnd ? maxEnd : shiftDay(end, 28))}
            >
              →
            </button>
          </div>
        </div>
        <InfoDisclosure title="설명·계산 기준">
          <p className="footnote">
            {monday} — {friday} · 캘린더 TOP3 · 상세는 현재 분류 기준 · 같은 날짜를 다시 누르면
            상세가 닫힙니다. 연속 강세는 직전 거래일 리뷰와 동반 상승 종가를 비교합니다.
          </p>
        </InfoDisclosure>
        <p className="footnote">
          휴장일 표: {krxCalendar.coverageYears.join('·')}년 · 확인 {krxCalendar.reviewedAt} · 임시
          휴장 공지는 별도 반영
        </p>
        <div className="calendar-continuity-legend" aria-label="강세 상태 범례">
          <span className="daily">당일 강세</span>
          <span className="returning">재등장</span>
          <span className="consecutive">연속 강세</span>
          <span className="unknown">비교·검증 부족</span>
        </div>
        <div className="close-weekdays">
          {['월', '화', '수', '목', '금'].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="close-days">
          {days.map((date) => {
            const item = closeReviews.find((r) => r.date === date);
            return (
              <button
                key={date}
                type="button"
                className={
                  'close-day ' +
                  (date === selected && expanded ? 'selected ' : '') +
                  (['예정', '휴장'].includes(statusFor(date)) ? 'calendar-day-future' : '')
                }
                aria-label={
                  date +
                  (item
                    ? ' 장 마감 리뷰'
                    : ['예정', '검증 대기', '리뷰 예정', '휴장', '휴장 일정 확인 필요'].includes(
                          statusFor(date),
                        )
                      ? ' ' + statusFor(date)
                      : ' 리뷰 미등록')
                }
                aria-pressed={date === selected && expanded}
                aria-expanded={date === selected && expanded}
                aria-controls="close-review-detail"
                onClick={() => {
                  setExpanded(date === selected ? !expanded : true);
                  setSelected(date);
                }}
              >
                <time dateTime={date}>{date.slice(5).replace('-', '/')}</time>
                <span
                  className={
                    'calendar-day-status ' +
                    (item ? 'confirmed' : statusFor(date) === '검증 대기' ? 'pending' : 'empty')
                  }
                >
                  {statusFor(date)}
                </span>
                {item ? (
                  <>
                    {item.sectors.length === 0 && (
                      <small>
                        {item.pendingSectors.length ? '분류 대기 종목' : '강세 섹터 없음'}
                      </small>
                    )}
                    {item.pendingSectors.length > 0 && (
                      <small>분류 대기 {item.pendingSectors.length}개 묶음 · 순위 제외</small>
                    )}
                    {item.sectors.slice(0, 3).map((s, i) => (
                      <span
                        key={s.name}
                        className={
                          'close-day-sector tone-' + i + ' continuity-' + s.continuity.state
                        }
                      >
                        <b>{s.name}</b>
                        <span className="calendar-leader-return">
                          {s.leader.match(/[+-]?[\d,.]+%/)?.[0] ? (
                            <ChangePct
                              value={Number(
                                s.leader
                                  .match(/[+-]?[\d,.]+%/)![0]
                                  .replace('%', '')
                                  .replaceAll(',', ''),
                              )}
                            />
                          ) : (
                            '등락률 미확인'
                          )}
                        </span>
                        <small>
                          {s.continuity.label} · {s.leader.split(' +')[0]}
                        </small>
                      </span>
                    ))}
                  </>
                ) : (
                  <DataState
                    compact
                    kind={
                      dateDataState(date, { pending: statusFor(date) === '검증 대기' }) || 'empty'
                    }
                    date={date}
                  />
                )}
              </button>
            );
          })}
        </div>
        <p className="footnote">
          {closeReviews[0]?.date || '등록된 리뷰 없음'} — {latest} · 거래일 {closeReviews.length}개
          리뷰 등록 · 휴장일 제외 · 과거 미등록일은 자료 없음 · 미래 예정·휴장일 별도 표시
        </p>
      </div>
      {expanded && (
        <section id="close-review-detail" className="panel close-review" aria-live="polite">
          <div className="section-title">
            <div>
              <span className="eyebrow">DAILY TOP 5</span>
              <h2>{selected} 강세 섹터 상세</h2>
              <p className="footnote">
                {statusFor(selected)} · 갱신(검증):{' '}
                {reviewStatus?.date === selected && refreshed
                  ? refreshed + ' KST'
                  : '시각 기록 없음'}
              </p>
            </div>
            <div className="calendar-actions">
              <span className="badge">
                {review ? `확인 ${review.sectors.length}개 · 현재 분류 기준` : '미등록'}
              </span>
              <button
                className="btn small"
                aria-label="리뷰 상세 닫기"
                onClick={() => setExpanded(false)}
              >
                닫기 ×
              </button>
            </div>
          </div>
          {!review ? (
            <DataState
              kind={
                dateDataState(selected, { pending: statusFor(selected) === '검증 대기' }) || 'empty'
              }
              date={selected}
            >
              장 마감 자료와 근거 검증이 완료되면 표시합니다.
            </DataState>
          ) : !loaded[selected] ? (
            loadError ? (
              <DataState kind="error" onRetry={() => setRetry((value) => value + 1)}>
                리뷰 본문 연결을 확인하지 못했습니다.
              </DataState>
            ) : (
              <p role="status" data-loading="review">
                선택한 날짜의 리뷰 본문을 불러오고 있습니다.
              </p>
            )
          ) : (
            <>
              <p className="footnote">{review.summary}</p>
              {review.pendingSectors.length > 0 && (
                <details className="calendar-pending-classifications">
                  <summary>
                    분류 대기 종목 · 당시 리뷰 {review.pendingSectors.length}개 묶음
                  </summary>
                  <p className="footnote">
                    당시 리뷰의 기타 분류입니다. 현재 자동분류가 완료돼도 과거 기사 근거를 임의로 새
                    섹터에 소급하지 않으며, 순위·빈도 집계에서 제외합니다.
                  </p>
                  {review.pendingSectors.map((s: any, i: number) => (
                    <article key={i}>
                      <h3>{s.leader}</h3>
                      <p>{s.companions}</p>
                      <p>{s.reason}</p>
                      <p>{s.outlook}</p>
                      <p>{s.change}</p>
                      {s.sourceIds.map(
                        (id: number) =>
                          review.sources[id] && (
                            <p key={id}>
                              <a
                                href={review.sources[id].url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {review.sources[id].title}
                              </a>
                            </p>
                          ),
                      )}
                    </article>
                  ))}
                </details>
              )}
              {review.sectors.length === 0 && (
                <div className="empty-state">
                  <h3>동반 강세 조건을 충족한 섹터가 없습니다.</h3>
                  <p>{review.emptyReason || review.coverageNote}</p>
                </div>
              )}
              <div className="close-sector-list">
                {review.sectors.map((s, i) => (
                  <article
                    key={s.name}
                    className={'close-sector tone-' + i + ' continuity-' + s.continuity.state}
                  >
                    <header>
                      <span className="close-rank">{String(i + 1).padStart(2, '0')}</span>
                      <h3>
                        <a
                          href={sectorHref(s.name)}
                          onClick={(e) => {
                            if (onSector && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                              e.preventDefault();
                              onSector(s.name, selected);
                            }
                          }}
                        >
                          {s.name} ↗
                        </a>
                      </h3>
                      <span className="badge">{s.continuity.label}</span>
                    </header>
                    <p className="calendar-sector-metrics">
                      {(() => {
                        const metrics = reviewSectorMetrics(
                          snapshots.find((x) => x.date === selected),
                          s.name,
                        );
                        return (
                          <>
                            표본 평균 <ChangePct value={metrics.change} /> · 대금{' '}
                            {metrics.turnover === null
                              ? '—'
                              : Math.round(metrics.turnover / 1e8).toLocaleString('ko-KR') +
                                '억'}{' '}
                            · {metrics.count}종목 확보
                          </>
                        );
                      })()}
                    </p>
                    <p className="calendar-reason">{sectorReportReason(s, review.sources)}</p>
                    {s.originalSectors.some((name) => name !== s.name) && (
                      <p className="footnote">
                        원문 분류: {s.originalSectors.join(' · ')} · 현재 섹터맵 분류로 표시
                      </p>
                    )}
                    <dl className="calendar-key-facts">
                      <div>
                        <dt>대표 종목</dt>
                        <dd>{s.leader}</dd>
                      </div>
                      <div>
                        <dt>동반 종목</dt>
                        <dd>{s.companions}</dd>
                      </div>
                    </dl>
                    {s.classificationMembers.length > 0 && (
                      <InfoDisclosure title="종목 분류 상세">
                        <div className="calendar-classification footnote">
                          {s.classificationMembers.map((row) => (
                            <p key={row.symbol}>
                              <strong>{row.name}</strong> · {row.sector} / {row.subSector}
                              {row.themes.length ? ' · ' + row.themes.join(' · ') : ''}
                            </p>
                          ))}
                        </div>
                      </InfoDisclosure>
                    )}
                    <InfoDisclosure title="뉴스·공시 출처">
                      <div className="calendar-news">
                        <h4>뉴스·공시 출처</h4>
                        <div className="close-source-links">
                          {s.sourceIds.map((id) => (
                            <a
                              key={id}
                              href={review.sources[id].url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {review.sources[id].title} ↗
                            </a>
                          ))}
                        </div>
                      </div>
                    </InfoDisclosure>
                  </article>
                ))}
              </div>
              <details className="close-sources">
                <summary>분석 기준 · 원문 출처</summary>
                <p>
                  연속 강세는 동일 섹터가 연속된 거래일 리뷰에 포함되고 매일 2종목 이상 플러스
                  종가가 확인된 경우입니다. 주말·휴장일은 제외하고 미등록 거래일을 건너뛰지
                  않습니다. 리뷰 표본 기준이며 섹터 전 종목의 연속 상승을 뜻하지 않습니다.
                </p>
                <p>
                  현재 자동 선정 기준: 수집 표본에서 상승 종목 2개 이상, 상승 비율 60% 이상, 평균
                  등락률 양수. 상승 비율 → 평균 등락률 → 거래대금 순으로 최대 5개 후보를 선정하고
                  당일 관련 뉴스를 확인합니다. +2%·+4% 급등 조건은 사용하지 않습니다. 종목 분류는
                  현재 섹터맵 기준으로 표시하며, 과거 등락률과 뉴스 출처는 당시 기록을 유지합니다.
                </p>
                <p>
                  거래대금·동반 상승·뉴스/공시·지속성을 확인하되, 전 시장 정량 자료가 없는 항목은
                  임의로 채우지 않습니다. 기존 LS 자동 테마 순위를 사용하지 않습니다.
                </p>
                <ol>
                  {review.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.title} ↗
                      </a>
                    </li>
                  ))}
                </ol>
                <p>
                  날짜별 원문 리뷰에 현재 분류를 적용한 화면입니다. 평일 17:00 KST에 검증·사이트
                  갱신 작업을 시작하도록 예약했습니다. 휴장일은 건너뛰며, 자료 검증과 배포가 완료된
                  뒤 반영됩니다.
                </p>
              </details>
            </>
          )}
        </section>
      )}
    </section>
  );
}
