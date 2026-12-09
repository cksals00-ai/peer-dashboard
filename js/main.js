// 시작 · 화면 전환(#company, #upload, #users, #password)
// 구도(GS 실적 리포트와 같음): 맨 위 네비게이터 → 상단 바(금색 밑줄) → [휴대폰 필터 줄] → 왼쪽 사이드바 + 본문 → 푸터
import { el, clear, msg } from './dom.js';
import { call, errorText } from './api.js';
import { loadSession, saveSession, clearSession } from './auth.js';
import { renderLogin, renderSetup, renderChangePassword, loginShell } from './views/login.js';
import { renderCompany } from './views/company.js';
import { renderUpload } from './views/upload.js';
import { renderUsers, ROLE_LABEL } from './views/users.js';

const app = document.getElementById('app');
const state = { user: null, data: null, settings: {}, periods: [], meta: null };

// 맨 위 네비게이터 화면 목록(준비 중인 화면은 흐리게 — GS와 같은 방식)
const SCREENS = [
  { key: 'company', label: '회사별 실적' },
  { key: 'region', label: '지역 경쟁 지수', soon: true },
  { key: 'rates', label: '요금 비교', soon: true },
  { key: 'news', label: '경쟁사 뉴스', soon: true },
  { key: 'weather', label: '날씨', soon: true },
];
const PAGE_TITLE = { company: '회사별 실적', upload: '엑셀 올리기', users: '계정', password: '비밀번호' };

const ctx = {
  state,
  slots: { filters: null, mobileFilters: null, subnav: null },
  get canUpload() { return !!state.user && ['admin', 'uploader'].includes(state.user.role); },
  get isAdmin() { return !!state.user && state.user.role === 'admin'; },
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
  const r = await call('get_data', { kind: 'collected' });
  if (!r.ok) {
    if (r.error === 'unauthorized') clearSession();
    throw new Error(errorText(r));
  }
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
  const page = (want === 'upload' && ctx.canUpload) || (want === 'users' && ctx.isAdmin) || want === 'password' ? want : 'company';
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
  const gsn = el('nav', { class: 'gsn', 'aria-label': '화면' },
    el('div', { class: 'gsn-wrap' },
      el('a', { class: 'gsn-brand', href: '#company' }, el('span', { class: 'gsn-brand-dot' }, '◈'), 'PEER BENCHMARK'),
      links,
      el('button', { class: 'gsn-toggle', type: 'button', 'aria-label': '메뉴', onclick: () => links.classList.toggle('open') }, '☰')));

  // 2) 상단 바
  const masthead = el('header', { class: 'masthead' },
    el('div', { class: 'masthead-inner' },
      el('div', { class: 'logo-wrap' }, el('div', { class: 'logo-mark' }, '동종사 실적'), el('div', { class: 'team-tag' }, `BENCHMARK · ${PAGE_TITLE[page]}`)),
      el('span', { class: 'page-badge' }, `◆ ${PAGE_TITLE[page]} · ${ym}`),
      el('div', { class: 'masthead-right' },
        el('span', { class: 'who' }, el('span', { class: 'live-dot' }), `${state.user.name} · ${ROLE_LABEL[state.user.role] || state.user.role}`),
        el('button', { type: 'button', onclick: logout, id: 'logout' }, '로그아웃'))));

  // 3) 휴대폰 필터 줄
  const mobileBar = el('div', { class: 'mobile-filter-bar', id: 'mobile-filter-bar' });

  // 4) 사이드바: 섹션 이동 · 필터 · LAST REFRESH
  const subnav = el('nav', { class: 'side-nav', id: 'side-subnav' });
  const filters = el('div', { id: 'side-filters', style: 'display:grid;gap:16px' });
  ctx.slots = { filters, mobileFilters: mobileBar, subnav };
  if (page !== 'company') subnav.append(adminLinks(page, ''));
  const sidebar = el('aside', { class: 'sidebar', id: 'sidebar', 'aria-label': '메뉴' },
    el('div', {}, el('div', { class: 'side-label' }, page === 'company' ? PAGE_TITLE.company : '관리'), subnav),
    el('div', { class: 'side-divider' }),
    filters,
    el('div', { class: 'refresh-info' },
      el('div', { class: 'refresh-label' }, 'LAST REFRESH'),
      el('div', { class: 'refresh-time', id: 'base-badge' }, m && m.uploadedAt ? m.uploadedAt : '-'),
      el('div', { class: 'refresh-label' }, `자료 기준 ${ym}`)));

  const main = el('main', { class: 'main-content' });

  // 5) 푸터
  const footer = el('footer', { class: 'site-footer' }, `PEER BENCHMARK · 대외비 · 부서 내부용 · 자료 기준 ${ym}`);

  app.append(gsn, masthead, mobileBar, el('div', { class: 'app-shell' }, sidebar, main), footer);

  if (page === 'upload') renderUpload(main, ctx);
  else if (page === 'users') renderUsers(main, ctx);
  else if (page === 'password') {
    const box = el('div');
    main.append(box);
    renderChangePassword(box, state.user, (token, user) => { saveSession(token, user); state.user = user; }, { inPage: true });
  } else renderCompany(main, ctx);
}

window.addEventListener('hashchange', route);
boot();
