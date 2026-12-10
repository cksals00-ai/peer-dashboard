// 뉴스 계산(순수 함수): 실적 화면과 뉴스 화면이 같이 쓴다
export const TOPIC_COLOR = {
  '상품·프로모션': '#e8a256', '개관·리뉴얼': '#4caf6f', '투자·매각': '#a892c8', '실적': '#5a9fc4',
  '회원권': '#c9a063', '사고·이슈': '#e57373', '기타': '#7a7e85',
};
// 주요 기사 고를 때 앞에 둘 주제 순서
export const PRIORITY = ['상품·프로모션', '개관·리뉴얼', '투자·매각', '사고·이슈', '실적', '회원권', '기타'];

export function recentFor(items, company, days = 7, now = Date.now()) {
  const cut = now - days * 86400000;
  return items.filter((x) => x.company === company && new Date(x.published).getTime() >= cut);
}

// 주제 순서 → 최신순으로 한 건
export function pickTop(list) {
  return [...list].sort((a, b) => PRIORITY.indexOf(a.topic) - PRIORITY.indexOf(b.topic) || (a.published < b.published ? 1 : -1))[0] || null;
}

// 실적 요약에 붙일 뉴스 한 줄: 매출 증감률이 높은 경쟁사부터, 최근 기사가 있는 첫 회사
// rows = buildCompanyModel(...).rows (합계 기준), 순위는 우리 회사 포함 전체에서 매긴다
export function spotlight(rows, items, { days = 7, now = Date.now() } = {}) {
  const ranked = rows.filter((r) => r.raw.revYoy != null).sort((a, b) => b.raw.revYoy - a.raw.revYoy);
  for (let i = 0; i < ranked.length; i++) {
    const r = ranked[i];
    if (r.isOwn) continue;
    const list = recentFor(items, r.short, days, now);
    if (list.length) return { row: r, rank: i + 1, count: list.length, top: pickTop(list) };
  }
  return null;
}
