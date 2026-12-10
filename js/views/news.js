// 경쟁사 뉴스: GS 트렌드 리포트 '오늘의 업계 뉴스'와 같은 구성
// 머리(모니터링 라벨 + 큰 제목) → 🔥 오늘의 주요기사(카드 2열) → 회사 탭 → 회사별 목록(n Articles)
import { el, clear, msg } from '../dom.js';
import { call, errorText } from '../api.js';
import { TOPIC_COLOR, PRIORITY, relevantItems, naverSearch } from '../news-model.js';
import { buildCompanyModel, periodLabel } from '../company-model.js';

const view = { company: 'ALL', topic: '전체', days: 7, scroll: false };
let news = null;
let loading = null;

// 실적 화면과 같이 쓰는 기사 묶음(한 번 받아 두고 재사용)
export async function loadNews(refresh = false) {
  if (news && !refresh) return news;
  loading = loading || call('get_news').finally(() => { loading = null; });
  const r = await loading;
  if (r.ok) news = r;
  return r;
}

// 실적 화면에서 회사를 눌렀을 때: 그 회사 기사만 보이게 뉴스 화면으로
export function openNewsFor(company) {
  view.company = company;
  view.topic = '전체';
  view.scroll = true; // 시장분석 화면에서 뉴스 부분으로 바로 내려감
  location.hash = '#news';
}

const safeLink = (u) => (/^https?:\/\//.test(String(u)) ? String(u) : '#');
const kst = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${String(k.getUTCMonth() + 1).padStart(2, '0')}.${String(k.getUTCDate()).padStart(2, '0')} ${String(k.getUTCHours()).padStart(2, '0')}:${String(k.getUTCMinutes()).padStart(2, '0')}`;
};
const isNew = (iso) => Date.now() - new Date(iso).getTime() < 24 * 3600 * 1000;
const todayLabel = () => {
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  return `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, '0')}.${String(k.getUTCDate()).padStart(2, '0')} (${'일월화수목금토'[k.getUTCDay()]})`;
};

function topicPill(t, soft = false) {
  const c = TOPIC_COLOR[t] || TOPIC_COLOR['기타'];
  return el('span', { class: soft ? 'pill pill-soft' : 'pill', style: soft ? `background:${c}22;color:${c}` : `background:${c};color:#0d0d0d` }, t);
}

