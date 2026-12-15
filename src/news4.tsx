import { useState, useEffect } from 'react';
import { API_URL } from './live';
import { issuesAt } from '../shared/radar.mjs';
import { sectorHref } from '../shared/sector-analysis.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import type { Stock, Snapshot } from './market';
import StockNews from './stock-news';
import calendar from './data/market-events.json';
import { readJournal, writeJournal } from './v2-model.mjs';
export function Radar({ date, stocks, demo }: { date: string; stocks: Stock[]; demo: boolean }) {
  const [data, set] = useState<any>(null),
    [q, search] = useState(''),
    [a, A] = useState(2),
    [v, V] = useState(1.5);
  useEffect(() => {
    if (demo) return;
    const ac = new AbortController();
    const load = async () => {
      if (document.hidden) return;
      const [radar, feed] = await Promise.all(
        ['radar', 'market-briefing'].map((p) =>
          fetch(API_URL + '/api/' + p + '?date=' + date, {
            credentials: 'omit',
            signal: AbortSignal.any([ac.signal, AbortSignal.timeout(12000)]),
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ),
      );
      if (!ac.signal.aborted)
        set({
          date,
          radar: radar?.date === date ? radar : null,
          feed: feed?.date === date ? feed : null,
        });
    };
    void load();
    const timer = setInterval(load, 300000);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [date, demo]);
  const { radar, feed } = !demo && data?.date === date ? data : {};
  const issues = feed?.newsUpdatedAt ? issuesAt(feed.news || [], feed.newsUpdatedAt, stocks) : [];
  const visibleIssues = issues.filter((x: any) => (x.title + x.theme).includes(q));
  const comparableRows = (radar?.rows || []).filter((r: any) => Number.isFinite(r.a) && Number.isFinite(r.v));
  return (
    <section className="mn4-panel">
      <h2>거래대금 × 뉴스 관심도</h2>
      <p>
        15:30 KST 표본 {radar?.samples ?? '—'}/21일 ·{' '}
        {radar?.asOf ? fmtMarketTime(radar.asOf) : '관측 미확인'}
      </p>
      <div className="mn4-actions">
        {[
          ['뉴스 A', a, A],
          ['대금 V', v, V],
        ].map(([name, val, fn]: any) => (
          <label key={name}>
            {name}{' '}
            <input
              type="number"
              min=".1"
              step=".1"
              value={val}
              onChange={(e) => fn(Math.max(0.1, Number(e.target.value)))}
            />
          </label>
        ))}
      </div>
      {!comparableRows.length && <p role="status">{demo ? '가상 모드에서는 관심도 데이터를 표시하지 않습니다.' : !data || data.date !== date ? '레이더 자료 확인 중…' : !radar ? '레이더 자료를 아직 불러오지 못했습니다.' : '비교 가능한 뉴스·거래대금 표본이 없습니다.'}</p>}
      <div className="mn4-quads">
        {['뉴스·대금 동반', '뉴스 중심', '대금 중심', '기준 미만'].map((label, i) => (
          <article key={label}>
            <strong>{label}</strong>
            {(radar?.rows || [])
              .filter(
                (r: any) =>
                  Number.isFinite(r.a) &&
                  Number.isFinite(r.v) &&
                  (r.a >= a ? 0 : 2) + (r.v >= v ? 0 : 1) === i,
              )
              .map((r: any) => (
                <p key={r.name}>
                  <a href={sectorHref(r.name)}>{r.name}</a> A {r.a.toFixed(2)} · V {r.v.toFixed(2)}
                </p>
              ))}
          </article>
        ))}
      </div>
      <p>
        최근 24시간 브리핑 고유 이슈(최대 30건)와 동일 구성 종목 누적 대금을 각각 직전 20거래일 동일
        구간 평균으로 나눕니다. 표본 부족·분모 0은 미확인으로 제외합니다. 참고용 · 투자 권유 아님
      </p>
      <h3>
        시장 이슈 기록 ·{' '}
        {feed?.newsUpdatedAt ? fmtMarketTime(feed.newsUpdatedAt) : '수집 시각 미확인'}
      </h3>
      <div className="mn4-actions">
        <input
          placeholder="테마 · 기사 검색"
          aria-label="이슈 검색"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {visibleIssues.map((x: any) => (
          <article key={x.id}>
            <p>
              <button className="text-link" onClick={() => search(x.theme)}>
                {x.theme}
              </button>{' '}
              · {x.title}
            </p>
            {x.articles.map((n: any) => (
              <a key={n.link} href={n.link} target="_blank" rel="noreferrer">
                {n.source} · {fmtMarketTime(n.published)} ↗{' '}
              </a>
            ))}
          </article>
        ))}
      {!visibleIssues.length && <p role="status">{!feed?.newsUpdatedAt ? '뉴스 수집 기록 미확인' : issues.length ? '검색 조건과 일치하는 이슈 없음' : '확인된 이슈 없음'}</p>}
    </section>
  );
}
export function StockTabs({
  stock,
  date,
  snapshots,
  demo,
}: {
  stock: Stock;
  date: string;
  snapshots: Snapshot[];
  demo: boolean;
}) {
  const [tab, set] = useState('요약'),
    [note, edit] = useState(() => readJournal(localStorage)[stock.symbol]?.note || ''),
    [msg, status] = useState('');
  const prices = snapshots
    .filter((d) => d.date <= date)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      p: d.stocks.find((s) => s.symbol === stock.symbol && s.name === stock.name)?.price,
    }))
    .filter((r) => Number.isFinite(r.p))
    .slice(-20);
  const events = calendar.events.filter(
    (e: any) =>
      e.at.slice(0, 10) >= date &&
      (e.symbol === stock.symbol || e.companies?.some((x: any) => x.symbol === stock.symbol)),
  );
  return (
    <>
      <div className="mn4-actions">
        {['요약', '차트', '뉴스', '공시', '리포트', '일정', '메모'].map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => set(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === '차트' && (
        <>
          <p>일별 관측가 · 원 / OHLC·수정주가·VWMA100 미연동</p>
          {!prices.length
            ? '관측값 없음'
            : prices.map((r) => (
                <div key={r.date}>
                  {r.date} <meter max={Math.max(...prices.map((x) => x.p!))} value={r.p} />{' '}
                  {r.p?.toLocaleString()}
                </div>
              ))}
        </>
      )}
      {(tab === '뉴스' || tab === '요약') && !demo && (
        <StockNews symbol={stock.symbol} name={stock.name} date={date} />
      )}
      {tab === '공시' && (
        <p>
          공시 원문 미연동 ·{' '}
          <a href="https://dart.fss.or.kr/" target="_blank" rel="noreferrer">
            DART ↗
          </a>
        </p>
      )}
      {tab === '리포트' && <p>검증된 리포트 미연동</p>}
      {tab === '일정' &&
        (events.length
          ? events.map((e) => (
              <p key={e.id}>
                {fmtMarketTime(e.at)} · {e.title}
              </p>
            ))
          : '등록 일정 없음')}
      {tab === '메모' && (
        <>
          <textarea
            aria-label="종목 메모"
            value={note}
            maxLength={3000}
            onChange={(e) => edit(e.target.value)}
          />
          <button
            className="btn"
            disabled={demo}
            onClick={() => {
              try {
                writeJournal(localStorage, readJournal(localStorage), stock.symbol, { note });
                window.dispatchEvent(new Event('mn4-journal'));
                status('이 기기에 저장됨');
              } catch {
                status('저장 실패');
              }
            }}
          >
            저장
          </button>
          {msg}
        </>
      )}
    </>
  );
}
