import { fmtPct } from './format.mjs';
export const direction = (value) =>
  typeof value !== 'number' || !Number.isFinite(value)
    ? { symbol: '', label: '자료 없음' }
    : value > 0
      ? { symbol: '▲', label: '상승' }
      : value < 0
        ? { symbol: '▼', label: '하락' }
        : { symbol: '–', label: '보합' };
/** Keep the established signed/two-decimal number intact; append an independent direction cue. */
export function fmtChange(value) {
  const d = direction(value);
  return d.symbol ? `${fmtPct(value)} ${d.symbol}` : fmtPct(value);
}
export function changeAria(value) {
  const d = direction(value);
  return d.symbol ? `${d.label} ${fmtPct(Math.abs(value)).replace(/^\+/, '')}` : '자료 없음';
}
export function flowLabel(value) {
  return typeof value !== 'number' || !Number.isFinite(value)
    ? '자료 없음'
    : value > 0
      ? '순매수'
      : value < 0
        ? '순매도'
        : '보합';
}
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const parts = hex
      .replace('#', '')
      .match(/../g)
      .map((x) => parseInt(x, 16) / 255)
      .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
    return parts[0] * 0.2126 + parts[1] * 0.7152 + parts[2] * 0.0722;
  };
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
/** Supports computed CSS rgb/rgba/hex; resolve translucent fills over the actual white tile base. */
export function heatTextColor(color, base = '#ffffff') {
  let rgb;
  if (/^#[\da-f]{6}$/i.test(color || ''))
    rgb = color
      .slice(1)
      .match(/../g)
      .map((x) => parseInt(x, 16));
  else {
    const parts = String(color)
      .match(/[\d.]+/g)
      ?.map(Number);
    if (parts?.length >= 3) {
      const alpha = parts[3] ?? 1;
      const baseRgb = base
        .slice(1)
        .match(/../g)
        .map((x) => parseInt(x, 16));
      rgb = parts.slice(0, 3).map((x, i) => Math.round(x * alpha + baseRgb[i] * (1 - alpha)));
    }
  }
  if (!rgb) return '#172b22';
  const bg =
    '#' + rgb.map((x) => Math.min(255, Math.max(0, x)).toString(16).padStart(2, '0')).join('');
  return contrastRatio('#000000', bg) >= contrastRatio('#ffffff', bg) ? '#000000' : '#ffffff';
}
