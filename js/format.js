// 숫자 형식(화면 전체 공통). 값이 없으면 '-'.
// 증감: 반올림한 값 기준으로 ▲(오름)·▼(내림), 0.0이면 화살표 없음, '-0.0'은 만들지 않는다.
export const DASH = '-';
const nf0 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

const ok = (x) => typeof x === 'number' && Number.isFinite(x);

// 소수 고정 + '-0.0' 방지
export function fixed(x, digits = 1) {
  const s = x.toFixed(digits);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

// 천 단위 쉼표 + 소수 고정
export function fmtDec(x, digits = 1) {
  if (!ok(x)) return DASH;
  const [i, f] = fixed(x, digits).split('.');
  const sign = i.startsWith('-') ? '-' : '';
  return `${sign}${nf0.format(Math.abs(Number(i)))}${f ? '.' + f : ''}`;
}

export function fmtInt(x) {
  return ok(x) ? nf0.format(Math.round(x)) : DASH;
}

// 비율(0.485) → '48.5%'
export function fmtPct(frac, digits = 1) {
  return ok(frac) ? `${fixed(frac * 100, digits)}%` : DASH;
}

// 천원 → 백만원 정수
export function fmtMillionFromThousand(k) {
  return ok(k) ? fmtInt(k / 1000) : DASH;
}

// 원 → 천원 소수 1자리
export function fmtThousandFromWon(w) {
  return ok(w) ? fmtDec(w / 1000, 1) : DASH;
}

function delta(value, unit) {
  if (!ok(value)) return { text: DASH, dir: null };
  const rounded = Number(fixed(value, 1));
  if (rounded === 0) return { text: `0.0${unit}`, dir: 'zero' };
  const s = fixed(Math.abs(value), 1);
  return rounded > 0 ? { text: `▲${s}${unit}`, dir: 'up' } : { text: `▼${s}${unit}`, dir: 'down' };
}

// 전년 대비 증감률(%)
export function deltaPct(cur, prev) {
  if (!ok(cur) || !ok(prev) || prev === 0) return { text: DASH, dir: null };
  return delta((cur / prev - 1) * 100, '%');
}

// 비율 차이(%p): 0.485 vs 0.559 → ▼7.4%p
export function deltaPp(curFrac, prevFrac) {
  if (!ok(curFrac) || !ok(prevFrac)) return { text: DASH, dir: null };
  return delta((curFrac - prevFrac) * 100, '%p');
}

export function yoyValue(cur, prev) {
  return ok(cur) && ok(prev) && prev !== 0 ? cur / prev - 1 : null;
}
