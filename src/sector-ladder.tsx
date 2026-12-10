import { useMemo, useState } from 'react';
import { buildSectorLadder, LADDER_RULES } from '../shared/sector-ladder.mjs';
import { buildLeadership } from './leadership-model.mjs';
import { fmtPct } from '../shared/format.mjs';
import ChangePct from './change-pct';
import DataState from './data-state';
import type { Snapshot, Stock } from './market';
export default function SectorLadder({
  snapshots,
  date,
  name,
  onStock,
}: {
  snapshots: Snapshot[];
  date: string;
  name: string;
  onStock: (stock: Stock) => void;
}) {
  const [by, setBy] = useState('turnover'),
    [sort, setSort] = useState('change');
  const scores = useMemo(
    () =>
      by === 'score'
        ? new Map(buildLeadership(snapshots, date).rows.map((s) => [s.symbol, s.score]))
        : new Map(),
    [snapshots, date, by],
  );
  const model = useMemo(
    () => buildSectorLadder(snapshots, date, name, { by, sort, scores }),
    [snapshots, date, name, by, sort, scores],
  );
  const max = Math.max(1, ...model.rows.map((s) => Math.abs(s.gapPP)));
  return (
    <section className="panel sector-ladder" aria-label="대장주·후발주 사다리">
      <div className="section-title">
        <h3>대장주–후발주</h3>
        <label>
          대장주 기준{' '}
          <select value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="turnover">거래대금 1위</option>
            <option value="score">기존 주도주 점수 1위</option>
          </select>
        </label>
      </div>
      {model.kind ? (
        <DataState kind={model.kind}>
          최소 {LADDER_RULES.minimum}종목 또는 주도주 점수가 필요합니다.
        </DataState>
      ) : (
        <>
          <p className="ladder-leader">
            <strong>대장주</strong>{' '}
            <button className="text-link" onClick={() => onStock(model.leader)}>
              {model.leader.name}
            </button>{' '}
            <ChangePct
              value={model.leader.changePct}
              className={
                model.leader.changePct > 0
                  ? 'positive'
                  : model.leader.changePct < 0
                    ? 'negative'
                    : ''
              }
            />{' '}
            <small>
              동반 상승 {model.positive}/{model.count} · {model.coRise.toFixed(1)}%
            </small>
          </p>
          <label>
            후발주 정렬{' '}
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="change">등락률 순</option>
              <option value="lag">관측 시차 순</option>
            </select>
          </label>
          <ol>
            {model.rows.map((s) => (
              <li key={s.symbol}>
                <button className="text-link" onClick={() => onStock(s)}>
                  {s.name}
                </button>
                <ChangePct
                  value={s.changePct}
                  className={s.changePct > 0 ? 'positive' : s.changePct < 0 ? 'negative' : ''}
                />
                <span>격차 {fmtPct(s.gapPP).replace('%', '%p')}</span>
                <span>시차 {s.lag === null ? '확인 불가' : s.lag + '거래일'}</span>
                <div
                  className="ladder-gap"
                  aria-label={
                    s.name + ' 대장주 대비 등락률 격차 ' + s.gapPP.toFixed(2) + '퍼센트포인트'
                  }
                >
                  <i
                    style={{
                      left: s.gapPP >= 0 ? '50%' : 50 - (Math.abs(s.gapPP) / max) * 50 + '%',
                      width: (Math.abs(s.gapPP) / max) * 50 + '%',
                    }}
                  />
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
      <details>
        <summary>계산 기준 · 표본 {model.count}종목</summary>
        <p>
          {LADDER_RULES.minimum}종목 미만은 계산하지 않습니다. 격차 = 종목 등락률 − 대장주 등락률.
          동반 상승 = 양(+)의 종목 수 ÷ 표본 수. 주도주 점수는 기존 기본 가중치·결측 재가중 계산을
          그대로 사용합니다.
        </p>
        <p>
          시차는 최근 {LADDER_RULES.days}거래일 중 대장주가 +{LADDER_RULES.thresholdPct}% 이상인
          가장 최근 마감 후 관측일({model.anchor || '미확인'})부터, 해당 종목이 +
          {LADDER_RULES.thresholdPct}% 이상으로 처음 확인된 날까지의 거래일 수입니다. 중간 자료가
          빠지면 확인 불가. 0일은 같은 날 조건 충족입니다. 5분 이력은 TOP10 표본만 남아 전 종목의 분
          단위 시차를 계산하지 않습니다.
        </p>
        <p>
          과거 가격 조건에서 관측된 선후 관계이며 인과관계·매수 신호가 아닙니다. 참고용 · 투자 권유
          아님.
        </p>
      </details>
    </section>
  );
}
