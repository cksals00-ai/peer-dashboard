// 시장분석 = 지역 경쟁 지수 + 경쟁사 뉴스(한 화면). 사이드바는 두 부분이 각자 칸을 갖는다
import { el, clear, pageHeader } from '../dom.js';
import { renderRegion } from './region.js';
import { renderNews } from './news.js';

export function renderMarket(main, ctx) {
  clear(main);
  const slots = ctx.slots;
  for (const s of [slots.filters, slots.mobileFilters, slots.subnav]) if (s) clear(s);
  const part = (slot) => {
    const a = el('div', { class: 'slot-part' });
    const b = el('div', { class: 'slot-part' });
    if (slot) slot.append(a, b);
    return [slot ? a : null, slot ? b : null];
  };
  const [fR, fN] = part(slots.filters);
  const [mR, mN] = part(slots.mobileFilters);
  const [sR, sN] = part(slots.subnav);
  const sub = (filters, mobileFilters, subnav) => ({
    state: ctx.state, isAdmin: ctx.isAdmin, canUpload: ctx.canUpload, ownShort: ctx.ownShort, reload: ctx.reload,
    slots: { filters, mobileFilters, subnav },
  });
  const regionBox = el('section', { class: 'market-part' });
  const newsBox = el('section', { class: 'market-part', id: 'market-news' });
  main.append(pageHeader('시장분석', 'MARKET ANALYSIS · 지역 경쟁 지수 · 경쟁사 뉴스'), regionBox, newsBox);
  renderRegion(regionBox, sub(fR, mR, sR));
  renderNews(newsBox, sub(fN, mN, sN));
}
