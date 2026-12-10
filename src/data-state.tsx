import type { ReactNode } from 'react';
import { DATA_STATES, stateDateNote } from '../shared/data-state.mjs';
import { fmtMarketTime } from '../shared/market-time.mjs';
export type DataStateKind = 'empty' | 'stale' | 'holiday' | 'pending' | 'future' | 'error';
export default function DataState({
  kind,
  children,
  lastSuccessAt,
  date,
  onRetry,
  compact = false,
}: {
  kind: DataStateKind;
  children?: ReactNode;
  lastSuccessAt?: string | null;
  date?: string;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const state = DATA_STATES[kind] || DATA_STATES.error;
  return (
    <span
      className={'data-state data-state-' + kind + (compact ? ' is-compact' : '')}
      role="status"
      style={
        { '--state-color': state.color, '--state-bg': state.background } as React.CSSProperties
      }
    >
      <span aria-hidden="true" className="data-state-icon">
        {state.icon}
      </span>
      <span>
        <strong>{state.label}</strong>
        {date && kind === 'holiday' && stateDateNote(date) && <span> · {stateDateNote(date)}</span>}
        {children && <span className="data-state-detail"> · {children}</span>}
        {kind === 'stale' && (
          <small>
            마지막 정상 수집{' '}
            {lastSuccessAt && Number.isFinite(Date.parse(lastSuccessAt))
              ? fmtMarketTime(lastSuccessAt)
              : '시각 미확인'}
          </small>
        )}
      </span>
      {kind === 'error' && (
        <button
          type="button"
          className="text-link"
          onClick={onRetry || (() => window.location.reload())}
        >
          다시 시도
        </button>
      )}
    </span>
  );
}
