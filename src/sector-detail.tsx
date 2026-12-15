import {SectorLinks} from './explorer';
import SectorLadder from './sector-ladder';
import ValueChain from './value-chain';
import type { StockMapEntry } from './stock-map';
import { useEffect, useMemo, useState } from 'react';
import type { Snapshot, Stock } from './market';
import type { MarketDetails } from './market-details';
import { buildSectorAnalysis, SECTOR_STAGE_RULES } from '../shared/sector-analysis.mjs';
import { canonicalSector } from '../shared/sector-classification.mjs';
import { stockMapQuotes } from '../shared/stock-map-view.mjs';
import { sectorRelatedNews } from '../shared/sector-related-news.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { fmtPct } from '../shared/format.mjs';
import { dateDataState } from '../shared/data-state.mjs';
import { API_URL } from './live';
import { validateSectorPayload } from './sector-etfs';
import { analysisSamples } from './analysis-samples';
import DataState from './data-state';
import ChangePct from './change-pct';
const money = (v: number | null) =>
  typeof v === 'number' && Number.isFinite(v)
    ? (v / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '억'
    : '—';
const pp = (v: number | null) => fmtPct(v).replace('%', '%p');
function RsHistory({ series }: { series: any[] }) {
  const values = series
    .flatMap((row) => [row.rs5, row.rs20])
    .filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!values.length)
    return (
      <DataState kind="pending" compact>
        RS 추이를 계산할 연속 거래일 자료가 필요합니다.
      </DataState>
    );
  const low = Math.floor(Math.min(0, ...values) / 5) * 5,
    high = Math.max(low + 5, Math.ceil(Math.max(0, ...values) / 5) * 5);
  const x = (i: number) => 55 + (i / Math.max(1, series.length - 1)) * 480,
    y = (v: number) => 160 - ((v - low) / (high - low)) * 140;
  const path = (key: string) => {
    let drawing = false;
    return series
      .map((row, i) => {
        if (typeof row[key] !== 'number') {
          drawing = false;
          return '';
        }
        const command = (drawing ? 'L' : 'M') + x(i) + ',' + y(row[key]);
        drawing = true;
        return command;
      })
      .join(' ');
  };
  return (
    <svg
      className="sector-rs-history"
      viewBox="0 0 570 195"
      role="img"
      aria-label="코스피 대비 RS 5일 실선·20일 점선 추이. 날짜별 수치는 아래 표에 제공."
    >
      {Array.from({ length: 5 }, (_, i) => low + ((high - low) * i) / 4).map((v) => (
        <g key={v}>
          <line x1="55" x2="535" y1={y(v)} y2={y(v)} stroke="#dde5e1" />
          <text x="48" y={y(v) + 4} textAnchor="end">
            {v.toFixed(1)}%p
          </text>
        </g>
      ))}
      <path d={path('rs5')} fill="none" stroke="#246957" strokeWidth="2.5" />
      <path d={path('rs20')} fill="none" stroke="#855c20" strokeWidth="2.5" strokeDasharray="6 4" />
      {series.map(
        (row, i) =>
          (i % 5 === 0 || i === series.length - 1) && (
            <text key={row.date} x={x(i)} y="185" textAnchor="middle">
              {row.date.slice(5)}
            </text>
          ),
      )}
      {series.map((row, i) => (
        <g key={row.date}>
          {['rs5', 'rs20'].map(
            (k) =>
              typeof row[k] === 'number' && (
                <circle
                  key={k}
                  cx={x(i)}
                  cy={y(row[k])}
                  r="3"
                  fill={k === 'rs5' ? '#246957' : '#855c20'}
                >
                  <title>
                    {row.date} · {k.toUpperCase()} {pp(row[k])}
                  </title>
                </circle>
              ),
          )}
        </g>
      ))}
    </svg>
  );
}
export default function SectorDetail({
  name,
  snapshots,
  date,
  details,
  demo,
  onStock,
  registry = [],
}: {
  registry?: StockMapEntry[];
  name: string;
  snapshots: Snapshot[];
  date: string;
  details?: MarketDetails;
  demo: boolean;
  onStock: (stock: Stock) => void;
}) {
  const samples = useMemo(() => analysisSamples(snapshots), [snapshots]);
  const model = useMemo(() => buildSectorAnalysis(samples, date, name), [samples, date, name]);
  const quotes = useMemo(
    () => stockMapQuotes(snapshots, date, details),
    [snapshots, date, details],
  );
  const [remote, setRemote] = useState<any>(null),
    [retry, setRetry] = useState(0);
  const key = date + ':' + name;
  useEffect(() => {
    setRemote(null);
    if (demo || !model.group) return;
    const abort = new AbortController();
    const load = async () => {
      const paths = [
        '/api/sector-etfs?date=' + date,
        '/api/market-briefing?date=' + date,
        ...Array.from(
          { length: 7 },
          (_, i) =>
            '/api/sector-stock-news?date=' +
            new Date(Date.parse(date + 'T12:00:00Z') - i * 86400000).toISOString().slice(0, 10),
        ),
      ];
      const results = await Promise.allSettled(
        paths.map(async (path) => {
          const r = await fetch(API_URL + path, {
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(12000)]),
          });
          if (!r.ok) throw Error();
          const text = await r.text();
          if (text.length > 2000000) throw Error();
          return JSON.parse(text);
        }),
      );
      if (abort.signal.aborted) return;
      let etfs: any = null;
      try {
        if (results[0].status === 'fulfilled') {
          const checked = validateSectorPayload(results[0].value);
          if (checked.date === date)
            etfs = checked.rows.filter((r: any) => canonicalSector(r.sector) === name);
        }
      } catch {
        /* Invalid or stale payload is not displayed. */
      }
      setRemote({
        key,
        etfs,
        newsFailed: results.slice(1).every((r) => r.status === 'rejected'),
        partial: results.slice(1).some((r) => r.status === 'rejected'),
        news: sectorRelatedNews(
          results
            .slice(1)
            .filter((r) => r.status === 'fulfilled')
            .map((r: any) => r.value),
          model.group?.stocks || [],
          date,
        ),
      });
    };
    void load();
    const timer = setInterval(() => void load(), 300000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [key, demo, retry, model.group]);
  const data = remote?.key === key ? remote : null,
    r = SECTOR_STAGE_RULES;
  if (!model.group)
    return (
      <div className="sector-detail">
      <SectorLinks date={date} name={name}/>
        <section className="panel">
          <a href="#sectors">← 주도 섹터</a>
          <h2>{name}</h2>
          <DataState
            kind={
              snapshots.some((s) => s.date === date)
                ? 'empty'
                : dateDataState(date, { hasData: false }) || 'empty'
            }
            date={date}
          >
            선택 날짜에 이 섹터의 수집 보통주가 없습니다.
          </DataState>
        </section>
        <ValueChain
          name={name}
          registry={registry}
          snapshots={snapshots}
          date={date}
          details={details}
          onStock={onStock}
        />
      </div>
    );
  const g = model.group,
    series = model.history;
  const valid = series.filter((x: any) => x.turnoverKRW !== null),
    max = Math.max(1, ...valid.map((x: any) => x.turnoverKRW));
  return (
    <div className="sector-detail">
      <SectorLinks date={date} name={name}/>
      <section className="panel">
        <div className="section-title">
          <div>
            <a href="#sectors">← 주도 섹터</a>
            <h2>선택일 섹터 요약</h2>
          </div>
          <span className="badge" title="규칙 기반 참고 단계 · 매수·매도 신호가 아닙니다.">
            {model.stage.label}
          </span>
        </div>
        <div className="sector-detail-summary">
          <span>
            표본 평균{' '}
            <strong>
              <ChangePct
                value={g.changePct}
                className={g.changePct > 0 ? 'positive' : g.changePct < 0 ? 'negative' : ''}
              />
            </strong>
          </span>
          <span>
            거래대금 <strong>{money(g.turnoverKRW)}</strong>
          </span>
          <span>
            상승 비율{' '}
            <strong>
              {g.up}/{g.count} · {((g.up / g.count) * 100).toFixed(1)}%
            </strong>
          </span>
          <span>
            보통주 <strong>{g.count}종목</strong>
          </span>
        </div>
        <p className="footnote">
          {date} ·{' '}
          {fmtMarketTime(
            snapshots.find((s) => s.date === date)?.stockAsOf ||
              snapshots.find((s) => s.date === date)?.asOf,
          )}{' '}
          · 수집 표본이며 업종 전체 수익률이 아닙니다. 현재 공통 분류를 과거 자료에도 적용합니다.
        </p>
      </section>
      <section className="panel" aria-label="섹터 과열·지속성">
        <h3>과열·지속성 · {model.stage.label}</h3>
        {model.stage.kind && (
          <DataState kind={model.stage.kind}>
            최소 {r.minimum}종목 · 직전 {r.baseline}거래일의 동일 구성 종목 자료가 필요합니다.
          </DataState>
        )}
        <p>
          확인된 상승 연속 {model.streak}거래일{model.streakCensored ? ' · 이전 구간 미확인' : ''} ·
          거래대금 배수{' '}
          {model.turnoverMultiple === null ? '—' : model.turnoverMultiple.toFixed(2) + '배'} · RS5{' '}
          {pp(model.rs5)} · RS20 {pp(model.rs20)}
        </p>
        <details>
          <summary>계산 기준 · 표본 {g.count}종목</summary>
          <p>
            선택일 구성 종목을 고정합니다. 하루라도 종목 자료가 빠지면 해당 거래일은 계산하지
            않습니다. 섹터 수익률은 일별 종목 단순 평균을 복리 연결하며 RS는 같은 기간 코스피 복리
            수익률을 뺀 %p입니다. 거래대금 배수 = 선택일 합계 ÷ 선택일을 제외한 직전 {r.baseline}
            거래일 평균.
          </p>
          <p>
            과열: 양(+)의 평균 등락률 {r.hotDays}일 이상 연속 + 거래대금 {r.turnoverMultiple}배 이상
            + RS5−RS20 ≥ {r.rsSurgePP}%p. 진행: 상승 {r.progressingDays}일 이상 연속 + RS5 &gt; 0.
            초기: 상승 1일 이상 + RS5 &gt; 0. 나머지는 해당 없음. 필요한 관측치가 없으면 계산 대기.
          </p>
          <p>참고용 · 투자 권유 아님 · 단계는 매수·매도 신호가 아닙니다.</p>
        </details>
      </section>
      <section className="panel">
        <h3>구성 종목 · {g.count}종목</h3>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>종목</th>
                <th>등락률</th>
                <th>거래대금</th>
                <th>시가총액</th>
              </tr>
            </thead>
            <tbody>
              {[...g.stocks]
                .sort((a, b) => b.turnoverKRW - a.turnoverKRW)
                .map((s) => (
                  <tr key={s.symbol}>
                    <th>
                      <button className="text-link" onClick={() => onStock(s)}>
                        {s.name}
                      </button>
                      <small> {s.symbol}</small>
                    </th>
                    <td
                      className={s.changePct > 0 ? 'positive' : s.changePct < 0 ? 'negative' : ''}
                    >
                      <ChangePct value={s.changePct} />
                    </td>
                    <td>{money(s.turnoverKRW)}</td>
                    <td className="muted">{money(quotes.get(s.symbol)?.marketCap ?? null)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="footnote">
          시가총액은 같은 날짜·코드·회사명·시장으로 확인한 자료만 표시합니다.
        </p>
      </section>
      <section className="panel">
        <h3>
          거래대금 추이 · RS5 {pp(model.rs5)} / RS20 {pp(model.rs20)}
        </h3>
        <p className="footnote">
          선택일 구성 종목 기준 · 누락 거래일은 빈 칸 · 막대에 날짜·값 툴팁
        </p>
        <div
          className="sector-history"
          role="img"
          aria-label="거래대금 추이. 아래 상세 표에서 날짜별 값 확인 가능."
        >
          {series.map((x: any) => (
            <div key={x.date} title={x.date + ' · ' + money(x.turnoverKRW)}>
              <span
                style={{
                  height:
                    x.turnoverKRW === null ? 0 : Math.max(1, (x.turnoverKRW / max) * 100) + '%',
                }}
              />
              <small>{x.date.slice(5)}</small>
            </div>
          ))}
        </div>
        <p className="footnote">RS5 실선 · RS20 점선 · 코스피 대비 %p</p>
        <RsHistory series={series} />
        <details>
          <summary>날짜별 수치 · 거래대금·일별 평균 등락률</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>거래일</th>
                  <th>확인 종목</th>
                  <th>평균 등락률</th>
                  <th>거래대금</th>
                  <th>RS5</th>
                  <th>RS20</th>
                </tr>
              </thead>
              <tbody>
                {series.map((x: any) => (
                  <tr key={x.date}>
                    <th>{x.date}</th>
                    <td>
                      {x.count}/{g.count}
                    </td>
                    <td>
                      <ChangePct value={x.changePct} />
                    </td>
                    <td>{money(x.turnoverKRW)}</td>
                    <td>{pp(x.rs5)}</td>
                    <td>{pp(x.rs20)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="panel">
        <h3>관련 뉴스</h3>
        {demo ? (
          <DataState kind="empty">가상 종목에 실제 뉴스를 연결하지 않습니다.</DataState>
        ) : !data ? (
          <p role="status">뉴스를 불러오는 중…</p>
        ) : (
          <>
            {data.partial && (
              <DataState kind="error" compact onRetry={() => setRetry((v) => v + 1)}>
                일부 날짜의 뉴스 연결을 확인하지 못했습니다.
              </DataState>
            )}
            {data.news.length ? (
              <ul className="sector-detail-news">
                {data.news.map((n: any) => (
                  <li key={n.link + n.headline}>
                    <a href={n.link} target="_blank" rel="noopener noreferrer">
                      {n.headline}
                    </a>
                    <small>
                      {n.source} · {fmtMarketTime(n.published)}
                    </small>
                  </li>
                ))}
              </ul>
            ) : (
              <DataState
                kind={data.newsFailed ? 'error' : 'empty'}
                onRetry={() => setRetry((v) => v + 1)}
              >
                최근 7일 수집 자료에 구성 종목과 직접 관련된 기사가 없습니다.
              </DataState>
            )}
          </>
        )}
        <p className="footnote">제목·링크·출처·시각만 표시합니다. 기사 본문은 저장하지 않습니다.</p>
      </section>
      <section className="panel">
        <h3>관련 ETF · ETF 기준</h3>
        {demo ? (
          <DataState kind="empty">가상 데이터에 실제 ETF를 연결하지 않습니다.</DataState>
        ) : !data ? (
          <p role="status">ETF를 불러오는 중…</p>
        ) : data.etfs === null ? (
          <DataState kind="error" onRetry={() => setRetry((v) => v + 1)}>
            선택 날짜의 ETF 기록을 확인하지 못했습니다.
          </DataState>
        ) : data.etfs.length ? (
          <ul>
            {data.etfs.map((e: any) => (
              <li key={e.symbol}>
                {e.name} · {e.symbol} · <ChangePct value={e.todayChangePct} />
              </li>
            ))}
          </ul>
        ) : (
          <DataState kind="empty">
            현재 ETF 목록에서 이 섹터와 일치하는 대표명이 없습니다.
          </DataState>
        )}
        <p className="footnote">ETF 수익률은 구성 종목·가중치가 달라 종목 평균과 차이가 납니다.</p>
      </section>
      <SectorLadder snapshots={samples} date={date} name={name} onStock={onStock} />
      <ValueChain
        name={name}
        registry={registry}
        snapshots={snapshots}
        date={date}
        details={details}
        onStock={onStock}
      />
    </div>
  );
}
