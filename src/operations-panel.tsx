import { useEffect, useMemo, useState } from 'react';
import { API_URL } from './live';
import DataState from './data-state';
import { DATA_STATES } from '../shared/data-state.mjs';
import { HEALTH_REASONS, HEALTH_LIMITS, observationCoverage } from '../shared/data-health.mjs';
import { classificationInventory } from '../shared/classification-inventory.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { useStockClassification, type StockClassification } from './use-stock-classification';
import { STOCK_MAP } from './stock-map';
import type { Snapshot } from './market';

type Props = { compact?: boolean; classification?: StockClassification; snapshots?: Snapshot[] };
export default function OperationsPanel(props: Props) {
  return props.classification ? (
    <UserDataStatus {...props} classification={props.classification} />
  ) : (
    <StandaloneStatus {...props} />
  );
}
function StandaloneStatus(props: Props) {
  const classification = useStockClassification();
  return <UserDataStatus {...props} classification={classification} />;
}
function UserDataStatus({
  compact = false,
  classification,
  snapshots = [],
}: Props & { classification: StockClassification }) {
  const [health, setHealth] = useState<any>(null),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [clock, setClock] = useState(Date.now());
  useEffect(() => {
    const ctrl = new AbortController();
    const load = async () => {
      try {
        const r = await fetch(API_URL + '/api/data-health', {
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(12000)]),
        });
        if (!r.ok) throw Error('health');
        const d = await r.json();
        if (
          d.version !== 1 ||
          !Array.isArray(d.sources) ||
          d.sources.length > 20 ||
          !Array.isArray(d.observations?.missing)
        )
          throw Error('schema');
        if (!ctrl.signal.aborted) {
          setHealth(d);
          setFailed(false);
          setClock(Date.now());
        }
      } catch {
        if (!ctrl.signal.aborted) {
          setFailed(true);
          setClock(Date.now());
        }
      }
    };
    void load();
    const timer = setInterval(() => {
      setClock(Date.now());
      void load();
    }, 60000);
    return () => {
      ctrl.abort();
      clearInterval(timer);
    };
  }, [retry]);
  const inventory = useMemo(
    () => classificationInventory(classification.registry, STOCK_MAP),
    [classification.registry],
  );
  const pending = inventory.counts.pending,
    complete = inventory.total - pending,
    ratio = inventory.total ? (complete / inventory.total) * 100 : null;
  const localCoverage = useMemo(
    () =>
      observationCoverage(
        snapshots.map((s) => s.date),
        new Date(clock),
      ),
    [snapshots, clock],
  );
  const coverage = health?.observations || localCoverage;
  const rows = health?.sources || [];
  const recorded = rows.filter((s) => s.firstObservedAt),
    failures = recorded.reduce((n, s) => n + (s.failureCount || 0), 0),
    latestFailure = [...rows]
      .filter((s) => s.lastFailureAt)
      .sort((a, b) => b.lastFailureAt.localeCompare(a.lastFailureAt))[0];
  const refresh = () => setRetry((v) => v + 1);
  return (
    <section className="panel operations-panel user-data-status" aria-label="데이터 상태">
      <div className="section-title">
        <h2>{compact ? '데이터 수집 상태' : '데이터 상태'}</h2>
        <button type="button" className="text-link" onClick={refresh}>
          상태 새로고침
        </button>
      </div>
      {failed && (
        <DataState kind="error" onRetry={refresh}>
          수집 상태 연결을 확인하지 못했습니다.
          {health
            ? ' 마지막 확인 기록을 함께 표시합니다.'
            : ' 확인되지 않은 상태는 정상으로 표시하지 않습니다.'}
        </DataState>
      )}
      {!health && !failed && <p role="status">수집 상태를 확인하고 있습니다.</p>}
      {!compact && (
        <>
          <div className="data-status-kpis">
            <div>
              <small>분류 대상</small>
              <strong>{inventory.total}종목</strong>
            </div>
            <div>
              <small>분류 완료</small>
              <strong>{complete}종목</strong>
            </div>
            <div>
              <small>분류 대기·기타</small>
              <strong>{pending}종목</strong>
            </div>
            <div>
              <small>완료 비율</small>
              <strong>{ratio === null ? '—' : ratio.toFixed(2) + '%'}</strong>
            </div>
          </div>
          <p className="footnote">
            종목 코드 중복 제외 · 완료 = 전체 − 기타·대기 · 완료 비율 = 완료 ÷ 전체 × 100 · 분류
            근거의 확실성과는 별도입니다.
            {classification.checkedAt
              ? ' 분류 기준 ' + fmtMarketTime(classification.checkedAt)
              : ' 공통 분류 갱신 시각 미확인'}
          </p>
          {classification.registryError && (
            <DataState kind="stale" lastSuccessAt={classification.checkedAt}>
              마지막 확인 분류를 표시합니다.
            </DataState>
          )}
          <div className="data-status-observations">
            <h3>저장 관측일 {coverage.count}일</h3>
            <p>
              확인 범위 {coverage.first || '—'} ~ {coverage.last || '—'}
              {!health && ' · 현재 브라우저에 읽힌 자료 기준, 서버 전체 건수 미확인'}
            </p>
            <p>
              최근 {coverage.expected?.length || 0}/20거래일 중 누락 {coverage.missing?.length || 0}
              일 · 당일은 정규장 마감 후부터 확인
            </p>
            {!coverage.calendarComplete && (
              <DataState kind="pending">
                휴장일 표의 지원 연도 밖은 누락으로 단정하지 않습니다.
              </DataState>
            )}
            {coverage.missing?.length ? (
              <ul aria-label="누락 관측일">
                {coverage.missing.map((date: string) => (
                  <li key={date}>{date}</li>
                ))}
              </ul>
            ) : coverage.calendarComplete ? (
              <p>확인한 최근 20거래일에 누락 없음</p>
            ) : null}
          </div>
        </>
      )}
      <div className="table-scroll">
        <table className="data-status-table">
          <thead>
            <tr>
              <th>소스</th>
              <th>마지막 정상 수집</th>
              <th>현재 상태</th>
              <th>관측된 7일 실패</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((source: any) => (
              <tr key={source.id}>
                <th>{source.label}</th>
                <td>
                  {source.lastSuccessAt ? fmtMarketTime(source.lastSuccessAt) : '확인된 기록 없음'}
                </td>
                <td>
                  {failed ? (
                    <DataState compact kind="stale" lastSuccessAt={source.lastSuccessAt}>
                      마지막 확인 상태
                    </DataState>
                  ) : source.kind ? (
                    <DataState compact kind={source.kind} lastSuccessAt={source.lastSuccessAt}>
                      {source.kind === 'pending'
                        ? '수집 이력 기록 대기'
                        : HEALTH_REASONS[source.reason] || undefined}
                    </DataState>
                  ) : (
                    <span className="data-status-ready">✓ 정상</span>
                  )}
                </td>
                <td>
                  {source.failureCount === null ? '미확인' : `${source.failureCount}건`}
                  {!source.historyComplete && <small>7일 전체가 아닌 기록 시작 이후</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {health && !rows.length && <DataState kind="empty">확인된 소스 기록이 없습니다.</DataState>}
      {!compact && (
        <>
          <h3>수집 실패 기록</h3>
          <p>
            {recorded.length
              ? `${failures}건 · 관측이 시작된 ${recorded.length}개 소스 기준`
              : '기록 대기 · 과거 실패를 0건으로 표시하지 않습니다.'}
          </p>
          {latestFailure && (
            <p>
              마지막 사유:{' '}
              {HEALTH_REASONS[latestFailure.lastFailureReason] || HEALTH_REASONS.COLLECTION_FAILED}{' '}
              · {fmtMarketTime(latestFailure.lastFailureAt)}
            </p>
          )}
          <p className="footnote">
            동일 소스의 5분 수집 구간별 실패를 1건으로 집계 · 기록 시작 시각 이전의 실패는 미확인 ·
            연결 실패로 수신하지 못한 기록은 집계에 포함할 수 없습니다.
          </p>
          <details>
            <summary>계산·지연 기준</summary>
            <p>
              장중 기본 {HEALTH_LIMITS.intradayStaleMinutes}분, 마감 기대 수집시각 대비 유예{' '}
              {HEALTH_LIMITS.afterCloseGraceMinutes}분, 글로벌 지표{' '}
              {HEALTH_LIMITS.globalStaleMinutes}분 · 브리핑·일정은 장전 최대
              {HEALTH_LIMITS.briefingMorningMinutes}분·장중{HEALTH_LIMITS.briefingIntradayMinutes}분
              유예 반영 · 휴장·장전에는 직전 거래일의 마지막 수집시각을 확인합니다. 수집 정상은 원본
              시세가 실시간이라는 뜻이 아닙니다.
            </p>
            <p>참고용 · 투자 권유 아님</p>
          </details>
          <details className="data-state-examples">
            <summary>데이터 상태 표시 예시 · 실제 운영 상태 아님</summary>
            {Object.keys(DATA_STATES).map((kind) => (
              <DataState
                key={kind}
                kind={kind as any}
                lastSuccessAt={kind === 'stale' ? '2026-12-09T16:10:00+09:00' : undefined}
                onRetry={kind === 'error' ? () => {} : undefined}
              >
                예시
              </DataState>
            ))}
          </details>
        </>
      )}
      {health?.observedAt && (
        <p className="footnote">상태 확인 {fmtMarketTime(health.observedAt)}</p>
      )}
    </section>
  );
}
