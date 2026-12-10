import { useEffect, useMemo, useState } from 'react';
import type { Snapshot } from './market';
import type { MarketDetails } from './market-details';
import { buildDayOverDay, withVerifiedHighs, DAY_OVER_DAY_RULES } from '../shared/day-over-day.mjs';
import { previousKrxTradingDay } from '../shared/krx-calendar.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { API_URL, liveMarketDetails } from './live';
import { analysisSamples } from './analysis-samples';
import DataState from './data-state';
export default function DayOverDay({
  snapshots,
  current,
  demo,
}: {
  snapshots: Snapshot[];
  current?: Snapshot;
  demo: boolean;
}) {
  const prevDate = current ? previousKrxTradingDay(current.date) : '';
  const prev = snapshots.find((s) => s.date === prevDate);
  const [detail, setDetail] = useState<{ date: string; details: MarketDetails | null } | null>(
    null,
  );
  const [highlights, setHighlights] = useState<any>(null);
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    setDetail(null);
    setFailed(false);
    if (demo || !prev || prev.details) return;
    const abort = new AbortController();
    liveMarketDetails(prev.date, abort.signal)
      .then((details) => {
        if (!abort.signal.aborted) setDetail({ date: prev.date, details });
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
  }, [prev?.date, prev?.details, demo, retry]);
  useEffect(() => {
    setHighlights(null);
    if (demo || !current || !prev) return;
    const abort = new AbortController();
    Promise.allSettled(
      [current.date, prev.date].map(async (date) => {
        const response = await fetch(API_URL + '/api/market-briefing?date=' + date, {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
        });
        if (!response.ok) throw Error();
        const text = await response.text();
        if (text.length > 2000000) throw Error();
        return JSON.parse(text);
      }),
    ).then((rows) => {
      if (!abort.signal.aborted)
        setHighlights({
          key: current.date,
          rows: rows.filter((r) => r.status === 'fulfilled').map((r: any) => r.value),
        });
    });
    return () => abort.abort();
  }, [current?.date, current?.asOf, prev?.date, demo]);
  const result = useMemo(() => {
    const previous = prev
      ? {
          ...prev,
          details: prev.details || (detail?.date === prev.date ? detail.details : undefined),
        }
      : undefined;
    const prepared = analysisSamples([current, previous].filter(Boolean) as Snapshot[]);
    const payloads = highlights && highlights.key === current?.date ? highlights.rows : [];
    return buildDayOverDay(
      withVerifiedHighs(
        prepared[0],
        payloads.find((p: any) => p.date === current?.date),
      ),
      withVerifiedHighs(
        prepared[1],
        payloads.find((p: any) => p.date === prev?.date),
      ),
    );
  }, [current, prev, detail, highlights]);
  return (
    <section className="panel day-over-day" aria-label="전 거래일 대비 달라진 점">
      <div className="section-title">
        <h2>어제와 달라진 점</h2>
        <small>{current ? fmtMarketTime(current.asOf) : ''}</small>
      </div>
      {result.kind ? (
        <DataState kind="empty">직전 거래일 {prevDate} 기록이 필요합니다.</DataState>
      ) : (
        <>
          {result.lines.length ? (
            <ul>
              {result.lines.map((line: string) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p>확인된 자료에서 표시 임계값 이상의 변화가 없습니다.</p>
          )}
          {failed && (
            <DataState kind="error" compact onRetry={() => setRetry((v) => v + 1)}>
              전 거래일 수급을 확인하지 못했습니다. 지수·종목 비교는 유지합니다.
            </DataState>
          )}
          <details>
            <summary>
              계산 기준 · {prevDate} 대비 · 비교 제외 {result.missing.length}항목
            </summary>
            <p>
              수집 보통주 표본 {result.sampleCounts?.prev || 0} → {result.sampleCounts?.today || 0}
              종목 · 현재 분류 기준. 지수 등락률 차이 {DAY_OVER_DAY_RULES.indexPP}%p 이상, 상승 종목
              비율 차이 {DAY_OVER_DAY_RULES.breadthPP}%p 이상. 섹터는 최소 3종목 단순 평균 TOP3.
              수급은 양일 모두 검증된 KRX+NXT 현물 합계만 비교합니다. 최대 5줄 표시
              {result.totalLines > 5 ? ' · 상세 변화 ' + result.totalLines + '건 중 5건' : ''}.
              신고가 확인값이 없는 날은 증감을 계산하지 않습니다.
            </p>
            {result.missing.length > 0 && <p>비교 제외: {result.missing.join(' · ')}</p>}
            <p>참고용 · 투자 권유 아님</p>
          </details>
        </>
      )}
    </section>
  );
}
