import document from './data/value-chains.json';
import { valueChainFor } from '../shared/value-chain.mjs';
import { stockMapQuotes } from '../shared/stock-map-view.mjs';
import type { Snapshot } from './market';
import type { MarketDetails } from './market-details';
import type { StockMapEntry } from './stock-map';
import ChangePct from './change-pct';
import DataState from './data-state';
export default function ValueChain({
  name,
  registry,
  snapshots,
  date,
  details,
  onStock,
}: {
  name: string;
  registry: StockMapEntry[];
  snapshots: Snapshot[];
  date: string;
  details?: MarketDetails;
  onStock: (stock: any) => void;
}) {
  const quotes = stockMapQuotes(snapshots, date, details),
    model = valueChainFor(document, name, registry, quotes),
    snapshot = snapshots.find((s) => s.date === date);
  return (
    <section className="panel value-chain" aria-label="섹터 밸류체인">
      <div className="section-title">
        <h3>밸류체인</h3>
        <span className="badge">사업영역 초안 · 검토 필요</span>
      </div>
      {!model ? (
        <DataState kind="empty">이 섹터에 검토할 사업영역 초안이 없습니다.</DataState>
      ) : (
        <>
          <p className="footnote">
            마지막 자료 검토 {document.reviewedAt} · {document.disclaimer}
          </p>
          <ol>
            {model.stages.map((stage: any) => (
              <li key={stage.label}>
                <h4>{stage.label}</h4>
                <p>{stage.description}</p>
                {stage.members.length ? (
                  stage.members.map((m: any) => {
                    const quoted = snapshot?.stocks.find(
                      (s) => s.symbol === m.symbol && s.name === m.name,
                    );
                    return (
                      <div className="value-chain-member" key={m.symbol}>
                        {quoted ? (
                          <button className="text-link" onClick={() => onStock(quoted)}>
                            {m.name}
                          </button>
                        ) : (
                          <strong>{m.name}</strong>
                        )}{' '}
                        <small>{m.symbol}</small>{' '}
                        <ChangePct
                          value={m.changePct}
                          className={
                            m.changePct > 0 ? 'positive' : m.changePct < 0 ? 'negative' : ''
                          }
                        />
                        <p>{m.explanation}</p>
                        {m.reviewRequired && <span className="badge">출처·최신성 검토 필요</span>}
                        {m.sourceUrl ? (
                          <a href={m.sourceUrl} target="_blank" rel="noopener noreferrer">
                            사업 근거 ↗
                          </a>
                        ) : (
                          <DataState kind="pending" compact>
                            출처 확인 필요
                          </DataState>
                        )}
                        {m.sourceDate && <small>자료일 {m.sourceDate}</small>}
                      </div>
                    );
                  })
                ) : (
                  <DataState kind="empty" compact>
                    registry에서 확인한 종목이 없습니다.
                  </DataState>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="footnote">시세 없는 종목은 — 표시 · 참고용 · 투자 권유 아님</p>
    </section>
  );
}
