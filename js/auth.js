// 로그인 정보 보관(이 브라우저에만). 토큰이 만료되면 지운다.
const KEY = 'peer_session';

export function saveSession(token, user) {
  try { localStorage.setItem(KEY, JSON.stringify({ token, user })); } catch (e) { /* 저장 못 해도 이번 화면은 동작 */ }
}

export function loadSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
  if (!s || !s.token || !s.user) return null;
  const exp = tokenExp(s.token);
  if (!exp || exp < Date.now()) { clearSession(); return null; }
  return s;
}

export function clearSession() {
  try { localStorage.removeItem(KEY); } catch (e) { /* 무시 */ }
}

// 토큰 앞부분(base64url JSON)의 exp(ms)
export function tokenExp(token) {
  try {
    const part = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(part + '==='.slice((part.length + 3) % 4));
    const json = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    return JSON.parse(json).exp || null;
  } catch (e) {
    return null;
  }
}
