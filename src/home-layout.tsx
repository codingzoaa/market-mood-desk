import { Children, cloneElement, isValidElement, useState, type ReactNode } from 'react';
const names: Record<string, string> = {
  opening: '해외 요약',
  hero: '지수',
  flow: '수급',
  stock: '종목',
  briefing: '브리핑',
  context: '시장 온도',
  us: '미국 시장',
  review: '국내 리뷰',
  events: '예정 일정',
  preview: '애프터장',
};
type Config = { order: string[]; hidden: string[] };
// The editor must match the visual order used by the session-specific CSS.
const defaultOrder: Record<string, string[]> = {
  pre: ['opening', 'briefing', 'hero', 'stock', 'flow', 'context'],
  live: ['hero', 'flow', 'stock', 'briefing', 'context'],
  after: ['hero', 'briefing', 'stock', 'flow', 'context'],
  us: ['preview', 'us', 'review', 'events'],
};
export function homeCardOrder(mode: string, cards: string[], custom: string[] = []) {
  return Array.from(new Set([...custom, ...(defaultOrder[mode] || []), ...cards])).filter(
    (k) => cards.includes(k),
  );
}
export function HomeLayout({ mode, children }: { mode: string; children: ReactNode }) {
  const key = 'mn4.home.1.' + mode;
  const nodes = Children.toArray(children).filter(isValidElement) as React.ReactElement<any>[];
  const cards = nodes.map(
    (el) =>
      el.props['data-card'] ||
      el.props.className?.match(/mn32-(\w+)-slot/)?.[1] ||
      (el.props.preview ? 'preview' : el.props.compact ? 'opening' : 'us'),
  );
  const [config, save] = useState<Config>(() => {
    try {
      const c = JSON.parse(localStorage.getItem(key) || 'null');
      if (Array.isArray(c?.order) && Array.isArray(c?.hidden)) return c;
    } catch {}
    return { order: [], hidden: [] };
  });
  const [warning, warn] = useState(false);
  const order = homeCardOrder(mode, cards, config.order);
  const visible = order.filter((k) => !config.hidden.includes(k));
  function apply(next: Config) {
    save(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      warn(false);
    } catch {
      warn(true);
    }
  }
  function move(i: number, d: number) {
    const next = [...order];
    next.splice(i + d, 0, ...next.splice(i, 1));
    apply({ ...config, order: next });
  }
  return (
    <>
      <details className="mn4-settings">
        <summary>홈 카드 편집 · {visible.length}/{order.length}</summary>
        <p className="v2-caption">시간대별로 저장됩니다. 직접 순서를 변경하면 한 열로 표시되며 초기화하면 기본 배치로 돌아갑니다.</p>
        {order.map((k, i) => (
          <div className="mn4-actions" key={k}>
            <label>
              <input
                type="checkbox"
                checked={!config.hidden.includes(k)}
                onChange={() =>
                  apply({
                    ...config,
                    hidden: config.hidden.includes(k)
                      ? config.hidden.filter((x) => x !== k)
                      : [...config.hidden, k],
                  })
                }
              />{' '}
              {names[k]}
            </label>
            <button aria-label={names[k] + ' 위로'} disabled={!i} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button
              aria-label={names[k] + ' 아래로'}
              disabled={i === order.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </button>
          </div>
        ))}
        <button className="btn" onClick={() => apply({ order: [], hidden: [] })}>
          현재 모드 초기화
        </button>
        {warning && '저장 실패 · 현재 화면에만 적용'}
      </details>
      <div className={mode === 'us' ? 'mn4-us-layout' : 'mn32-korea-grid'}>
        {!visible.length && <div className="panel" role="status">표시 중인 카드가 없습니다. <button className="btn" onClick={() => apply({ order: [], hidden: [] })}>기본 화면 복원</button></div>}
        {visible.map((k, i) => {
            const el = nodes[cards.indexOf(k)];
            if (!config.order.length) return cloneElement(el, { key: k });
            return (
              <div key={k} style={{ order: i, gridColumn: '1/-1', minWidth: 0 }}>
                {el}
              </div>
            );
          })}
      </div>
    </>
  );
}
