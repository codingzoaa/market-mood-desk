import ChangePct from './change-pct';
import DataState from './data-state';
import { fmtPct } from '../shared/format.mjs';
import InfoDisclosure from './info-disclosure';
import React, { useEffect, useMemo, useState } from 'react';
import { eligibleStocks, type Snapshot, type Stock } from './market';
import { closeReviewIndex, loadCloseReview, type CloseReview } from './close-reviews';
import { createLeadershipBuilder, LEADERSHIP_WEIGHTS } from './leadership-model.mjs';
const pct = (n: number | null | undefined, suffix = '%') => fmtPct(n).replace('%', suffix);
const num = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? '—' : n.toFixed(1);
const money = (n: number) => Math.round(n / 1e8).toLocaleString('ko-KR') + '억';
const tone = (n: number | null) => (n == null ? '' : n > 0 ? 'positive' : n < 0 ? 'negative' : '');
export default function LeadershipPanel({
  snapshots,
  date,
  demo,
  onStock,
  hideHeading = false,
}: {
  hideHeading?: boolean;
  snapshots: Snapshot[];
  date: string;
  demo: boolean;
  onStock: (s: Stock) => void;
}) {
  const [board, setBoard] = useState('ALL'),
    [group, setGroup] = useState('ALL'),
    [sort, setSort] = useState('score'),
    [query, setQuery] = useState('');
  const clean = useMemo(
    () =>
      snapshots.map((s) => ({
        ...s,
        stocks: eligibleStocks(s.stocks, s.etfs).filter(
          (x) => !(/스팩|SPAC/i.test(x.name) || /(?:우|우B|우C|우선주)$/.test(x.name)),
        ),
      })),
    [snapshots],
  );
  const [weights, setWeights] = useState<Record<string, number>>({ ...LEADERSHIP_WEIGHTS });
  const [columns, setColumns] = useState<string[]>([]);
  const builder = useMemo(() => createLeadershipBuilder(clean, weights), [clean, weights]);
  const data = useMemo(() => builder(date), [builder, date]);
  const history = useMemo(
    () =>
      clean
        .filter((s) => s.date <= date)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-10)
        .map((s) => ({ date: s.date, rows: builder(s.date).rows })),
    [clean, date, builder],
  );
  const [evidenceOpen, setEvidenceOpen] = useState(false),
    [retry, setRetry] = useState(0),
    [archive, setArchive] = useState<{
      date: string;
      review?: CloseReview;
      failed?: boolean;
    } | null>(null);
  const registered = !demo && closeReviewIndex.some((r) => r.date === date);
  useEffect(() => {
    if (!evidenceOpen || !registered) return;
    let active = true;
    loadCloseReview(date)
      .then((review) => {
        if (active) setArchive({ date, review });
      })
      .catch(() => {
        if (active) setArchive({ date, failed: true });
      });
    return () => {
      active = false;
    };
  }, [date, registered, evidenceOpen, retry]);
  const review = archive?.date === date && !demo ? archive.review : undefined;
  const optionalColumns = [
    '섹터',
    '시장 RS',
    '5일 RS',
    '20일 RS',
    '섹터 RS',
    '시장 비중',
    '비중 변화',
    '섹터 비중',
    '동반 상승',
  ];
  const shown = data.rows
    .filter(
      (s) =>
        (board === 'ALL' || s.market === board) &&
        (group === 'ALL' || s.sector === group) &&
        (!query ||
          [s.name, s.symbol, s.sector || ''].some((x) =>
            x.toLowerCase().includes(query.toLowerCase()),
          )),
    )
    .sort(
      (a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity) || b.turnoverKRW - a.turnoverKRW,
    );
  return (
    <div className="leadership-page">
      <section className="panel">
        <div className="section-title">
          {!hideHeading && (
            <div>
              <span className="eyebrow">MARKET LEADERSHIP</span>
              <h2>주도주 분석 · {date}</h2>
            </div>
          )}
          <span className="badge">{demo ? '가상 예시' : data.count + '종목 표본'}</span>
        </div>
        <p className="footnote">
          {demo ? '가상 예시 · ' : ''}
          {data.source || '선택일 시세 없음'} ·{' '}
          {data.asOf
            ? new Date(data.asOf).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
            : '미등록'}{' '}
          KST
        </p>
        <div className="leadership-kpis">
          <div>
            <small>수집 종목</small>
            <strong>{data.count}</strong>
          </div>
          <div>
            <small>점수 산출</small>
            <strong>{data.rows.filter((s) => s.score != null).length}</strong>
          </div>
          <div>
            <small>분류 섹터</small>
            <strong>{data.sectors.length}</strong>
          </div>
          <div>
            <small>저장 관측일</small>
            <strong>{data.history}</strong>
          </div>
        </div>
        <InfoDisclosure title="표본·점수 계산 기준">
          <p className="footnote">
            시장 전체가 아닌 수집 종목 표본 기준입니다. 5·20일 RS는 저장된 관측일의 일간 등락률을
            누적하며 모든 해당 관측일에 종목·지수가 있어야 계산합니다. 휴장·수집 누락 및 종가 확정
            여부에 따라 실제 거래일 수익률과 다를 수 있습니다.
          </p>
          <p className="footnote">
            기본 가격·거래대금 가중치: 당일 시장 RS 30%, 시장 내 표본 대금 비중 25%, 자기 제외 섹터
            RS 20%, 섹터 대금 비중 15%, 자기 제외 동반 상승 비율 10%. 각 지표는 표본 내 백분위. 결측
            요인의 가중치를 제외하고 나머지를 재정규화합니다. 일부 지표만 반영된 점수는 반영 비율을
            함께 표시하며 전체 지표 점수와 비교에 주의하세요. 기타 분류는 순위에서 제외합니다.
            뉴스·실적·분봉 선행성은 점수에 포함하지 않음.
          </p>
        </InfoDisclosure>
      </section>
      <InfoDisclosure title="섹터 자금 집중" panel>
        <div className="table-scroll">
          <table className="leadership-table leadership-sectors">
            <thead>
              <tr>
                <th>섹터</th>
                <th>평균 등락</th>
                <th>거래대금</th>
                <th>표본 비중</th>
                <th>상승 비율</th>
                <th>종목 수</th>
                <th>대표 종목</th>
              </tr>
            </thead>
            <tbody>
              {data.sectors.map((s) => (
                <tr key={s.name}>
                  <td data-label="섹터">
                    <button className="text-link" onClick={() => setGroup(s.name)}>
                      {s.name}
                    </button>
                  </td>
                  <td data-label="평균 등락" className={tone(s.change)}>
                    <ChangePct value={s.change} />
                  </td>
                  <td data-label="거래대금">{money(s.turnover)}</td>
                  <td data-label="표본 비중">{num(s.share)}%</td>
                  <td data-label="상승 비율">{num(s.breadth)}%</td>
                  <td data-label="종목 수">{s.count}</td>
                  <td data-label="대표 종목">{s.leaders.map((x) => x.name).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data.count && <DataState kind="empty">저장된 선택일 시세가 없습니다.</DataState>}
      </InfoDisclosure>
      <section className="panel">
        <div className="section-title">
          <h2>주도주 순위</h2>
          <span className="badge">{shown.length}종목</span>
        </div>
        <div className="leadership-controls">
          <select aria-label="시장" value={board} onChange={(e) => setBoard(e.target.value)}>
            <option value="ALL">전체 시장</option>
            <option>KOSPI</option>
            <option>KOSDAQ</option>
          </select>
          <select aria-label="섹터" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="ALL">전체 섹터</option>
            {data.sectors.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </select>
          <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value)}>
            {[
              ['score', '잠정 점수'],
              ['changePct', '등락률'],
              ['turnoverKRW', '거래대금'],
              ['rs1', '당일 시장 RS'],
              ['rs5', '5일 RS'],
              ['rs20', '20일 RS'],
              ['sectorRS', '섹터 RS'],
              ['shareDelta', '대금 비중 변화'],
            ].map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            aria-label="종목 검색"
            placeholder="종목명 / 코드"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <details className="leadership-settings">
          <summary>표 열·점수 가중치 설정</summary>
          <fieldset>
            <legend>추가 표시 열</legend>
            {optionalColumns.map((label) => (
              <label key={label}>
                <input
                  type="checkbox"
                  checked={columns.includes(label)}
                  onChange={(e) =>
                    setColumns((old) =>
                      e.target.checked ? [...old, label] : old.filter((x) => x !== label),
                    )
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>점수 가중치 · 합계에 맞춰 자동 정규화</legend>
            {Object.entries(weights).map(([key, value]) => (
              <label key={key}>
                {
                  {
                    rs1: '당일 시장 RS',
                    marketShare: '시장 대금 비중',
                    sectorRS: '섹터 RS',
                    sectorShare: '섹터 대금 비중',
                    breadth: '동반 상승',
                  }[key]
                }
                <input
                  aria-label={key + ' 가중치'}
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={value}
                  onChange={(e) =>
                    setWeights((old) => ({
                      ...old,
                      [key]: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                />
              </label>
            ))}
          </fieldset>
        </details>
        <div className="table-scroll leadership-rank-desktop">
          <table className="leadership-table">
            <thead>
              <tr>
                {[
                  '순위',
                  '종목',
                  '등락률',
                  '거래대금',
                  '점수',
                  ...optionalColumns.filter((x) => columns.includes(x)),
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.market + ':' + s.symbol}>
                  <td>{s.rank ?? '—'}</td>
                  <td>
                    <button className="text-link" onClick={() => onStock(s)}>
                      {s.name}
                    </button>
                    <small>
                      {s.symbol} · {s.market}
                    </small>
                  </td>
                  <td className={tone(s.changePct)}>
                    <ChangePct value={s.changePct} />
                  </td>
                  <td>{money(s.turnoverKRW)}</td>
                  <td
                    title={
                      '반영 가중치 ' +
                      num(s.scoreCoverage) +
                      '% · 결측: ' +
                      (s.missingFactors.join(', ') || '없음')
                    }
                  >
                    <strong>{num(s.score)}</strong>
                    {s.score != null && s.scoreCoverage < 100 && (
                      <small>일부 지표 · {num(s.scoreCoverage)}% 반영</small>
                    )}
                  </td>
                  {[
                    ['섹터', s.sector || '기타'],
                    ['시장 RS', pct(s.rs1)],
                    ['5일 RS', pct(s.rs5)],
                    ['20일 RS', pct(s.rs20)],
                    ['섹터 RS', pct(s.sectorRS)],
                    ['시장 비중', pct(s.marketShare)],
                    ['비중 변화', pct(s.shareDelta, '%p')],
                    ['섹터 비중', pct(s.sectorShare)],
                    ['동반 상승', pct(s.breadth)],
                  ]
                    .filter(([label]) => columns.includes(label))
                    .map(([label, value]) => (
                      <td key={label}>{value}</td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="leadership-mobile-list" aria-label="모바일 주도주 순위">
          {shown.map((s) => (
            <li key={s.symbol}>
              <div className="leadership-card-heading">
                <span className="leadership-rank">{s.rank ?? '—'}</span>
                <div>
                  <button className="text-link" onClick={() => onStock(s)}>
                    {s.name}
                  </button>
                  <small>
                    {s.symbol} · {s.market} · {s.sector || '미분류'}
                  </small>
                </div>
                <div className="leadership-score">
                  <small>잠정 점수</small>
                  <strong>{num(s.score)}</strong>
                  {s.score != null && s.scoreCoverage < 100 && (
                    <small>일부 지표 · {num(s.scoreCoverage)}% 반영</small>
                  )}
                </div>
              </div>
              <dl className="leadership-card-metrics">
                <div>
                  <dt>등락률</dt>
                  <dd className={tone(s.changePct)}>
                    <ChangePct value={s.changePct} />
                  </dd>
                </div>
                <div>
                  <dt>거래대금</dt>
                  <dd>{money(s.turnoverKRW)}</dd>
                </div>
                <div>
                  <dt>시장 RS</dt>
                  <dd className={tone(s.rs1)}>
                    <ChangePct value={s.rs1} />
                  </dd>
                </div>
              </dl>
              <details className="leadership-stock-detail">
                <summary>{s.name} 상세 지표</summary>
                <dl className="leadership-detail-metrics">
                  {[
                    ['5일 RS', pct(s.rs5)],
                    ['20일 RS', pct(s.rs20)],
                    ['섹터 RS', pct(s.sectorRS)],
                    ['시장 비중', pct(s.marketShare)],
                    ['비중 변화', pct(s.shareDelta, '%p')],
                    ['섹터 비중', pct(s.sectorShare)],
                    ['동반 상승', pct(s.breadth)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            </li>
          ))}
        </ol>
        {!shown.length && <DataState kind="empty">조건에 맞는 종목이 없습니다.</DataState>}
        <p className="footnote">
          — 는 자료 없음. 전일 비중 변화는 저장된 직전 관측일 대비이며 장중 누적 대금과 마감 대금의
          시간 차이 및 표본 변경에 영향을 받습니다.
        </p>
      </section>
      <InfoDisclosure title="최근 10개 관측일 순위 변화" panel>
        <div className="table-scroll">
          <table className="leadership-table">
            <thead>
              <tr>
                <th>종목</th>
                {history.map((h) => (
                  <th key={h.date}>{h.date.slice(5)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows
                .filter((x) => x.rank != null)
                .slice(0, 15)
                .map((s) => (
                  <tr key={s.symbol}>
                    <td>{s.name}</td>
                    {history.map((h) => {
                      const rank = h.rows.find((x) => x.symbol === s.symbol)?.rank;
                      return (
                        <td
                          key={h.date}
                          style={{
                            background:
                              rank != null && rank <= 10 ? 'rgba(43,111,79,.16)' : undefined,
                          }}
                        >
                          {rank ?? '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="footnote">
          현재 상위 15종목의 관측일별 순위. — 는 미수집 또는 점수 미산출이며 순위 이탈로 단정하지
          않습니다.
        </p>
      </InfoDisclosure>
      <InfoDisclosure title="뉴스·공시·실적 근거" panel onToggle={setEvidenceOpen}>
        {review ? (
          <>
            <p>{review.summary}</p>
            {review.sectors.map((s) => (
              <article className="leadership-reason" key={s.name}>
                <strong>
                  {s.name} · {s.leader}
                </strong>
                <p>{s.reason}</p>
                <small>{s.companions}</small>
                <div>
                  {s.sourceIds
                    .map((i) => review.sources[i])
                    .filter(Boolean)
                    .map((src, i) => (
                      <a key={i} href={src.url} target="_blank" rel="noopener noreferrer">
                        {src.title}
                      </a>
                    ))}
                </div>
              </article>
            ))}
            <p className="footnote">{review.coverageNote}</p>
          </>
        ) : registered ? (
          <div role="status">
            <p>
              {archive?.date === date && archive.failed
                ? '리뷰 본문 연결 지연 · 다시 시도하세요.'
                : '선택한 날짜의 리뷰 근거를 불러오고 있습니다.'}
            </p>
            {archive?.failed && (
              <button onClick={() => setRetry((value) => value + 1)}>다시 불러오기</button>
            )}
          </div>
        ) : (
          <p>선택일에 등록된 검증 마감 리뷰가 없습니다. 상승 재료 미확인.</p>
        )}
        <p className="footnote">
          기존 마감 리뷰 근거만 표시합니다. 분봉 선행성·OpenDART 공시/확정 실적 자동 연동 및 뉴스
          점수는 미구현이며 추정값을 사용하지 않습니다.
        </p>
      </InfoDisclosure>
    </div>
  );
}
