import { classificationInventory } from '../shared/classification-inventory.mjs';
import { getSector } from '../shared/sector-classification.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
import InfoDisclosure from './info-disclosure';
import { SectorNoteDetail } from './sector-note-pages';
import { sectorNoteHref } from './sector-notes.mjs';
import RobotSector from './robot-sector';
import { useStockClassification, type StockClassification } from './use-stock-classification';
import { SectorEditDialog, SectorEditTransfer } from './sector-editor';
import { pendingClassification } from './sector-edits.mjs';
('use client');
import { useEffect, useId, useMemo, useState } from 'react';
import { Search, Layers3, ListFilter, ChevronDown } from 'lucide-react';
import { STOCK_MAP, type StockMapEntry } from './stock-map';

type Mode = 'stocks' | 'sectors';

const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'ko'));
const normalize = (v: string) => v.trim().toLowerCase();
const businessSources = new Set([
  'kind.krx.co.kr',
  'lab.aribiogroup.com',
  'www.koreanair.com',
  'www.samsungcnt.com',
  'www.sk-inc.co.kr',
  'seojinsystem.net',
  'www.lunit.io',
  'www.sketernix.com',
  'lsholdings.co.kr',
  'www.oci-holdings.co.kr',
  'www.lginnotek.com',
  'www.foosungchem.com',
  'www.isuspecialtychemical.com',
]);
function businessSource(url?: string) {
  try {
    const u = new URL(url || '');
    return u.protocol === 'https:' && businessSources.has(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

export default function StockSectorMap({
  classification,
  discovered = [],
}: {
  classification?: StockClassification;
  discovered?: StockMapEntry[];
}) {
  const [hash, setHash] = useState(() =>
    typeof window !== 'undefined' ? window.location.hash : '',
  );
  useEffect(() => {
    const route = () => setHash(window.location.hash);
    window.addEventListener('hashchange', route);
    return () => window.removeEventListener('hashchange', route);
  }, []);
  let sector = '';
  try {
    if (hash.startsWith('#stockmap/sector/'))
      sector = decodeURIComponent(hash.slice('#stockmap/sector/'.length)).slice(0, 60);
  } catch {}
  const robot = hash === '#stockmap/robot',
    detail = robot || Boolean(sector);
  return (
    <>
      <div hidden={detail}>
        {classification ? (
          <StockSectorMapContent classification={classification} />
        ) : (
          <StandaloneStockSectorMap discovered={discovered} />
        )}
      </div>
      {robot ? <RobotSector /> : sector ? <SectorNoteDetail sector={sector} /> : null}
    </>
  );
}
function StandaloneStockSectorMap({ discovered }: { discovered: StockMapEntry[] }) {
  const classification = useStockClassification(discovered);
  return <StockSectorMapContent classification={classification} />;
}
function StockSectorMapContent({ classification }: { classification: StockClassification }) {
  const {
    registry: sourceRegistry,
    registryError,
    checkedAt,
    local,
    history = [],
  } = classification;
  const inventory = useMemo(
    () => classificationInventory(sourceRegistry, STOCK_MAP),
    [sourceRegistry],
  );
  const registry = useMemo(
    () =>
      inventory.entries.map((row: StockMapEntry) => ({ ...row, sector: getSector(row) || '기타' })),
    [inventory],
  );
  const [editing, setEditing] = useState<StockMapEntry | null>(null),
    [onlyPending, setOnlyPending] = useState(false);
  const counts = inventory.counts;
  const pending = registry.filter(
    (x) =>
      x.reviewRequired || pendingClassification(x.sector) || pendingClassification(x.subSector),
  ).length;
  const [mode, setMode] = useState<Mode>('stocks');
  const [query, setQuery] = useState('');
  const [sector, setSector] = useState('ALL');
  const [subSector, setSubSector] = useState('ALL');
  const groupId = useId();
  const [closedSectors, setClosedSectors] = useState<Set<string>>(() => new Set());
  const [closedSubs, setClosedSubs] = useState<Set<string>>(() => new Set());
  const toggle = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, key: string) =>
    setter((old) => {
      const next = new Set(old);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  const sectors = useMemo(() => uniq(registry.map((x) => x.sector)), [registry]);
  const subSectors = useMemo(
    () =>
      uniq(registry.filter((x) => sector === 'ALL' || x.sector === sector).map((x) => x.subSector)),
    [sector, registry],
  );
  const filtered = useMemo(() => {
    const q = normalize(query);
    return registry
      .filter((x) => {
        if (
          onlyPending &&
          !x.reviewRequired &&
          !pendingClassification(x.sector) &&
          !pendingClassification(x.subSector)
        )
          return false;
        if (sector !== 'ALL' && x.sector !== sector) return false;
        if (subSector !== 'ALL' && x.subSector !== subSector) return false;
        if (!q) return true;
        return normalize(
          [x.name, x.symbol, x.market, x.sector, x.subSector, ...x.themes].join(' '),
        ).includes(q);
      })
      .sort(
        (a, b) =>
          a.sector.localeCompare(b.sector, 'ko') ||
          a.subSector.localeCompare(b.subSector, 'ko') ||
          a.name.localeCompare(b.name, 'ko'),
      );
  }, [query, sector, subSector, registry, onlyPending]);

  const grouped = useMemo(() => {
    const map = new Map<string, Map<string, StockMapEntry[]>>();
    for (const item of filtered) {
      if (!map.has(item.sector)) map.set(item.sector, new Map());
      const subs = map.get(item.sector)!;
      if (!subs.has(item.subSector)) subs.set(item.subSector, []);
      subs.get(item.subSector)!.push(item);
    }
    return [...map.entries()];
  }, [filtered]);

  const resetSub = (next: string) => {
    setSector(next);
    setSubSector('ALL');
  };

  return (
    <section className="sector-map-page" aria-label="종목 섹터맵">
      <a className="panel sector-note-entry" href="#stockmap/robot">
        <span>
          <span className="eyebrow">SECTOR NOTE</span>
          <strong>로봇 · 휴머노이드</strong>
          <small>기업별 로드맵 · 관심 종목 · 핵심 부품</small>
        </span>
        <span className="sector-note-action">상세 보기</span>
      </a>
      <div className="sector-map-summary">
        <div>
          <span className="eyebrow">STOCK SECTOR MAP</span>
          <h2>종목과 섹터 분류 기준</h2>
          <InfoDisclosure title="설명·계산 기준">
            <p>
              기존 {STOCK_MAP.length}종목의 분류 체계를 기준으로 대분류 · 세부섹터 · 투자 테마를
              정리합니다. 추가 종목은 거래소 사업·제품과 기업 공식 자료를 확인하며, 기타 종목은
              LS증권 종목별 테마로 보완합니다. LS 테마는 본업과 다를 수 있습니다.
            </p>
          </InfoDisclosure>
        </div>
        <div className="sector-map-count">
          <strong>{filtered.length}</strong>
          <span>/ {registry.length} 종목</span>
        </div>
      </div>

      <p className="muted" role="status" style={{ fontSize: 11, margin: '0 0 14px' }}>
        기존 분류 {counts.original}종목 · 동일 체계 추가 분류 {counts.verified}종목 · 수동 확정{' '}
        {counts.manual}종목 · 검증정보 미확인 {counts.unverified}종목 · 분류 대기 {counts.pending}
        종목 · 합계 {inventory.sum}/{inventory.total}종목
        {inventory.duplicates > 0 && ` · 중복 ${inventory.duplicates}개 제외`}
        {checkedAt &&
          Number.isFinite(Date.parse(checkedAt)) &&
          ` · 공통 분류 갱신 ${fmtMarketTime(checkedAt)}`}
        {registryError && ' · 자동 분류 연결 지연, 마지막 정상 분류 표시'}
      </p>
      <details className="classification-history">
        <summary>공통 분류 변경 이력 · 초안과 충돌 확인</summary>
        <p>
          섹터맵·주도 섹터·거래대금·캘린더는 같은 공통 분류를 사용합니다. 브라우저 초안은 자동
          적용되지 않습니다.
        </p>
        {history.length ? (
          <ol>
            {[...history]
              .reverse()
              .slice(0, 20)
              .map((h: any, i: number) => (
                <li key={i}>
                  <strong>{h.name}</strong> ·{' '}
                  {h.operation === 'reset'
                    ? '공통 수정 해제'
                    : h.after?.sector + ' / ' + h.after?.subSector}{' '}
                  · {new Date(h.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                  {h.sourceUrl && (
                    <a href={h.sourceUrl} target="_blank" rel="noreferrer">
                      {' '}
                      변경 근거
                    </a>
                  )}
                </li>
              ))}
          </ol>
        ) : (
          <p>기록된 공통 분류 변경 이력이 없습니다. 앞으로의 저장·해제부터 누적합니다.</p>
        )}
        {local.edits.map((draft: any) => {
          const current: any = registry.find((x) => x.symbol === draft.symbol);
          const conflict =
            (draft.baseRevision || null) !==
            (current?.sharedRevision || current?.sharedEditedAt || null);
          return (
            <div key={draft.symbol} className="draft-warning">
              <strong>{draft.name} 초안</strong> · {draft.sector} / {draft.subSector} ·{' '}
              {conflict
                ? '공통 분류가 변경됨 · 최신 분류를 확인해 초안을 다시 작성하세요'
                : '공통 저장 대기'}
              <button
                type="button"
                className="text-link"
                onClick={() => current && setEditing(conflict ? current : { ...current, ...draft })}
              >
                {conflict ? '최신 분류로 검토' : '초안 열기'}
              </button>
            </div>
          );
        })}
      </details>
      <InfoDisclosure title="분류 파일 가져오기·내보내기">
        <SectorEditTransfer
          count={local.edits.length}
          onExport={local.exportFile}
          onImport={local.importFile}
        />
      </InfoDisclosure>
      {local.notice && (
        <p className="sector-edit-notice" role="status">
          {local.notice}
        </p>
      )}
      <div className="panel sector-map-controls">
        <div className="stock-scope-tabs" aria-label="섹터맵 보기 방식">
          <button
            className={mode === 'stocks' ? 'active' : ''}
            aria-pressed={mode === 'stocks'}
            onClick={() => setMode('stocks')}
          >
            <ListFilter size={13} />
            종목별 보기
          </button>
          <button
            className={mode === 'sectors' ? 'active' : ''}
            aria-pressed={mode === 'sectors'}
            onClick={() => setMode('sectors')}
          >
            <Layers3 size={13} />
            섹터별 보기
          </button>
        </div>
        <label className="sector-pending-toggle">
          <input
            type="checkbox"
            checked={onlyPending}
            onChange={(e) => {
              setOnlyPending(e.target.checked);
              setSector('ALL');
              setSubSector('ALL');
            }}
          />
          기타·세부 검토만 보기 ({pending})
        </label>
        <div className="sector-map-filter-row">
          <div className="search">
            <Search size={16} />
            <input
              aria-label="섹터맵 검색"
              placeholder="종목명 · 코드 · 섹터 · 테마 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setClosedSectors(new Set());
                setClosedSubs(new Set());
              }}
            />
          </div>
          <select
            aria-label="대분류 선택"
            value={sector}
            onChange={(e) => resetSub(e.target.value)}
          >
            <option value="ALL">전체 대분류</option>
            {sectors.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
          <select
            aria-label="세부섹터 선택"
            value={subSector}
            onChange={(e) => setSubSector(e.target.value)}
          >
            <option value="ALL">전체 세부섹터</option>
            {subSectors.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      </div>

      {mode === 'stocks' ? (
        <div className="panel sector-map-table-panel">
          <div className="table-scroll">
            <table className="sector-map-table">
              <thead>
                <tr>
                  <th>종목</th>
                  <th>대분류</th>
                  <th>세부섹터</th>
                  <th>투자 테마</th>
                  <th>수정</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.symbol}>
                    <td data-label="종목">
                      <div className="sector-stock-name">
                        <strong>{item.name}</strong>
                        {item.manualEditedAt && (
                          <span className="manual-sector-badge">직접 수정</span>
                        )}
                        <small>
                          {item.symbol} · {item.market}
                          {item.shareClass === 'preferred' ? ' · 우선주' : ''}
                        </small>
                      </div>
                    </td>
                    <td data-label="대분류">
                      <a
                        className="sector-chip"
                        href={sectorNoteHref(item.sector)}
                        title={item.sector + ' 자료 상세 보기'}
                      >
                        {item.sector}
                      </a>
                      {item.verification?.status === 'verified' &&
                        item.verification?.method !== 'COMPANY_BUSINESS_REVIEW_V1' && (
                          <small style={{ display: 'block', marginTop: 4, fontSize: 9 }}>
                            <a
                              title={
                                item.verification.classificationMethod === 'LS_T1532_THEME_V1'
                                  ? `LS 테마: ${(item.verification.lsThemes || []).join(' · ')} · 확인 ${item.verification.themeCheckedAt || ''}`
                                  : `공식 업종: ${item.verification.industry || '확인'} · 사업·제품 기반 분류`
                              }
                              href={
                                item.verification.classificationMethod === 'LS_T1532_THEME_V1'
                                  ? 'https://openapi.ls-sec.co.kr/apiservice'
                                  : 'https://kind.krx.co.kr/corpgeneral/corpList.do?method=loadInitPage'
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {item.verification.classificationMethod === 'LS_T1532_THEME_V1'
                                ? 'LS 테마 근거'
                                : '분류 근거'}
                            </a>
                          </small>
                        )}
                      {businessSource(item.verification?.businessSourceUrl) && (
                        <small style={{ display: 'block', marginTop: 4, fontSize: 9 }}>
                          <a
                            href={businessSource(item.verification?.businessSourceUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={
                              item.verification?.businessReviewedAt
                                ? `사업 확인 ${item.verification.businessReviewedAt}`
                                : undefined
                            }
                          >
                            기업 사업소개
                          </a>
                        </small>
                      )}
                      {item.reviewRequired && (
                        <small style={{ display: 'block', marginTop: 4, fontSize: 9 }}>
                          기타 · 자동 재분류 대상
                        </small>
                      )}
                    </td>
                    <td data-label="세부섹터">
                      <strong className="sector-subsector">{item.subSector}</strong>
                    </td>
                    <td data-label="투자 테마">
                      <div className="theme-tags">
                        {item.themes.length ? (
                          item.themes.map((t) => <span key={t}>{t}</span>)
                        ) : (
                          <span>기타</span>
                        )}
                      </div>
                    </td>
                    <td data-label="수정">
                      <button
                        className="sector-edit-button"
                        aria-label={item.name + ' 분류 수정'}
                        onClick={() => setEditing(item)}
                      >
                        수정
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!filtered.length && <p className="sector-map-empty">조건에 맞는 종목이 없습니다.</p>}
        </div>
      ) : (
        <div className="sector-group-list">
          {grouped.map(([sectorName, subs]) => {
            const closed = closedSectors.has(sectorName),
              sectorId = groupId + '-sector-' + encodeURIComponent(sectorName);
            return (
              <section className="panel sector-group" key={sectorName}>
                <div className="sector-group-head">
                  <a className="robot-group-link" href={sectorNoteHref(sectorName)}>
                    {sectorName} 자료 상세 보기
                  </a>
                  <h3>
                    <button
                      className="sector-toggle"
                      aria-expanded={!closed}
                      aria-controls={sectorId}
                      aria-label={`${sectorName} 대분류 ${closed ? '펼치기' : '접기'}`}
                      onClick={() => toggle(setClosedSectors, sectorName)}
                    >
                      <span>
                        <span className="eyebrow">SECTOR</span>
                        <strong>{sectorName}</strong>
                      </span>
                      <span className="sector-toggle-meta">
                        {[...subs.values()].reduce((n, x) => n + x.length, 0)}종목
                        <ChevronDown size={17} className={closed ? 'is-closed' : ''} />
                      </span>
                    </button>
                  </h3>
                </div>
                <div id={sectorId} className="sector-subgroups" hidden={closed}>
                  {[...subs.entries()].map(([sub, items]) => {
                    const key = JSON.stringify([sectorName, sub]),
                      subClosed = closedSubs.has(key),
                      subId = groupId + '-sub-' + encodeURIComponent(key);
                    return (
                      <div className="sector-subgroup" key={sub}>
                        <h4 className="sector-subgroup-title">
                          <button
                            className="sector-toggle"
                            aria-expanded={!subClosed}
                            aria-controls={subId}
                            aria-label={`${sectorName} ${sub} 세부섹터 ${subClosed ? '펼치기' : '접기'}`}
                            onClick={() => toggle(setClosedSubs, key)}
                          >
                            <strong>{sub}</strong>
                            <span className="sector-toggle-meta">
                              {items.length}종목
                              <ChevronDown size={15} className={subClosed ? 'is-closed' : ''} />
                            </span>
                          </button>
                        </h4>
                        <div id={subId} className="sector-member-grid" hidden={subClosed}>
                          {items.map((item) => (
                            <article key={item.symbol}>
                              <div>
                                <strong>{item.name}</strong>
                                {item.manualEditedAt && (
                                  <span className="manual-sector-badge">직접 수정</span>
                                )}
                                <small>
                                  {item.symbol} · {item.market}
                                  {item.shareClass === 'preferred' ? ' · 우선주' : ''}
                                </small>
                              </div>
                              <div className="theme-tags">
                                {item.themes.slice(0, 3).map((t) => (
                                  <span key={t}>{t}</span>
                                ))}
                              </div>
                              <button
                                className="sector-edit-button"
                                aria-label={item.name + ' 분류 수정'}
                                onClick={() => setEditing(item)}
                              >
                                분류 수정
                              </button>
                            </article>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {!grouped.length && (
            <section className="panel sector-map-empty">조건에 맞는 섹터가 없습니다.</section>
          )}
        </div>
      )}
      {editing && (
        <SectorEditDialog
          key={editing.symbol}
          item={editing}
          sectors={sectors}
          subSectors={uniq(registry.map((x) => x.subSector))}
          canReset={local.edits.some((e) => e.symbol === editing.symbol)}
          onSave={local.save}
          onReset={() => local.reset(editing.symbol)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
