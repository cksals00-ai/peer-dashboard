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

// 관련 없는 기사 거르기: ① 그 회사 검색어가 하나도 제목에 없음(본문에만 언급) ② 여러 브랜드를 늘어놓은 모음 기사 ③ 블로그성 사이트
// 회사 검색어 = 서버가 보내 준 회사별 검색어 목록(keywords). 없으면 그 회사 기사들을 찾아 준 검색어 + 회사 이름
const BLOCK_SOURCES = ['판다랭크'];
const squash = (t) => String(t || '').replace(/\s+/g, '');
export function isRelevant(x, words = [squash(x.query)]) {
  const t = squash(x.title);
  if (words.length && !words.some((w) => w && t.includes(w))) return false;
  if ((String(x.title || '').match(/[,·]/g) || []).length >= 3) return false;
  if (BLOCK_SOURCES.includes(String(x.source || '').trim())) return false;
  return true;
}
export function relevantItems(items, keywords) {
  const words = {};
  for (const list of keywords || []) if (Array.isArray(list) && list.length) words[list[0]] = new Set(list.map(squash));
  for (const x of items || []) if (!keywords) (words[x.company] = words[x.company] || new Set([squash(x.company)])).add(squash(x.query));
  return (items || []).filter((x) => isRelevant(x, [...(words[x.company] || [])]));
}

// 구글 뉴스 주소가 막힐 때 쓰는 보조 링크(네이버 뉴스에서 제목으로 찾기)
export const naverSearch = (title) => `https://search.naver.com/search.naver?where=news&query=${encodeURIComponent(String(title || '').slice(0, 60))}`;
