import { fmtChange, changeAria } from '../shared/change-display.mjs';
export default function ChangePct({
  value,
  className = '',
}: {
  value?: number | null;
  className?: string;
}) {
  return (
    <span className={'change-pct ' + className} aria-label={changeAria(value)}>
      {fmtChange(value)}
    </span>
  );
}