export async function renderNews(main, ctx, { refresh = false } = {}) {
  const { filters: slot, mobileFilters: mobileSlot, subnav } = ctx.slots;
  clear(main);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
  if (!news || refresh) {
    main.append(el('p', { class: 'note' }, '기사를 불러오는 중…'));
    const r = await loadNews(refresh);
    if (!r.ok) { clear(main); main.append(msg('err', errorText(r))); return; }
    clear(main);
  }
  if (view.company !== 'ALL' && !news.companies.includes(view.company)) view.company = 'ALL';
  // 회사별 이번 달 실적(머리에 같이 보여 줌): 회사 짧은 이름이 같으면 연결
  const data = ctx.state && ctx.state.data;
  const perfLabel = data ? periodLabel(data, String(data.baseMonth)) : '';
  const perf = {};
  if (data) for (const r of buildCompanyModel(data, { period: String(data.baseMonth), segment: 'total', own: ctx.state.settings.ownCompany || null }).rows) perf[r.short] = r;
  const rerender = () => renderNews(main, ctx);
  const cutoff = Date.now() - view.days * 86400000;
  const items = relevantItems(news.items, news.keywords);
  const hidden = news.items.length - items.length;
  const inRange = items.filter((x) => new Date(x.published).getTime() >= cutoff);
  const byTopic = view.topic === '전체' ? inRange : inRange.filter((x) => x.topic === view.topic);
  const shown = view.company === 'ALL' ? byTopic : byTopic.filter((x) => x.company === view.company);

  // 사이드바·휴대폰 필터
  const chip = (label, on, fn) => el('button', { type: 'button', class: on ? 'chip on' : 'chip', onclick: fn }, label);
  const topicChips = () => el('div', { class: 'chips' }, ['전체', ...news.topics].map((t) => chip(t, view.topic === t, () => { view.topic = t; rerender(); })));
  const dayChips = () => el('div', { class: 'chips' }, [7, 30].map((d) => chip(`${d}일`, view.days === d, () => { view.days = d; rerender(); })));
  if (slot) slot.append(el('div', {}, el('div', { class: 'side-label' }, '주제'), topicChips()), el('div', { class: 'side-divider' }), el('div', {}, el('div', { class: 'side-label' }, '기간'), dayChips()));
  if (mobileSlot) mobileSlot.append(el('span', { class: 'side-label' }, '주제'), topicChips(), el('span', { class: 'side-label' }, '기간'), dayChips());
  if (subnav) {
    for (const [id, t] of [['news-featured', '오늘의 주요기사'], ['news-list', '회사별 기사']]) {
      subnav.append(el('button', { type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t));
    }
    if (ctx.isAdmin) subnav.append(el('a', { href: '#news-config' }, '뉴스 키워드 설정'));
  }

  // 머리
  const adminTools = ctx.isAdmin
    ? el('div', { class: 'row', style: 'margin:0' },
      el('a', { href: '#news-config', class: 'btn' }, '키워드 설정'),
      el('button', {
        type: 'button', id: 'news-run', onclick: async (ev) => {
          ev.target.disabled = true;
          ev.target.textContent = '가져오는 중…';
          const r = await call('news_run');
          ev.target.disabled = false;
          if (!r.ok) { alert(errorText(r)); return; }
          renderNews(main, ctx, { refresh: true });
        },
      }, '지금 가져오기'))
    : null;
  const head = el('div', { class: 'news-head' },
    el('div', {},
      el('div', { class: 'news-kicker' }, 'COMPETITOR NEWS MONITORING · ', el('span', { class: 'gold' }, todayLabel())),
      el('h2', { class: 'news-title' }, '오늘의 ', el('em', {}, '경쟁사 뉴스'))),
    el('div', { class: 'news-meta' },
      el('div', {}, `구글 뉴스 · 검색어 ${news.queryCount}개 · ${news.companies.length}개 회사${hidden ? ` · 관련 적은 기사 ${hidden}건 숨김` : ''}`),
      // 수집 트리거는 atHour(7): 구글이 07~08시 사이 한 번 실행
      el('div', {}, `매일 오전 7~8시 자동 수집 · ${news.lastRun ? `${news.lastRun} 업데이트` : '아직 수집 전'}`),
      adminTools));

  if (!news.companies.length || !news.items.length) {
    main.append(head, el('div', { class: 'card' }, el('p', {}, news.companies.length
      ? '아직 수집된 기사가 없습니다. 매일 오전 7~8시에 자동으로 모읍니다.'
      : '뉴스 키워드가 아직 없습니다. 관리자가 「키워드 설정」에서 회사별 검색어를 넣어 주세요.')));
    return;
  }

  // 🔥 오늘의 주요기사: 최근 3일, 주제 우선순위 → 최신순, 4건
  // 여러 회사가 보이도록: 회사마다 1건씩 먼저 고르고, 모자라면 나머지에서 채운다
  const recent = byTopic.filter((x) => Date.now() - new Date(x.published).getTime() < 3 * 86400000);
  const ranked = [...recent].sort((a, b) => PRIORITY.indexOf(a.topic) - PRIORITY.indexOf(b.topic) || (a.published < b.published ? 1 : -1));
  const featured = [];
  const usedCo = new Set();
  for (const x of ranked) { if (featured.length < 4 && !usedCo.has(x.company)) { featured.push(x); usedCo.add(x.company); } }
  for (const x of ranked) { if (featured.length < 4 && !featured.includes(x)) featured.push(x); }
  const featCards = featured.map((x) => el('a', { class: 'feat-card', href: safeLink(x.link), target: '_blank', rel: 'noopener noreferrer', style: `border-left-color:${TOPIC_COLOR[x.topic] || '#7a7e85'}` },
    el('div', { class: 'feat-body' },
      el('div', { class: 'tags' }, topicPill(x.topic), el('span', { class: 'kw' }, `[${x.company}]`), isNew(x.published) ? el('span', { class: 'new-pill' }, 'NEW') : null),
      el('div', { class: 'feat-title' }, x.title)),
    el('div', { class: 'feat-foot' }, el('span', { class: 'src' }, `📰 ${x.source}`), el('span', { class: 'go' }, `${kst(x.published)} · 원문 보기 ↗`))));
  const featuredBox = el('section', { id: 'news-featured' },
    el('div', { class: 'sec-head' }, el('i', { class: 'bar' }), el('h3', {}, '🔥 오늘의 주요기사'), el('span', { class: 'en' }, "Today's Headlines")),
    featCards.length ? el('div', { class: 'feat-grid' }, featCards) : el('p', { class: 'note' }, '최근 3일 기사가 없습니다.'));

  // 회사 탭
  const counts = {};
  for (const x of byTopic) counts[x.company] = (counts[x.company] || 0) + 1;
  const tabs = el('div', { class: 'news-tabs', role: 'group', 'aria-label': '회사' },
    el('button', { type: 'button', class: `news-tab-btn${view.company === 'ALL' ? ' active' : ''}`, onclick: () => { view.company = 'ALL'; rerender(); } }, `📰 ALL · ${byTopic.length}`),
    news.companies.map((c) => el('button', { type: 'button', class: `news-tab-btn${view.company === c ? ' active' : ''}`, onclick: () => { view.company = c; rerender(); } }, `${c} · ${counts[c] || 0}`)));

  // 회사별 목록
  const groups = (view.company === 'ALL' ? news.companies : [view.company]).map((c) => {
    const list = shown.filter((x) => x.company === c);
    if (!list.length) return null;
    const p = perf[c];
    const perfLine = p
      ? el('a', { class: 'news-perf', href: '#company', title: '회사별 실적 화면으로' },
        `${perfLabel} 매출 `, el('span', { class: p.rev.delta.dir || '' }, p.rev.delta.text),
        ` · Occ ${p.occ.value} `, el('span', { class: p.occ.delta.dir || '' }, p.occ.delta.text))
      : null;
    return el('div', { class: 'news-cat' },
      el('div', { class: 'news-cat-head' }, el('span', { class: 'name' }, c, perfLine), el('span', { class: 'count' }, `${list.length} Articles`)),
      // 줄 = 원문 링크(제목 부분) + 오른쪽 보조 링크. 링크 안에 링크를 넣지 않도록 줄 자체는 div
      list.map((x) => el('div', { class: 'news-row' },
        el('a', { class: 'main', href: safeLink(x.link), target: '_blank', rel: 'noopener noreferrer' },
          el('div', { class: 'tags' }, topicPill(x.topic, true), isNew(x.published) ? el('span', { class: 'new-pill' }, 'NEW') : null, el('span', { class: 'kw' }, `[${x.query}]`)),
          el('div', { class: 'title' }, x.title)),
        el('div', { class: 'side' }, el('span', { class: 'src' }, x.source), el('span', { class: 'date' }, `${kst(x.published)} ↗`),
          el('a', { class: 'alt-link', href: naverSearch(x.title), target: '_blank', rel: 'noopener noreferrer', title: '원문 링크가 안 열리면 네이버 뉴스에서 같은 제목으로 찾기' }, '네이버에서 찾기')))));
  }).filter(Boolean);
  const listBox = el('section', { id: 'news-list' }, tabs, groups.length ? groups : el('p', { class: 'note' }, '조건에 맞는 기사가 없습니다.'));

  if (view.scroll) { view.scroll = false; setTimeout(() => listBox.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }
  main.append(head, featuredBox, listBox,
    el('p', { class: 'note' }, '기사 제목과 링크만 모읍니다(본문 저장 안 함). 주제는 제목 단어로 자동 분류합니다. 같은 기사는 한 번만 보입니다. 회사 이름이 제목에 없는 기사·여러 브랜드를 묶은 기사·블로그성 기사는 숨깁니다. 원문 링크는 구글 뉴스를 거치므로 가끔 막히면 「네이버에서 찾기」를 누르세요.'));
}

export function resetNewsCache() {
  news = null;
}
