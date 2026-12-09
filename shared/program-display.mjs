const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3])[0-5]\d([0-5]\d)?$/.test(value);
const seconds = value => Number(value.slice(0, 2)) * 3600 + Number(value.slice(2, 4)) * 60 + Number(value.slice(4) || 0);
const clock = (value, detailed = false) => validTime(value)
  ? value.slice(0, 2) + ':' + value.slice(2, 4) + (detailed ? ':' + (value.slice(4) || '00') : '')
  : '시각 미확인';

/** Delay is the source-to-five-minute-frame gap, not elapsed wall-clock time. */
export function programObservationLabel(point = {}) {
  const derived = validTime(point.time) && validTime(point.sourceTime) ? seconds(point.time) - seconds(point.sourceTime) : NaN;
  const age = Number.isFinite(point.sourceAgeSeconds) && point.sourceAgeSeconds >= 0 ? point.sourceAgeSeconds : derived;
  const known = Number.isFinite(age) && age >= 0;
  const delay = !known ? '지연 확인 중' : age === 0 ? '지연 없음' : age < 60 ? '1분 미만 지연' : Math.ceil(age / 60) + '분 지연';
  return {
    label: clock(point.time) + ' 기준 · ' + delay,
    detail: '5분 기준 ' + clock(point.time) + ' · 원본 ' + clock(point.sourceTime, true) + (known ? ' · ' + age + '초 전' : ' · 지연 미확인'),
  };
}
