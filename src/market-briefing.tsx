import DayNarrative from './day-narrative';
import type { MarketDetails } from './market-details';
import ChangePct from './change-pct';
import DataState from './data-state';
import { selectBriefingSectors } from '../shared/briefing-structure.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { fmtPct as percent } from '../shared/format.mjs';
import { isDebugMode } from '../shared/debug-mode.mjs';
import BriefingSectorStocks from './briefing-sector-stocks';
import { CalendarEvent } from './event-calendar';
import { calendarDayCounts } from '../shared/event-calendar.mjs';
import { briefingClock, briefingSession, briefingOrder } from '../shared/briefing-layout.mjs';
import { BriefingNewsBoard, BriefingLeaderBoard } from './briefing-boards';
import {
  selectMorningIssues,
  closingBriefingSnapshot,
  closingThemeSelection,
} from '../shared/briefing-selection.mjs';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Snapshot, Stock } from './market';
import { API_URL, liveMarketDetails } from './live';
import {
  briefingDay,
  briefingSectors,
  closingCandidates,
  intradayBriefingCandidates,
  closingHighCandidates,
  groupBriefingNews,
  upcomingEvents,
} from '../shared/market-briefing.mjs';
import calendar from './data/market-events.json';

const money = (n: number) => `${Math.round(n / 1e8).toLocaleString('ko-KR')}억`;
const time = (s?: string) => fmtMarketTime(s, 'time');
const dateTime = (s: string) => fmtMarketTime(s);
const tone = (n: number) => (n > 0 ? 'positive' : n < 0 ? 'negative' : '');
function sectorGroups(items: any[], key: (item: any) => string) {
  const groups = new Map<string, any[]>();
  for (const item of items) {
    const name = key(item) || '미분류';
    const rows = groups.get(name) || [];
    rows.push(item);
    groups.set(name, rows);
  }
  return [...groups].map(([name, rows]) => ({ name, rows }));
}
function Fold({
  id,
  title,
  meta,
  description,
  children,
  active = false,
}: {
  active?: boolean;
  id: string;
  title: string;
  meta?: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <details
      key={id + String(active)}
      open={active}
      className={'briefing-fold' + (active ? ' briefing-active-session' : '')}
      id={id}
    >
      <summary>
        <span>
          <strong>{title}</strong>
          {meta && <small>{meta}</small>}
          <span className="briefing-fold-description">{description}</span>
        </span>
        <span className="briefing-chevron" aria-hidden="true">
          ⌄
        </span>
      </summary>
      <div className="briefing-fold-body">{children}</div>
    </details>
  );
}
export default function MarketBriefing({
  date,
  snapshots,
  demo,
  registry,
  onStock,
  hideHeading = false,
  details,
  embeddedSession,
}: {
  embeddedSession?: 'premarket' | 'intraday' | 'close';
  hideHeading?: boolean;
  details?: MarketDetails;
  date: string;
  snapshots: Snapshot[];
  demo: boolean;
  registry: any[];
  onStock: (stock: Stock & { quoteDate?: string; quoteAsOf?: string }) => void;
}) {
  const [globalFeed, setGlobalFeed] = useState<any>(null),
    [simulation, setSimulation] = useState(''),
    [sessionChoice, setSessionChoice] = useState<string | null>(null),
    [capDetails, setCapDetails] = useState<any>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [state, setState] = useState<any>(null),
    [failed, setFailed] = useState(false),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (demo) return;
    const abort = new AbortController();
    fetch(API_URL + '/api/market-indicators?date=' + encodeURIComponent(date), {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
    })
      .then(async (r) => {
        if (!r.ok) throw Error('GLOBAL');
        const d = await r.json();
        if (d.observationDate === date && Array.isArray(d.rows) && !abort.signal.aborted)
          setGlobalFeed(d);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [date, demo]);
  useEffect(() => {
    if (demo) return;
    const abort = new AbortController();
    const refresh = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const response = await fetch(
          API_URL + '/api/market-briefing?history=1&date=' + encodeURIComponent(date),
          {
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
          },
        );
        if (!response.ok) throw Error('BRIEFING_HTTP');
        const text = await response.text();
        if (text.length > 5000000) throw Error('SIZE');
        const feed = JSON.parse(text);
        if (
          feed.schemaVersion !== 1 ||
          feed.date !== date ||
          !Array.isArray(feed.news) ||
          !Array.isArray(feed.events)
        )
          throw Error('FORMAT');
        if (!abort.signal.aborted) {
          setState(feed);
          setFailed(false);
          setNow(Date.now());
        }
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 300000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [date, demo]);
  const feed = !demo && state?.date === date ? state : null,
    current = snapshots.find((s) => s.date === date),
    previous = snapshots
      .filter((s) => s.date < date)
      .sort((a, b) => a.date.localeCompare(b.date))
      .at(-1);
  const leaderSnapshot = useMemo(() => closingBriefingSnapshot(snapshots, date), [snapshots, date]);
  const sectors = useMemo(() => closingThemeSelection(leaderSnapshot), [leaderSnapshot]);
  const leaderDate = leaderSnapshot?.date,
    leaderAsOf = leaderSnapshot?.stockAsOf || leaderSnapshot?.asOf;
  useEffect(() => {
    if (demo || !leaderDate || leaderSnapshot?.details?.heatmap) return;
    const abort = new AbortController();
    let pending = false;
    const refresh = async () => {
      if (document.visibilityState === 'hidden' || pending) return;
      pending = true;
      try {
        const details = await liveMarketDetails(leaderDate, abort.signal);
        if (!abort.signal.aborted) setCapDetails(details);
      } catch {
      } finally {
        pending = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 300000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [demo, leaderDate, leaderSnapshot?.details?.heatmap]);
  const capSource =
      leaderSnapshot?.details?.heatmap ||
      (capDetails?.date === leaderDate ? capDetails?.heatmap : null),
    marketCaps = new Map<string, number>(
      (capSource?.stocks || []).map((stock) => [stock.symbol, stock.marketCap]),
    );
  const summaryThemes = selectBriefingSectors(
    closingThemeSelection(current?.stocks?.length ? current : leaderSnapshot),
    marketCaps,
  )
    .primary.sort((a, b) => b.change - a.change || b.turnover - a.turnover)
    .slice(0, 3);
  const debug = isDebugMode(),
    clock = briefingClock(now, debug ? simulation : ''),
    automaticSession = briefingSession(clock),
    selectedSession = embeddedSession || sessionChoice,
    activeSession = selectedSession || automaticSession,
    sessionOrder = briefingOrder(
      selectedSession
        ? { premarket: '08:40', intraday: '12:00', close: '16:10' }[selectedSession] || clock
        : clock,
    );
  useEffect(() => setSessionChoice(null), [date, automaticSession]);
  const eventCounts = calendarDayCounts(
      feed?.sourceStatus?.events === 'ready'
        ? feed.events
        : [...(feed?.events || []), ...calendar.events],
      date,
      now,
    ),
    eventRows = eventCounts.remaining;
  const schedule = (
    <article
      id="briefing-schedule"
      className={
        'briefing-overview-card briefing-schedule ' +
        (!eventRows.length ? 'briefing-schedule-empty ' : '') +
        (eventRows.length <= 2 ? 'briefing-schedule-banner' : 'briefing-schedule-panel')
      }
    >
      <header>
        <h3>
          오늘 남은 일정·이슈 <small>{eventRows.length}건</small>
        </h3>
        {eventCounts.ended > 0 && (
          <small
            className="briefing-event-counts"
            title="중요도 높은 일정 기준 · 종료는 예정 시각 경과를 뜻하며 실제 행사 종료를 확인한 값은 아닙니다."
          >
            오늘 전체 {eventCounts.total}건 · 종료 {eventCounts.ended}건
          </small>
        )}
        <a href="#events">전체 일정 →</a>
      </header>
      {eventRows.length ? (
        <div className="briefing-adaptive-events">
          {eventRows.map((e) => (
            <details key={e.id}>
              <summary>
                <time>{e.dateOnly ? '시각 미정' : time(e.at)}</time>
                <span>{e.title}</span>
                <b aria-hidden="true">⌄</b>
              </summary>
              <CalendarEvent event={e} />
            </details>
          ))}
        </div>
      ) : (
        <DataState kind="empty">오늘 남은 중요 일정 없음</DataState>
      )}
    </article>
  );
  const leaderStocks = useMemo(() => intradayBriefingCandidates(leaderSnapshot), [leaderSnapshot]);
  const cutoff = date + 'T09:00:00+09:00',
    start =
      previous?.stockAsOf ||
      previous?.asOf ||
      new Date(Date.parse(cutoff) - 86400000).toISOString();
  const overseas =
    !demo && globalFeed?.observationDate === date
      ? globalFeed.rows.filter(
          (r) =>
            ['nasdaq', 'sp500', 'dow', 'sox'].includes(r.id) &&
            Number.isFinite(r.changePct) &&
            Date.parse(r.asOf) <= Date.parse(cutoff) &&
            Date.parse(cutoff) - Date.parse(r.asOf) < 4 * 86400000,
        )
      : [];
  const rows = (feed?.news || []).filter((n) => Date.parse(n.published) >= Date.parse(start));
  const morning = useMemo(
    () => selectMorningIssues(groupBriefingNews(rows, { date, cutoff, registry })),
    [feed, date, registry, start],
  );
  const allNews = useMemo(
    () => groupBriefingNews(rows, { date, registry }),
    [feed, date, registry, start],
  );
  const events = upcomingEvents(
    [
      ...(feed?.events || []),
      ...calendar.events.filter(
        (e) =>
          !feed?.events?.some(
            (x) =>
              x.id === e.id ||
              x.title === e.title ||
              (Math.abs(Date.parse(x.at) - Date.parse(e.at)) < 60000 && x.category === e.category),
          ),
      ),
    ],
    date,
    now,
  );
  const intraday = intradayBriefingCandidates(current),
    quotesAsOf = current?.stockAsOf || current?.asOf,
    closed = quotesAsOf && briefingDay(quotesAsOf) === date && time(quotesAsOf) >= '15:30',
    closing = closed ? closingHighCandidates(current, feed?.stockHighlights || []) : [];
  const stockLink = (s: any, quoteDate = date, quoteAsOf = quotesAsOf) => (
    <button className="briefing-stock-link" onClick={() => onStock({ ...s, quoteDate, quoteAsOf })}>
      {s.name}
      <small>{s.symbol}</small>
    </button>
  );
  const newsList = (issues: any[]) => <BriefingNewsBoard issues={issues} date={date} />;
  const themeList = (
    <>
      {leaderSnapshot ? (
        <p className="briefing-caption">{leaderSnapshot.date} · 평균 등락률 순 · 수집 표본</p>
      ) : (
        <DataState kind="empty">직전 저장 거래일 자료가 없습니다.</DataState>
      )}
      <ol className="briefing-themes">
        {sectors.slice(0, 5).map((s) => (
          <li key={s.name}>
            <div>
              <strong>{s.name}</strong>
              <b className={tone(s.change)}>
                <ChangePct value={s.change} />
              </b>
            </div>
            <p>
              {s.count}종목 · {money(s.turnover)}
            </p>
            {s.leaders.slice(0, 2).map((stock) => (
              <div className="briefing-theme-stock" key={stock.symbol}>
                {stockLink(stock, leaderDate, leaderAsOf)}
                <span className={tone(stock.changePct)}>
                  <ChangePct value={stock.changePct} />
                </span>
              </div>
            ))}
          </li>
        ))}
      </ol>
    </>
  );
  const eventList = (limit: number) => (
    <ol className="briefing-events">
      {events.slice(0, limit).map((e) => (
        <li key={e.id}>
          <b>{e.days === 0 ? '오늘' : 'D-' + e.days}</b>
          <div>
            <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer">
              {e.title} ↗
            </a>
            <small>
              {e.dateOnly ? '시각 미확정' : dateTime(e.at)} · {e.sectors}
            </small>
          </div>
          <span>{e.importance}</span>
        </li>
      ))}
    </ol>
  );
  const sessions = {
    premarket: (
      <Fold
        active={activeSession === 'premarket'}
        id="briefing-premarket"
        title="장전 1분 요약"
        meta="09:00 이전 기준"
        description="주요 재료 · 직전 주도 테마 · 다가오는 일정"
      >
        <div className="briefing-overnight">
          <h3>미국 증시 마감</h3>
          {overseas.length ? (
            <div>
              {overseas.map((r) => (
                <a href={r.sourceUrl} key={r.id} target="_blank" rel="noopener noreferrer">
                  <span>
                    {{ nasdaq: '나스닥', sp500: 'S&P500', dow: '다우', sox: 'SOX 반도체' }[r.id]}
                  </span>
                  <b className={tone(r.changePct)}>
                    <ChangePct value={r.changePct} />
                  </b>
                  <small>{dateTime(r.asOf)}</small>
                </a>
              ))}
            </div>
          ) : (
            <DataState kind="empty">장전 기준에 맞는 미국 마감 시세가 없습니다.</DataState>
          )}
        </div>
        <div className="briefing-summary-grid">
          <div>
            <h3>오늘의 재료</h3>
            {newsList(morning.slice(0, 6))}
          </div>
          <div>
            <h3>마감 주도 테마·주도주</h3>
            {themeList}
            <h3 className="briefing-subheading">다가오는 일정</h3>
            {eventList(4)}
          </div>
        </div>
      </Fold>
    ),
    intraday: (
      <Fold
        active={activeSession === 'intraday'}
        id="briefing-intraday"
        title="장중 주도주 변화"
        meta={time(quotesAsOf) + ' 기준 · 5분 갱신'}
        description="거래대금 1,500억 이상 · 등락률 +4% 이상 · 섹터별 표시"
      >
        <p className="briefing-caption">
          {closed ? '종가' : '현재'} 등락률 기준 · {intraday.length}종목 · 시세 {time(quotesAsOf)}
        </p>
        {intraday.length ? (
          <BriefingSectorStocks stocks={intraday} stockLink={stockLink} />
        ) : (
          <p className="briefing-empty">
            {current ? '조건에 맞는 종목이 없습니다.' : '선택일 시세를 수집하고 있습니다.'}
          </p>
        )}
      </Fold>
    ),
    close: (
      <Fold
        active={activeSession === 'close'}
        id="briefing-close"
        title="장마감 핵심 종목 압축"
        meta={closed ? time(quotesAsOf) + ' 조회' : '장 마감 후'}
        description="거래대금 100억 이상 · 52주 신고가·역사적 신고가 또는 상한가"
      >
        <p className="briefing-criterion">
          거래대금 100억 이상 · 52주 신고가·역사적 신고가 또는 상한가
        </p>
        {closed ? (
          <>
            {closing.length ? (
              <BriefingSectorStocks stocks={closing} stockLink={stockLink} highs />
            ) : (
              <p className="briefing-empty">
                {feed?.stockHighlights?.length
                  ? '신고가·상한가 중 조건에 맞는 종목이 없습니다.'
                  : '신고가·상한가 검증 자료를 수집하고 있습니다.'}
              </p>
            )}
            <p className="briefing-caption">
              신고가·상한가 검증 {time(feed?.stockHighlightsUpdatedAt || feed?.newsUpdatedAt)} ·
              네이버증권
            </p>
          </>
        ) : (
          <p className="briefing-empty">
            15:30 이후 시세와 당일 신고가 검증 자료가 수집되면 표시합니다.
          </p>
        )}
        <DayNarrative
          date={date}
          observations={feed?.observations || (feed?.observation ? [feed.observation] : [])}
          details={details}
        />
      </Fold>
    ),
  };
  return (
    <section className="market-briefing briefing-v3" aria-label="시장 브리핑">
      {!hideHeading && (
        <div className="briefing-heading">
          <h2 id="market-briefing-title">시장 브리핑</h2>
          <small>
            {demo ? '가상 시세 · 뉴스 제외' : date}
            {failed ? ' · 연결 지연' : ''}
          </small>
        </div>
      )}
      {hideHeading && failed && (
        <p className="briefing-caption" role="status">
          연결 지연 · 마지막 확인 자료 표시
        </p>
      )}
      {!embeddedSession && (
        <p className="briefing-one-line" aria-label="오늘 시장 한 줄 요약">
          {current &&
          Number.isFinite(current.metrics?.kospiChangePct) &&
          Number.isFinite(current.metrics?.kosdaqChangePct)
            ? current.metrics.kospiChangePct! > 0 && current.metrics.kosdaqChangePct! > 0
              ? '양대 지수 상승'
              : current.metrics.kospiChangePct! < 0 && current.metrics.kosdaqChangePct! < 0
                ? '양대 지수 하락'
                : '양대 지수 혼조'
            : '지수 수집 대기'}
          {summaryThemes.length
            ? ' · 표본 주도 ' + summaryThemes.map((s) => s.name).join(' · ')
            : ' · 주도 테마 표본 확인 중'}
        </p>
      )}
      {!embeddedSession && (
        <div className="briefing-session-tabs v2-segment" role="group" aria-label="브리핑 시간대">
          {[
            ['premarket', '장전'],
            ['intraday', '장중'],
            ['close', '마감'],
          ].map(([key, label]) => (
            <button
              key={key}
              aria-pressed={activeSession === key}
              onClick={() => setSessionChoice(key)}
            >
              {label}
            </button>
          ))}
          {sessionChoice && <button onClick={() => setSessionChoice(null)}>현재 시간대</button>}
        </div>
      )}
      {!embeddedSession && (
        <div className="briefing-summary-bar" aria-label="시장 요약">
          {(['kospi', 'kosdaq'] as const).map((key) => {
            const value = current?.metrics?.[key],
              change = current?.metrics?.[key + 'ChangePct'];
            return (
              <span key={key}>
                <b>{key === 'kospi' ? '코스피' : '코스닥'}</b>{' '}
                <strong>
                  {Number.isFinite(value)
                    ? value!.toLocaleString('ko-KR', { maximumFractionDigits: 2 })
                    : '수집 대기'}
                </strong>{' '}
                <em className={tone(change)}>
                  {Number.isFinite(change) ? <ChangePct value={change} /> : '—'}
                </em>
              </span>
            );
          })}
          <span className="briefing-top-themes">
            <b>{current?.stocks?.length ? '오늘' : '직전'} 주도 TOP 3</b>
            {summaryThemes.map((sector) => (
              <span key={sector.name}>
                {sector.name}{' '}
                <strong className={tone(sector.change)}>
                  <ChangePct value={sector.change} />
                </strong>
              </span>
            ))}
          </span>
        </div>
      )}
      <div className="briefing-time-controls">
        <strong>
          {{ premarket: '장전', intraday: '장중', close: '장마감' }[activeSession]} 브리핑
        </strong>
        <span>
          {clock} KST{simulation ? ' · 시뮬레이션' : ''}
        </span>
        {debug && (
          <details>
            <summary>시간 테스트</summary>
            <label>
              시뮬레이션 시각{' '}
              <input
                type="time"
                aria-label="시뮬레이션 시각"
                value={simulation}
                onInput={(e) => setSimulation(e.currentTarget.value)}
                onChange={(e) => setSimulation(e.target.value)}
              />
            </label>
            <div className="briefing-clock-presets">
              {[
                ['장전', '08:40'],
                ['장중', '12:00'],
                ['마감', '16:10'],
              ].map(([label, value]) => (
                <button key={value} onClick={() => setSimulation(value)}>
                  {label} {value}
                </button>
              ))}
              <button onClick={() => setSimulation('')}>실제 시각</button>
            </div>
            <small>화면 순서만 변경 · 시세 기준 시각 유지</small>
          </details>
        )}
      </div>
      <nav className="briefing-jump-tabs" aria-label="브리핑 섹션 이동">
        {[
          ['뉴스', 'briefing-news'],
          ['섹터', 'briefing-sectors'],
          ['일정', 'briefing-schedule'],
          ['마감', 'briefing-close'],
        ].map(([label, id]) => (
          <button
            key={id}
            onClick={() => {
              const element = document.getElementById(id);
              if (element instanceof HTMLDetailsElement) element.open = true;
              element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {eventRows.length <= 2 && schedule}
      <div className="briefing-desk-grid">
        <div className="briefing-main-column">
          <div className="briefing-current-slot">{sessions[sessionOrder[0]]}</div>
          <article id="briefing-news" className="briefing-overview-card briefing-morning-card">
            <h3>
              {embeddedSession && embeddedSession !== 'premarket'
                ? '장중 포함 주요 뉴스'
                : '장전 주요 뉴스'}
            </h3>
            <BriefingFold
              folded={!!embeddedSession && embeddedSession !== 'premarket'}
              title="테마별 뉴스 보기"
            >
              <BriefingNewsBoard
                issues={
                  embeddedSession && embeddedSession !== 'premarket'
                    ? selectMorningIssues(allNews)
                    : morning
                }
                date={date}
              />
            </BriefingFold>
            <details className="briefing-card-detail">
              <summary>전체 수집 뉴스 보기 · 장중 포함</summary>
              {newsList(allNews)}
            </details>
          </article>
          <div className="briefing-past-sessions">
            {sessionOrder.slice(1).map((key) => (
              <div key={key}>{sessions[key]}</div>
            ))}
          </div>
        </div>
        <aside className="briefing-side-column">
          {eventRows.length >= 3 && schedule}
          <article id="briefing-sectors" className="briefing-overview-card briefing-leaders-card">
            <h3>주도 섹터·주도주</h3>
            <BriefingFold folded={embeddedSession === 'premarket'} title="최근 마감 주도 섹터 보기">
              <p className="briefing-caption">
                {leaderDate === date ? '오늘 정규장 마감' : '최근 정규장 마감'}{' '}
                {leaderDate?.slice(5) || '미확인'} · 섹터 평균 상승률 순
              </p>
              <BriefingLeaderBoard
                marketCaps={marketCaps}
                highlights={leaderDate === feed?.date ? feed?.stockHighlights || [] : []}
                sectors={sectors}
                stockLink={(stock) => stockLink(stock, leaderDate, leaderAsOf)}
                qualified={new Set(leaderStocks.map((stock) => stock.symbol))}
              />
              {!sectors.length && <DataState kind="empty">확인된 강세 섹터 없음</DataState>}
              <details className="briefing-card-detail">
                <summary>주도주 전체 보기</summary>
                {leaderStocks.length ? (
                  <ol className="briefing-change-list">
                    {leaderStocks.map((stock) => (
                      <li key={stock.symbol}>
                        {stockLink(stock, leaderDate, leaderAsOf)}
                        <b className={tone(stock.changePct)}>
                          <ChangePct value={stock.changePct} />
                        </b>
                        <span>{money(stock.turnoverKRW)}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <DataState kind="empty">조건에 맞는 종목 없음</DataState>
                )}
              </details>
            </BriefingFold>
          </article>
        </aside>
      </div>
      <details className="briefing-method">
        <summary>출처·갱신 상태</summary>
        <p>
          마감 종목: {date} {time(quotesAsOf)} LS KRX 관측 · 고가 상승률·종목별 수급 미수집.
        </p>
        <p>
          미국 마감 지수: Yahoo Finance · 09:00 이전 관측만 사용. 대금 증가는 거래대금 증가분이며
          순매수나 신규 자금 유입을 뜻하지 않습니다. 표본에서 빠진 종목은 순위 이탈로 단정하지
          않습니다.
        </p>
        <p>
          뉴스 {time(feed?.newsUpdatedAt)} ·{' '}
          {feed?.sourceStatus?.news === 'ready' ? '네이버 뉴스 검색' : '수집 대기·지연'} / 일정{' '}
          {time(feed?.eventsUpdatedAt)} · BLS·공식 확인 자료 / 시세 {time(quotesAsOf)} · LS증권 KRX
          {demo ? ' 가상 예시' : ''}
        </p>
        <p>
          지수: 선택일 LS증권 KRX 관측값 · 주도 TOP 3: 선택일 시세가 있으면 당일, 없으면 직전 마감
          표본의 섹터 평균 등락률 순. 시가총액: 네이버 업종 히트맵{' '}
          {capSource?.asOf ? dateTime(capSource.asOf) : '수집 대기'} · 미확인 시총은 소형주로
          판정하지 않습니다. 시총 필터 적용 후 종목 수·평균·거래대금 합계를 다시 계산합니다. 2종목
          이상 또는 합계 거래대금 1,500억 이상 섹터를 우선 표시하며 나머지는 참고 섹터에서 확인할 수
          있습니다. 신고가는 장중 고가 기준, 역사적 신고가는 네이버 제공 월봉 전기간 고가
          기준입니다. 주도 표시는 거래대금 1,500억 이상·종가 등락률 +4% 이상입니다.
        </p>
        <p>
          최근 보도: 09:00 기준 12시간 이내 · 주요 재료: 제목 기준 분류이며 새 재료의 확정 표시는
          아닙니다. 일정: 중요도 높음 · 오늘 일정만 표시 · 확인된 자료 기준.
        </p>
        <p>
          장전 뉴스 07:00·08:40·08:55 KST 수집 목표, 이후 30분 간격 보완. 정규장 15:30 이후 수집
          자료가 도착하면 당일 주도 테마·주도주로 전환합니다. 장중 주도주 변화는 5분마다 수집된 최신
          시세에서 거래대금 1,500억 이상·등락률 +4% 이상 종목을 섹터별로 표시합니다. 장마감 핵심
          종목 압축은 거래대금 100억 이상이며 52주 신고가·역사적 신고가 또는 상한가가 검증된
          종목입니다. 수집 표본에 포함된 종목만 표시합니다. 비슷한 제목은 하나의 이슈로 묶습니다.
          ‘수집 내 최초’는 실제 최초 보도 시각이 아니며 신규·기존 재료 판정은 보류합니다. 종목
          연결은 기사에 이름이 명시된 종목의 섹터맵 분류입니다.
        </p>
      </details>
    </section>
  );
}

function BriefingFold({
  folded,
  title,
  children,
}: {
  folded: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return folded ? (
    <details className="briefing-card-detail">
      <summary>{title}</summary>
      {children}
    </details>
  ) : (
    <>{children}</>
  );
}
