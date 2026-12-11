// 시작 · 화면 전환(#company, #upload, #users, #password)
// 구도(GS 실적 리포트와 같음): 맨 위 네비게이터 → 상단 바(금색 밑줄) → [휴대폰 필터 줄] → 왼쪽 사이드바 + 본문 → 푸터
import { el, clear, msg } from './dom.js';
import { call, errorText } from './api.js';
import { loadSession, saveSession, clearSession } from './auth.js';
import { renderLogin, renderSetup, renderChangePassword, loginShell } from './views/login.js';
import { renderCompany } from './views/company.js';
import { renderUpload } from './views/upload.js';
import { renderUsers, ROLE_LABEL } from './views/users.js';
import { renderRates } from './views/rates.js';
import { renderMarket } from './views/market.js';
import { renderNewsConfig } from './views/news-config.js';
import { renderWeather } from './views/weather.js';

const app = document.getElementById('app');
const state = { user: null, data: null, settings: {}, periods: [], meta: null, rates: null, ratesMeta: null, status: null, statusMeta: null, ota: null };

// 맨 위 네비게이터 화면 목록(준비 중인 화면은 흐리게 — GS와 같은 방식)
const SCREENS = [
  { key: 'company', label: '회사별 실적' },
  { key: 'rates', label: '객실가 분석' },
  { key: 'news', label: '시장분석' },
  { key: 'weather', label: '날씨' },
];
const PAGE_TITLE = { company: '회사별 실적', rates: '객실가 분석', news: '시장분석', 'news-config': '뉴스 키워드', weather: '날씨', upload: '엑셀 올리기', users: '계정', password: '비밀번호' };
const VIEW_PAGES = ['company', 'rates', 'news', 'weather'];

const ctx = {
  state,
  slots: { filters: null, mobileFilters: null, subnav: null },
  get canUpload() { return !!state.user && ['admin', 'uploader'].includes(state.user.role); },
  get isAdmin() { return !!state.user && state.user.role === 'admin'; },
  // 우리 회사 짧은 이름(회원가·뉴스에서 쓰는 이름): 실적 자료의 회사 목록에서 찾는다
  get ownShort() {
    const own = state.settings.ownCompany;
    if (!own) return null;
    const e = state.data && state.data.entities.find((x) => x.name === own);
    return e ? e.short : own.replace(/(호텔앤리조트|호텔&리조트|리조트)$/, '');
  },
  async reload(to) {
    await loadData();
    if (to && location.hash !== `#${to}`) location.hash = `#${to}`;
    else route();
  },
};

function fatal(text) {
  loginShell(app, '연결 오류', null, msg('err', text), el('button', { type: 'button', onclick: () => boot() }, '다시 시도'));
}

function onLoggedIn(token, user) {
  saveSession(token, user);
  boot();
}

function logout() {
  clearSession();
  state.user = null;
  state.data = null;
  history.replaceState(null, '', location.pathname + location.search);
  boot();
}

async function loadData() {
  const [r, rr, sr, orr] = await Promise.all([call('get_data', { kind: 'collected' }), call('get_data', { kind: 'rates' }), call('get_data', { kind: 'status' }), call('get_data', { kind: 'ota' })]);
  if (!r.ok) {
    if (r.error === 'unauthorized') clearSession();
    throw new Error(errorText(r));
  }
  state.rates = rr && rr.ok ? rr.data || null : null;
  state.status = sr && sr.ok ? sr.data || null : null;
  state.statusMeta = sr && sr.ok ? sr.meta || null : null;
  state.ota = orr && orr.ok ? orr.data || null : null;
  state.ratesMeta = rr && rr.ok ? rr.meta || null : null;
  state.data = r.data || null;
  state.settings = r.settings || {};
  state.periods = r.periods || [];
  state.meta = r.meta || null;
  if (r.user) state.user = r.user;
}

async function boot() {
  clear(app).append(el('div', { class: 'login-wrap' }, el('p', { class: 'note' }, '불러오는 중…')));
  const s = loadSession();
  if (!s) {
    let ping;
    try { ping = await call('ping', {}, { auth: false }); } catch (e) { return fatal(e.message); }
    if (!ping.ok) return fatal(errorText(ping));
    return ping.needsSetup ? renderSetup(app, onLoggedIn) : renderLogin(app, onLoggedIn);
  }
  state.user = s.user;
  if (s.user.mustChange) return renderChangePassword(app, s.user, onLoggedIn, { forced: true });
  try {
    await loadData();
  } catch (e) {
    if (!loadSession()) return boot();
    return fatal(e.message);
  }
  route();
}

function adminLinks(page, cls) {
  return [
    ctx.canUpload ? el('a', { href: '#upload', class: `${cls}${page === 'upload' ? (cls === 'gsn-item' ? ' active' : ' on') : ''}`, id: cls === 'gsn-item' ? 'nav-upload' : null }, '엑셀 올리기') : null,
    ctx.isAdmin ? el('a', { href: '#users', class: `${cls}${page === 'users' ? (cls === 'gsn-item' ? ' active' : ' on') : ''}`, id: cls === 'gsn-item' ? 'nav-users' : null }, '계정') : null,
    el('a', { href: '#password', class: `${cls}${page === 'password' ? (cls === 'gsn-item' ? ' active' : ' on') : ''}` }, '비밀번호'),
  ];
}

