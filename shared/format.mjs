const percentNumber = new Intl.NumberFormat('ko-KR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

/** Input is a percentage-point value: 2 means +2.00%, not +200.00%. */
export function fmtPct(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? percentNumber.format(value) + '%'
    : '—';
}
