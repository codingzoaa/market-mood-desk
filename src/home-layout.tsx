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
  const order = Array.from(new Set([...config.order, ...cards])).filter((k) => cards.includes(k));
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
        <summary>홈 카드 편집</summary>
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
        {order
          .filter((k) => !config.hidden.includes(k))
          .map((k, i) => {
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