function route() {
  if (!state.user) return;
  const want = location.hash.replace('#', '') || 'company';
  const page = (want === 'upload' && ctx.canUpload) || ((want === 'users' || want === 'news-config') && ctx.isAdmin) || want === 'password' || VIEW_PAGES.includes(want) ? want : 'company';
  clear(app);
  const d = state.data;
  const m = state.meta;
  const ym = d ? `${d.year}.${String(d.baseMonth).padStart(2, '0')}` : '-';

  // 1) 맨 위 네비게이터
  const links = el('div', { class: 'gsn-links', id: 'gsn-links' },
    SCREENS.map((s) => (s.soon
      ? el('span', { class: 'gsn-item gsn-soon', 'aria-disabled': 'true' }, s.label, el('span', { class: 'gsn-badge' }, '준비 중'))
      : el('a', { class: `gsn-item${page === s.key ? ' active' : ''}`, href: `#${s.key}` }, s.label))),
    el('div', { class: 'gsn-right' }, adminLinks(page, 'gsn-item')));
  // 사용자 이름·로그아웃도 맨 위 띠에 둔다(같은 제목을 여러 번 보여 주던 상단 바는 없앰)
  links.lastChild.append(
    el('span', { class: 'gsn-user who' }, `${state.user.name} · ${ROLE_LABEL[state.user.role] || state.user.role}`),
    el('button', { type: 'button', class: 'gsn-item gsn-logout', onclick: logout, id: 'logout' }, '로그아웃'));
  const gsn = el('nav', { class: 'gsn', 'aria-label': '화면' },
    el('div', { class: 'gsn-wrap' },
      el('a', { class: 'gsn-brand', href: '#company' }, el('span', { class: 'gsn-brand-dot' }, '◈'), 'SONO PRM Research'),
      links,
      el('button', { class: 'gsn-toggle', type: 'button', 'aria-label': '메뉴', onclick: () => links.classList.toggle('open') }, '☰')));

  // 2) 새 틀(회사별 실적부터): 사이드바 없이 가운데 모은 본문, 필터는 본문 위 한 줄
  if (page === 'company') {
    ctx.slots = { filters: null, mobileFilters: null, subnav: null };
    const main = el('main', { class: 'main-content page-main' });
    const footer = el('footer', { class: 'site-footer' }, `SONO PRM Research · 대외비 · 부서 내부용 · 자료 기준 ${ym}`);
    app.append(gsn, el('div', { class: 'page-wrap' }, main), footer);
    renderCompany(main, ctx);
    return;
  }

  // 3) 휴대폰 필터 줄
  const mobileBar = el('div', { class: 'mobile-filter-bar', id: 'mobile-filter-bar' });

  // 4) 사이드바: 섹션 이동 · 필터 · LAST REFRESH
  const subnav = el('nav', { class: 'side-nav', id: 'side-subnav' });
  const filters = el('div', { id: 'side-filters', style: 'display:grid;gap:16px' });
  ctx.slots = { filters, mobileFilters: mobileBar, subnav };
  if (!VIEW_PAGES.includes(page)) subnav.append(adminLinks(page, ''));
  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar', 'aria-label': '메뉴' },
    el('div', {}, el('div', { class: 'side-label' }, VIEW_PAGES.includes(page) ? PAGE_TITLE[page] : '관리'), subnav),
    el('div', { class: 'side-divider' }),
    filters,
    el('div', { class: 'refresh-info' },
      el('div', { class: 'refresh-label' }, 'LAST REFRESH'),
      el('div', { class: 'refresh-time', id: 'base-badge' }, m && m.uploadedAt ? m.uploadedAt : '-'),
      el('div', { class: 'refresh-label' }, `자료 기준 ${ym}`)));

  const main = el('main', { class: 'main-content' });

  // 5) 푸터
  const footer = el('footer', { class: 'site-footer' }, `SONO PRM Research · 대외비 · 부서 내부용 · 자료 기준 ${ym}`);

  app.append(gsn, mobileBar, el('div', { class: 'app-shell' }, sidebar, main), footer);

  if (page === 'rates') renderRates(main, ctx);
  else if (page === 'news') renderMarket(main, ctx);
  else if (page === 'news-config') renderNewsConfig(main, ctx);
  else if (page === 'weather') renderWeather(main, ctx);
  else if (page === 'upload') renderUpload(main, ctx);
  else if (page === 'users') renderUsers(main, ctx);
  else if (page === 'password') {
    const box = el('div');
    main.append(box);
    renderChangePassword(box, state.user, (token, user) => { saveSession(token, user); state.user = user; }, { inPage: true });
  } else renderCompany(main, ctx);
}

window.addEventListener('hashchange', route);
boot();
