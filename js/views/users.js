// 계정 관리(관리자만): 목록 · 권한/상태 바꾸기 · 비밀번호 초기화 · 새 계정
import { el, clear, msg, card, pageHeader } from '../dom.js';
import { call, errorText } from '../api.js';

export const ROLE_LABEL = { admin: '관리자', uploader: '올리기 담당', viewer: '보기' };
const STATUS_LABEL = { active: '사용', disabled: '중지' };

function select(options, value, attrs = {}) {
  return el('select', attrs, Object.entries(options).map(([k, t]) => el('option', { value: k, selected: k === value }, t)));
}

export async function renderUsers(main, ctx, flash = null) {
  clear(main);
  const out = el('div', { id: 'users-out' }, flash);
  const listBody = el('div', {}, el('p', { class: 'note' }, '불러오는 중…'));
  main.append(pageHeader('계정', 'ACCOUNTS'), out, card('계정 목록', listBody), addForm(main, ctx, out));
  let r;
  try { r = await call('users_list'); } catch (e) { r = { ok: false, message: e.message }; }
  clear(listBody);
  const listBox = listBody;
  if (!r.ok) { listBox.append(msg('err', errorText(r))); return; }

  const rows = r.users.map((u) => {
    const self = u.email === ctx.state.user.email;
    const role = select(ROLE_LABEL, u.role, { disabled: self, 'aria-label': `${u.email} 권한` });
    const status = select(STATUS_LABEL, u.status, { disabled: self, 'aria-label': `${u.email} 상태` });
    const save = async () => {
      const res = await call('users_upsert', { user: { email: u.email, name: u.name, role: role.value, status: status.value } });
      clear(out);
      out.append(res.ok ? msg('ok', `${u.email} 계정을 바꿨습니다.`) : msg('err', errorText(res)));
    };
    role.addEventListener('change', save);
    status.addEventListener('change', save);
    const tmp = el('input', { type: 'password', placeholder: '새 임시 비밀번호', autocomplete: 'new-password', minlength: 8, 'aria-label': `${u.email} 임시 비밀번호` });
    const resetBtn = el('button', { type: 'button' }, '초기화');
    resetBtn.addEventListener('click', async () => {
      clear(out);
      if (tmp.value.length < 8) { out.append(msg('err', '임시 비밀번호는 8자 이상이어야 합니다.')); return; }
      const res = await call('users_reset', { email: u.email, tempPassword: tmp.value });
      tmp.value = '';
      out.append(res.ok ? msg('ok', `${u.email} 비밀번호를 초기화했습니다. 다음 로그인 때 본인이 바꿉니다.`) : msg('err', errorText(res)));
    });
    return el('tr', {},
      el('td', {}, u.email), el('td', {}, u.hidden ? `${u.name} · 숨김` : u.name), el('td', {}, role), el('td', {}, status),
      el('td', {}, u.lastLogin || '-'), el('td', {}, self ? '-' : el('div', { class: 'row' }, tmp, resetBtn)));
  });
  listBox.append(el('div', { class: 'table-wrap' },
    el('table', { class: 'data', id: 'users-table' },
      el('thead', {}, el('tr', {}, ['이메일', '이름', '권한', '상태', '마지막 로그인', '비밀번호'].map((h) => el('th', {}, h)))),
      el('tbody', {}, rows))));
}

function addForm(main, ctx, out) {
  const email = el('input', { type: 'email', required: true, autocomplete: 'off' });
  const name = el('input', { type: 'text', required: true });
  const role = select(ROLE_LABEL, 'viewer');
  const tmp = el('input', { type: 'password', required: true, minlength: 8, autocomplete: 'new-password' });
  const btn = el('button', { type: 'submit', class: 'primary' }, '계정 만들기');
  const form = el('form', { class: 'stack', id: 'add-user' },
    el('label', {}, '이메일', email), el('label', {}, '이름', name), el('label', {}, '권한', role),
    el('label', {}, '임시 비밀번호 (8자 이상, 본인이 첫 로그인 때 바꿈)', tmp), btn);
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clear(out);
    btn.disabled = true;
    try {
      const r = await call('users_upsert', { user: { email: email.value.trim(), name: name.value.trim(), role: role.value, status: 'active' }, tempPassword: tmp.value });
      if (!r.ok) { out.append(msg('err', errorText(r))); return; }
      const done = msg('ok', `${email.value.trim()} 계정을 만들었습니다. 임시 비밀번호는 따로 알려 주세요.`);
      await renderUsers(main, ctx, done);
    } catch (e) {
      out.append(msg('err', e.message || String(e)));
    } finally {
      btn.disabled = false;
    }
  });
  return card('새 계정', form);
}
