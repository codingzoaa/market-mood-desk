import { useState, useMemo, useEffect } from 'react';
import { eligibleStocks, type Snapshot, type Stock } from './market';
import { buildLeadership } from './leadership-model.mjs';
import { movements, filterExplorer } from '../shared/explorer.mjs';
import { getSector, canonicalSector } from '../shared/sector-classification.mjs';
import { previousKrxTradingDay } from '../shared/krx-calendar.mjs';
import { sectorHref, tradingWindow } from '../shared/sector-analysis.mjs';
import { closingHighCandidates } from '../shared/market-briefing.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import ChangePct from './change-pct';
import { API_URL } from './live';
import index from './data/close-review-index.json';
export function SectorLinks({ date, name }: { date: string; name: string }) {
  return (
    <div className="mn4-actions">
      <a href="#sectors/rotation">순환매</a>
      <a href="#calendar">강세 캘린더</a>
      <a href="#sectors">ETF 상대강도</a>
      {[5, 20].map((n) => {
        const dates = tradingWindow(date, n),
          days = index.reviews.filter((d) => dates.includes(d.date));
        return (
          <span key={n}>
            {n}일 강세{' '}
            {days.length === n
              ? days.filter((d) =>
                  d.sectors.some((s) => canonicalSector(s.name) === canonicalSector(name)),
                ).length + '회'
              : '미확인'}{' '}
            · 리뷰 {days.length}/{n}
          </span>
        );
      })}
    </div>
  );
}
const defaults = { query: '', market: '', sector: '', category: '', sort: 'turnoverKRW' };
export default function Explorer({
  snapshots,
  date,
  stars,
  onStock,
  demo,
}: {
  snapshots: Snapshot[];
  date: string;
  stars: string[];
  onStock: (s: Stock) => void;
  demo: boolean;
}) {
  const [filters, set] = useState(() => {
    try {
      return { ...defaults, ...JSON.parse(sessionStorage.getItem('mn4-explorer') || '{}') };
    } catch {
      return defaults;
    }
  });
  const [limit, more] = useState(50),
    [feed, save] = useState<any>(null),
    [showMetrics, setShowMetrics] = useState(false);
  useEffect(() => {
    if (demo) return;
    const ac = new AbortController();
    fetch(API_URL + '/api/market-briefing?date=' + date, {
      signal: AbortSignal.any([ac.signal, AbortSignal.timeout(12000)]),
      credentials: 'omit',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!ac.signal.aborted && d?.date === date && Array.isArray(d.stockHighlights)) save(d);
      })
      .catch(() => {});
    return () => ac.abort();
  }, [date, demo]);
  const current = snapshots.find((d) => d.date === date);
  const rows = useMemo(() => {
    if (!current) return [];
    const valid = snapshots.map((d) => ({ ...d, stocks: eligibleStocks(d.stocks, d.etfs) }));
    const moves = movements(
      current,
      valid.find((d) => d.date === previousKrxTradingDay(date)),
    );
    const high = new Map(
      closingHighCandidates(current, !demo && feed?.date === date ? feed.stockHighlights : []).map(
        (s: any) => [s.symbol, s],
      ),
    );
    const scores = new Map(buildLeadership(valid, date).rows.map((s: any) => [s.symbol, s]));
    return eligibleStocks(current.stocks, current.etfs).map((s) => ({
      ...s,
      ...(scores.get(s.symbol) as any),
      ...(high.get(s.symbol) as any),
      move: moves.get(s.symbol),
    }));
  }, [current, snapshots, date, feed, demo]);
  const selected = filterExplorer(rows, { ...filters, stars });
  const update = (key: string, value: string) => {
    const next = { ...filters, [key]: value };
    set(next);
    more(50);
    try {
      sessionStorage.setItem('mn4-explorer', JSON.stringify(next));
    } catch {}
  };
  const reset = () => {
    set({ ...defaults });
    more(50);
    try { sessionStorage.removeItem('mn4-explorer'); } catch {}
  };
  const options = (key: string, label: string, values: string[]) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => update(key, e.target.value)}>
      <option value="">{label}</option>
      {values.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  );
  return (
    <section className="mn4-panel">
      <strong>
        {selected.length} / {rows.length}종목 ·{' '}
        {current ? fmtMarketTime(current.stockAsOf || current.asOf) : '자료 없음'}
      </strong>
      <div className="mn4-actions mn4-explorer-filters">
        <input
          aria-label="종목명 또는 코드"
          placeholder="종목명 · 코드"
          value={filters.query}
          onChange={(e) => update('query', e.target.value)}
        />
        {options('market', '전체 시장', ['KOSPI', 'KOSDAQ'])}
        {options(
          'sector',
          '전체 섹터',
          Array.from(new Set<string>(rows.map((s) => getSector(s)).filter(Boolean))).sort(),
        )}
        <select
          aria-label="정렬"
          value={filters.sort}
          onChange={(e) => update('sort', e.target.value)}
        >
          {Object.entries({
            turnoverKRW: '거래대금',
            changePct: '등락률',
            rs5: 'RS5',
            rs20: 'RS20',
            score: '주도주 점수',
          }).map(([v, l]) => (
            <option key={v} value={v}>
              {l} 순
            </option>
          ))}
        </select>
      </div>
      <div className="mn4-actions">
        {[
          '',
          '강세',
          '주도주',
          '신규',
          '이탈',
          '관심',
          'RS20 양수',
          '역사적 신고가',
          '52주 신고가',
          '상한가',
        ].map((c) => (
          <button
            key={c}
            aria-pressed={filters.category === c}
            onClick={() => update('category', c)}
          >
            {c || '전체'}
          </button>
        ))}
      </div>
      <p>
        강세 +4% 이상 · 주도주 강세 중 1,500억 이상 · 신규/이탈은 직전 거래일과 공통 관측 종목만
        비교 · 신고가/상한가는 100억 이상 검증분
      </p>
      <div className="mn4-explorer-controls"><button className="btn" onClick={reset}>필터 초기화</button><button className="btn mn4-mobile-metrics" aria-pressed={showMetrics} onClick={() => setShowMetrics(v => !v)}>{showMetrics ? '핵심 열만 보기' : 'RS·점수 상세 보기'}</button></div>
      <div className={'mn4-scroll mn4-explorer-scroll' + (showMetrics ? ' show-metrics' : '')} tabIndex={0} role="region" aria-label="종목 탐색 결과">
        <table>
          <thead>
            <tr>
              {['종목', '등락률', '대금(억)', '섹터', '변화', 'RS5', 'RS20', '점수'].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {selected.slice(0, limit).map((s: any) => {
              const sector = getSector(s);
              return (
                <tr key={s.symbol}>
                  <td>
                    <button className="text-link" onClick={() => onStock(s)}>
                      {s.name}
                    </button><small className="mn4-stock-subtitle">{s.symbol} · {sector || '미분류'}{s.move && s.move !== '해당 없음' ? ' · '+s.move : ''}</small>
                  </td>
                  <td>
                    <ChangePct value={s.changePct} />
                  </td>
                  <td>{Math.round(s.turnoverKRW / 1e8).toLocaleString()}</td>
                  <td>{sector ? <a href={sectorHref(sector)}>{sector}</a> : '기타'}</td>
                  <td>{s.move || '미확인'}</td>
                  {[s.rs5, s.rs20, s.score].map((v, i) => (
                    <td key={i}>{Number.isFinite(v) ? v.toFixed(2) : '—'}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!selected.length && <p role="status">{!current ? '선택한 날짜의 시세 자료가 없습니다. 조회 기준일을 확인하세요.' : !rows.length ? '수집된 유효 종목이 없습니다.' : '조건에 맞는 종목이 없습니다. 필터를 초기화하거나 조건을 변경하세요.'}</p>}
      {selected.length > limit && (
        <button className="btn" onClick={() => more(limit + 50)}>
          50개 더 보기
        </button>
      )}
      <p>
        <a href="#leaders">주도주 점수 계산 기준</a> · 참고용 · 투자 권유 아님
      </p>
    </section>
  );
}
