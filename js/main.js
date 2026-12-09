// 시작 · 화면 전환(#company, #upload, #users, #password)
// 틀: 상단 바(금색 밑줄) + 왼쪽 사이드바(화면·필터·관리) + 본문 — GS 실적 리포트와 같은 구성
import { el, clear, msg, card } from './dom.js';
import { call, errorText } from './api.js';
import { loadSession, saveSession, clearSession } from './auth.js';
import { renderLogin, renderSetup, renderChangePassword, loginShell } from './views/login.js';
import { renderCompany } from './views/company.js';
import { renderUpload } from './views/upload.js';
import { renderUsers, ROLE_LABEL } from './views/users.js';

const app = document.getElementById('app');
const state = { user: null, data: null, settings: {}, periods: [], meta: null };

const ctx = {
  state,
  slots: { filters: null },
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

function sideLink(key, label, page, extra = {}) {
  return el('a', { href: `#${key}`, class: page === key ? 'on' : '', ...extra }, label);
}

function route() {
  if (!state.user) return;
  const want = location.hash.replace('#', '') || 'company';
  const page = (want === 'upload' && ctx.canUpload) || (want === 'users' && ctx.isAdmin) || want === 'password' ? want : 'company';
  clear(app);
  const d = state.data;
  const m = state.meta;

  const masthead = el('header', { class: 'masthead' },
    el('div', { class: 'masthead-inner' },
      el('div', { class: 'logo-wrap' }, el('span', { class: 'logo-mark' }, '동종사 실적'), el('span', { class: 'team-tag' }, 'BENCHMARK')),
      el('div', { class: 'masthead-right' },
        el('span', { class: 'who' }, el('span', { class: 'live-dot' }), `${state.user.name} · ${ROLE_LABEL[state.user.role] || state.user.role}`),
        el('button', { type: 'button', onclick: logout, id: 'logout' }, '로그아웃'))));

  const filters = el('div', { id: 'side-filters', style: 'display:grid;gap:16px' });
  ctx.slots.filters = filters;
  const admin = [
    ctx.canUpload ? sideLink('upload', '엑셀 올리기', page, { id: 'nav-upload' }) : null,
    ctx.isAdmin ? sideLink('users', '계정', page, { id: 'nav-users' }) : null,
    sideLink('password', '비밀번호', page),
  ];
  const sidebar = el('aside', { class: 'sidebar', 'aria-label': '메뉴' },
    el('div', {}, el('div', { class: 'side-label' }, '화면'),
      el('nav', { class: 'side-nav' }, sideLink('company', '회사별 실적', page))),
    filters,
    el('div', { class: 'side-divider' }),
    el('div', {}, el('div', { class: 'side-label' }, '관리'), el('nav', { class: 'side-nav' }, admin)),
    el('div', { class: 'refresh-info' },
      el('div', { class: 'refresh-label' }, '자료 기준'),
      el('div', { class: 'refresh-time', id: 'base-badge' }, d ? `${d.year}.${String(d.baseMonth).padStart(2, '0')}` : '-'),
      m && m.uploadedAt ? el('div', { class: 'refresh-label' }, `올림 ${m.uploadedAt}`) : null));

  const main = el('main', { class: 'main-content' });
  app.append(masthead, el('div', { class: 'app-shell' }, sidebar, main));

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
