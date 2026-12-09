// 시작 · 화면 전환(#company, #upload, #users, #password)
import { el, clear, msg } from './dom.js';
import { call, errorText } from './api.js';
import { loadSession, saveSession, clearSession } from './auth.js';
import { renderLogin, renderSetup, renderChangePassword } from './views/login.js';
import { renderCompany } from './views/company.js';
import { renderUpload } from './views/upload.js';
import { renderUsers, ROLE_LABEL } from './views/users.js';

const app = document.getElementById('app');
const state = { user: null, data: null, settings: {}, periods: [], meta: null };

const ctx = {
  state,
  get canUpload() { return !!state.user && ['admin', 'uploader'].includes(state.user.role); },
  get isAdmin() { return !!state.user && state.user.role === 'admin'; },
  async reload(to) {
    await loadData();
    if (to && location.hash !== `#${to}`) location.hash = `#${to}`;
    else route();
  },
};

function fatal(text) {
  clear(app).append(el('div', { class: 'login card' }, el('h1', {}, '동종사 실적'), msg('err', text),
    el('button', { type: 'button', onclick: () => boot() }, '다시 시도')));
}

function onLoggedIn(token, user) {
  saveSession(token, user);
  boot();
}

function logout() {
  clearSession();
  state.user = null;
  state.data = null;
  location.hash = '';
  boot();
}

async function loadData() {
  const r = await call('get_data', { kind: 'collected' });
  if (!r.ok) {
    if (r.error === 'unauthorized') { clearSession(); throw new Error(errorText(r)); }
    throw new Error(errorText(r));
  }
  state.data = r.data || null;
  state.settings = r.settings || {};
  state.periods = r.periods || [];
  state.meta = r.meta || null;
  if (r.user) state.user = r.user;
}

async function boot() {
  clear(app).append(el('p', { class: 'note' }, '불러오는 중…'));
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

function route() {
  if (!state.user) return;
  const want = location.hash.replace('#', '') || 'company';
  const page = (want === 'upload' && ctx.canUpload) || (want === 'users' && ctx.isAdmin) || want === 'password' ? want : 'company';
  clear(app);
  const d = state.data;
  const header = el('header', { class: 'topbar' },
    el('div', {}, el('h1', {}, '동종사 실적'), el('div', { class: 'who' }, `${state.user.name} · ${ROLE_LABEL[state.user.role] || state.user.role}`)),
    el('div', { class: 'tools' },
      d ? el('span', { class: 'badge', id: 'base-badge' }, `${String(d.year).slice(2)}년 ${d.baseMonth}월 기준`) : null,
      ctx.canUpload ? el('a', { href: '#upload', class: page === 'upload' ? 'btn on' : 'btn', id: 'nav-upload' }, '엑셀 올리기') : null,
      ctx.isAdmin ? el('a', { href: '#users', class: page === 'users' ? 'btn on' : 'btn', id: 'nav-users' }, '계정') : null,
      el('a', { href: '#password', class: page === 'password' ? 'btn on' : 'btn' }, '비밀번호'),
      el('button', { type: 'button', onclick: logout, id: 'logout' }, '로그아웃')));
  const nav = el('nav', { class: 'tabs', 'aria-label': '화면' },
    el('a', { href: '#company', class: page === 'company' ? 'on' : '' }, '회사별'));
  const main = el('main');
  app.append(header, nav, main);
  if (page === 'upload') renderUpload(main, ctx);
  else if (page === 'users') renderUsers(main, ctx);
  else if (page === 'password') renderChangePassword(main, state.user, (token, user) => { saveSession(token, user); state.user = user; }, { inPage: true });
  else renderCompany(main, ctx);
}

window.addEventListener('hashchange', route);
boot();
