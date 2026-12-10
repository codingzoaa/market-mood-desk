import ChangePct from './change-pct';
import DataState from './data-state';
import { mergeBriefingIssues, selectBriefingSectors } from '../shared/briefing-structure.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import { fmtPct as fmt } from '../shared/format.mjs';
import { useState, type ReactNode } from 'react';
import { smallMarketCap } from '../shared/briefing-layout.mjs';
import { morningImportance } from '../shared/briefing-selection.mjs';

export function BriefingNewsBoard({ issues: inputIssues, date }: { issues: any[]; date: string }) {
  const issues: any[] = mergeBriefingIssues(inputIssues);
  const cutoff = Date.parse(date + 'T09:00:00+09:00');
  const fresh = (issue: any) =>
    cutoff - Date.parse(issue.firstPublished) >= 0 &&
    cutoff - Date.parse(issue.firstPublished) <= 12 * 3600000;
  const score = (issue: any) => morningImportance(issue.title) + (fresh(issue) ? 2 : 0);
  const groups = [...new Set(issues.map((i) => i.theme))]
    .map((name) => ({
      name,
      rows: issues
        .filter((i) => i.theme === name)
        .sort(
          (a, b) =>
            score(b) - score(a) || Date.parse(b.firstPublished) - Date.parse(a.firstPublished),
        ),
    }))
    .sort((a, b) => score(b.rows[0]) - score(a.rows[0]) || b.rows.length - a.rows.length);
  const row = (issue: any) => (
    <li key={issue.id}>
      <a href={issue.articles[0].link} target="_blank" rel="noopener noreferrer">
        {issue.title} ↗
      </a>
      <div className="news-board-meta">
        {/속보|긴급/.test(issue.title) && (
          <b className="news-important" title="속보·긴급 보도">
            속보
          </b>
        )}
        <span>{issue.articles[0].source}</span>
        <time>{fmtMarketTime(issue.firstPublished)}</time>
      </div>
      {issue.relatedThemes.length > 1 && (
        <small className="news-related-themes">관련 테마: {issue.relatedThemes.join(' · ')}</small>
      )}
      {issue.related?.length > 0 && (
        <div className="briefing-chips">
          {issue.related.map((s) => (
            <span key={s.symbol}>{s.name}</span>
          ))}
        </div>
      )}
      <details className="briefing-issue-sources">
        <summary>
          관련 기사 {issue.articles.length}건
          {issue.materialStatuses.length ? ' · ' + issue.materialStatuses.join(' · ') : ''}
        </summary>
        {issue.titles.length > 1 && <p>함께 묶은 제목: {issue.titles.join(' / ')}</p>}
        {issue.articles.map((article) => (
          <a key={article.link} href={article.link} target="_blank" rel="noopener noreferrer">
            {article.source} · {fmtMarketTime(article.published || issue.firstPublished)} ·{' '}
            {article.headline || issue.title} ↗
          </a>
        ))}
      </details>
    </li>
  );
  return (
    <div className="briefing-news-board">
      <div className="news-board-stats">
        <strong>테마별 뉴스</strong>
        <span>
          {groups.length}개 테마 · {issues.length}개 이슈
        </span>
        <span>최근 보도 {issues.filter(fresh).length}</span>
        <span>주요 재료 {issues.filter((i) => morningImportance(i.title) >= 3).length}</span>
      </div>
      {groups
        .filter((g) => g.rows.length > 1)
        .map((g) => (
          <section
            className={'news-theme-card' + (g.rows.length >= 6 ? ' news-theme-major' : '')}
            key={g.name}
            aria-label={g.name + ' 장전 뉴스'}
          >
            <h4>
              <i />
              {g.name}
              <small>{g.rows.length}개 이슈</small>
            </h4>
            <ul>{g.rows.slice(0, g.rows.length >= 6 ? 3 : 2).map(row)}</ul>
            {g.rows.length > (g.rows.length >= 6 ? 3 : 2) && (
              <details>
                <summary>+{g.rows.length - (g.rows.length >= 6 ? 3 : 2)}개 더보기</summary>
                <ul>{g.rows.slice(g.rows.length >= 6 ? 3 : 2).map(row)}</ul>
              </details>
            )}
          </section>
        ))}
      {groups.some((g) => g.rows.length === 1) && (
        <section className="news-singletons" aria-label="단일 이슈 테마">
          {groups
            .filter((g) => g.rows.length === 1)
            .map((g) => (
              <div key={g.name}>
                <h4>{g.name}</h4>
                <ul>{g.rows.map(row)}</ul>
              </div>
            ))}
        </section>
      )}
      {!issues.length && <DataState kind="empty">확인된 장전 기사 없음</DataState>}
    </div>
  );
}
export function BriefingLeaderBoard({
  sectors,
  stockLink,
  qualified,
  highlights = [],
  marketCaps = new Map(),
}: {
  marketCaps?: Map<string, number>;
  sectors: any[];
  stockLink: (stock: any) => ReactNode;
  qualified: Set<string>;
  highlights?: any[];
}) {
  const [sort, setSort] = useState<'change' | 'turnover'>('change'),
    [expanded, setExpanded] = useState<Record<string, boolean>>({}),
    [excludeSmall, setExcludeSmall] = useState(true);
  const marks = new Map(highlights.map((x) => [x.symbol, x]));
  const selection = selectBriefingSectors(sectors, marketCaps, excludeSmall);
  const ordered = [...selection.primary].sort((a, b) =>
    sort === 'change'
      ? b.change - a.change || b.turnover - a.turnover
      : b.turnover - a.turnover || b.change - a.change,
  );
  const row = (stock: any) => {
    const signal = marks.get(stock.symbol),
      limit = signal?.isLimitUp && signal.price === stock.price,
      all = signal?.isAllTimeHigh,
      week = signal?.is52WeekHigh;
    return (
      <li key={stock.symbol} className="leader-stock-row">
        <div className="leader-stock-identity">
          {stockLink(stock)}
          <span className="leader-stock-badges">
            {all ? (
              <small
                className="record-high-tag"
                title={
                  '장중 고가로 신고가 판정 · 종가 등락률과 다를 수 있음 · 네이버 제공 월봉 전기간 고가 기준 · ' +
                  signal.historyFrom +
                  '~' +
                  signal.historyTo
                }
              >
                장중 역사적
              </small>
            ) : week ? (
              <small className="year-high-tag" title="52주 신고가 · 장중 고가 기준">
                장중 52주
              </small>
            ) : null}
            {qualified.has(stock.symbol) && (
              <small
                className="leader-qualified"
                title="거래대금 1,500억 이상 · 종가 등락률 +4% 이상"
              >
                주도
              </small>
            )}
            {smallMarketCap(marketCaps.get(stock.symbol)) && (
              <small className="small-cap-tag" title="시가총액 2,000억원 미만">
                소형
              </small>
            )}
          </span>
        </div>
        <strong
          className={stock.changePct >= 0 ? 'positive' : 'negative'}
          title={all || week ? '장중 신고가 · 종가 ' + fmt(stock.changePct) : undefined}
        >
          {(all || week) && <small className="high-close-label">종가 </small>}
          {limit ? (
            <span className="limit-up-tag" title="상한가 확인">
              <ChangePct value={stock.changePct} />
            </span>
          ) : (
            fmt(stock.changePct)
          )}
        </strong>
        <span className="leader-market-cap">
          {marketCaps.has(stock.symbol)
            ? (marketCaps.get(stock.symbol)! / 1e8).toLocaleString('ko-KR', {
                maximumFractionDigits: 0,
              }) + '억'
            : '미확인'}
        </span>
        <span className="leader-turnover">
          {(stock.turnoverKRW / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 0 })}억
        </span>
      </li>
    );
  };
  return (
    <div className="briefing-leader-section">
      <p className="briefing-caption">
        2종목 이상 또는 합계 대금 1,500억 이상 · 시총 미확인 종목은 유지
      </p>
      <div className="leader-board-toolbar">
        <div className="v2-segment" role="group" aria-label="주도 섹터 정렬">
          <button aria-pressed={sort === 'change'} onClick={() => setSort('change')}>
            등락률순
          </button>
          <button aria-pressed={sort === 'turnover'} onClick={() => setSort('turnover')}>
            거래대금순
          </button>
        </div>
        <label className="small-cap-filter">
          <input
            type="checkbox"
            checked={excludeSmall}
            onChange={(e) => setExcludeSmall(e.target.checked)}
          />
          시총 2,000억 미만 제외
        </label>
      </div>
      <div className="briefing-leader-board">
        {ordered.slice(0, 6).map((s, index) => {
          const stocks = [...s.leaders]
              .filter((stock) => !excludeSmall || !smallMarketCap(marketCaps.get(stock.symbol)))
              .sort((a, b) =>
                sort === 'change'
                  ? b.changePct - a.changePct || b.turnoverKRW - a.turnoverKRW
                  : b.turnoverKRW - a.turnoverKRW || b.changePct - a.changePct,
              ),
            full = expanded[s.name] ?? index < 3;
          return (
            <article className="briefing-leader-card" key={s.name}>
              <header>
                <button
                  className="leader-theme-toggle"
                  aria-label={s.name + ' 종목 ' + (full ? '접기' : '펼치기')}
                  aria-expanded={!!full}
                  onClick={() =>
                    setExpanded((v) => ({ ...v, [s.name]: !(v[s.name] ?? index < 3) }))
                  }
                >
                  <h4>
                    <i />
                    {index + 1}. {s.name}
                  </h4>
                  <small>{s.count}종목</small>
                  {!full && (
                    <span className="leader-collapsed-preview" title={stocks[0]?.name}>
                      대표 {stocks[0]?.name || '없음'}
                    </span>
                  )}
                  <span className={s.change >= 0 ? 'positive' : 'negative'}>
                    <ChangePct value={s.change} />
                  </span>
                  <b aria-hidden="true">{full ? '▴' : '▾'}</b>
                </button>
              </header>
              {full && (
                <>
                  <div className="leader-board-columns" aria-hidden="true">
                    <span>종목</span>
                    <span>등락률</span>
                    <span>시총</span>
                    <span>대금</span>
                  </div>
                  <ul>{stocks.map(row)}</ul>
                  {!stocks.length && <DataState kind="empty">필터 조건에 맞는 종목 없음</DataState>}
                  <footer>
                    {s.count}종목 ·{' '}
                    {(s.turnover / 1e8).toLocaleString('ko-KR', { maximumFractionDigits: 0 })}억
                  </footer>
                </>
              )}
            </article>
          );
        })}
      </div>
      {!ordered.length && <DataState kind="empty">우선 표시 기준에 맞는 섹터 없음</DataState>}
      {(selection.reference.length > 0 || ordered.length > 6) && (
        <details className="briefing-reference-sectors">
          <summary>
            참고 섹터 {selection.reference.length + Math.max(0, ordered.length - 6)}개 · 전체 종목
            보기
          </summary>
          {[...ordered.slice(6), ...selection.reference].map((sector) => (
            <section key={sector.name}>
              <h4>
                {sector.name} · {sector.count}종목 · <ChangePct value={sector.change} />
              </h4>
              <ul>{sector.leaders.map(row)}</ul>
              {!sector.leaders.length && (
                <p className="briefing-empty">시총 필터로 제외 · 필터를 해제하면 표시됩니다.</p>
              )}
            </section>
          ))}
        </details>
      )}
    </div>
  );
}
