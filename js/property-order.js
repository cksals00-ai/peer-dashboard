// 사업장 순서 = GS 실적 리포트 순서(01 비발디 … 22 남해). 화면의 사업장 목록은 늘 이 순서로 보인다.
// 이름 안의 지명으로 찾는다: '제주 함덕' = 소노벨 제주(18), '서귀포 표선' = 소노캄 제주(19).
// 목록에 없는 곳(예: 영덕)은 맨 뒤에, 원래 순서대로 둔다.
export const PROPERTY_ORDER = ['비발디', '양평', '델피노', '양양', '삼척', '단양', '경주', '청송', '천안', '변산', '여수', '거제', '진도', '제주', '서귀포', '고양', '해운대', '남해'];

export function propertyRank(name) {
  const s = String(name ?? '');
  const i = PROPERTY_ORDER.findIndex((k) => s.includes(k));
  return i < 0 ? PROPERTY_ORDER.length : i;
}

// 이름 목록 어디에도 안 나오는 지명(GS 순서) — 자료에서 빠진 사업장 찾기
export function missingPlaces(names, keys = PROPERTY_ORDER) {
  return keys.filter((k) => !names.some((n) => String(n ?? '').includes(k)));
}

export function byPropertyOrder(list, nameOf = (x) => x) {
  return [...list].sort((a, b) => propertyRank(nameOf(a)) - propertyRank(nameOf(b)));
}
