// 로그인 · 처음 설정 · 비밀번호 바꾸기
import { el, clear, msg, card } from '../dom.js';
import { call, errorText } from '../api.js';

function input(attrs) {
  return el('input', attrs);
}

// 가운데 카드(위 금색 띠) — 로그인·처음 설정·연결 오류에 같이 쓴다
export function loginShell(root, title, note, ...children) {
  clear(root);
  root.append(el('div', { class: 'login-wrap' },
    el('div', { class: 'login' },
      el('span', { class: 'logo-mark' }, '동종사 실적'),
      el('span', { class: 'team-tag' }, 'PRM RESEARCH'),
      el('h1', {}, title),
      note ? el('p', { class: 'note', style: 'margin-bottom:14px' }, note) : null,
      ...children)));
}

const shell = loginShell;

async function submit(btn, out, fn) {
  clear(out);
  btn.disabled = true;
  try {
    await fn();
  } catch (e) {
    out.append(msg('err', e.message || String(e)));
  } finally {
    btn.disabled = false;
  }
}

export function renderLogin(root, onDone) {
  const out = el('div');
  const email = input({ type: 'email', name: 'email', autocomplete: 'username', required: true });
  const pw = input({ type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const btn = el('button', { type: 'submit', class: 'primary' }, '로그인');
  const form = el('form', { class: 'stack' }, el('label', {}, '이메일', email), el('label', {}, '비밀번호', pw), btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submit(btn, out, async () => {
      const r = await call('login', { email: email.value.trim(), password: pw.value }, { auth: false });
      if (r.ok) return onDone(r.token, r.user);
      out.append(msg('err', errorText(r)));
    });
  });
  shell(root, '로그인', '부서 계정으로 로그인하세요.', form, out);
  email.focus();
}

export function renderSetup(root, onDone) {
  const out = el('div');
  const code = input({ type: 'password', name: 'code', autocomplete: 'off', required: true });
  const email = input({ type: 'email', name: 'email', autocomplete: 'username', required: true });
  const name = input({ type: 'text', name: 'name', required: true });
  const pw = input({ type: 'password', name: 'password', autocomplete: 'new-password', required: true, minlength: 8 });
  const pw2 = input({ type: 'password', name: 'password2', autocomplete: 'new-password', required: true, minlength: 8 });
  const btn = el('button', { type: 'submit', class: 'primary' }, '관리자 만들기');
  const form = el('form', { class: 'stack' },
    el('label', {}, '1회용 코드 (Apps Script 설정에 넣은 값)', code),
    el('label', {}, '관리자 이메일', email),
    el('label', {}, '이름', name),
    el('label', {}, '비밀번호 (8자 이상)', pw),
    el('label', {}, '비밀번호 한 번 더', pw2),
    btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submit(btn, out, async () => {
      if (pw.value !== pw2.value) return out.append(msg('err', '두 비밀번호가 다릅니다.'));
      const r = await call('setup', { code: code.value, email: email.value.trim(), name: name.value.trim(), password: pw.value }, { auth: false });
      if (r.ok) return onDone(r.token, r.user);
      out.append(msg('err', errorText(r)));
    });
  });
  shell(root, '처음 설정', '관리자 계정이 아직 없습니다. 한 번만 하면 됩니다.', form, out);
  code.focus();
}

export function renderChangePassword(root, user, onDone, { forced = false, inPage = false } = {}) {
  const out = el('div');
  const cur = input({ type: 'password', name: 'current', autocomplete: 'current-password', required: true });
  const pw = input({ type: 'password', name: 'new', autocomplete: 'new-password', required: true, minlength: 8 });
  const pw2 = input({ type: 'password', name: 'new2', autocomplete: 'new-password', required: true, minlength: 8 });
  const btn = el('button', { type: 'submit', class: 'primary' }, '비밀번호 바꾸기');
  const form = el('form', { class: 'stack' },
    el('label', {}, forced ? '받은 임시 비밀번호' : '지금 비밀번호', cur),
    el('label', {}, '새 비밀번호 (8자 이상)', pw),
    el('label', {}, '새 비밀번호 한 번 더', pw2),
    btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submit(btn, out, async () => {
      if (pw.value !== pw2.value) return out.append(msg('err', '두 비밀번호가 다릅니다.'));
      const r = await call('change_password', { oldPassword: cur.value, newPassword: pw.value });
      if (r.ok) {
        out.append(msg('ok', '비밀번호를 바꿨습니다.'));
        return onDone(r.token, r.user);
      }
      out.append(msg('err', errorText(r)));
    });
  });
  const note = forced ? `${user.name}님, 처음 로그인이라 비밀번호를 바꿔야 합니다.` : null;
  if (inPage) {
    clear(root);
    root.append(card('비밀번호 바꾸기', form, out));
  } else {
    shell(root, '비밀번호 바꾸기', note, form, out);
  }
  cur.focus();
}
