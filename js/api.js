// 서버 호출. 모두 POST + text/plain JSON(브라우저 사전 확인 요청이 생기지 않게).
// 네트워크 오류면 한 번 더 시도한다.
import { apiUrl } from './config.js';
import { loadSession, clearSession } from './auth.js';

export async function call(action, body = {}, { auth = true } = {}) {
  const url = apiUrl();
  if (!url) throw new Error('서버 주소가 아직 설정되지 않았습니다');
  const payload = { action, ...body };
  if (auth) {
    const s = loadSession();
    if (s) payload.token = s.token;
  }
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, { method: 'POST', body: JSON.stringify(payload), redirect: 'follow' });
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch (e) { throw new Error('서버 응답을 읽지 못했습니다'); }
      if (json && json.error === 'unauthorized' && auth) clearSession();
      return json;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw new Error(`서버에 연결하지 못했습니다 (${(lastErr && lastErr.message) || lastErr})`);
}

export const ERROR_TEXT = {
  bad_login: '이메일 또는 비밀번호가 맞지 않습니다.',
  locked: '비밀번호를 5번 틀려서 10분 동안 잠겼습니다. 잠시 후 다시 해 주세요.',
  disabled: '사용이 중지된 계정입니다. 관리자에게 문의하세요.',
  unauthorized: '로그인이 끝났습니다. 다시 로그인해 주세요.',
  forbidden: '이 기능을 쓸 권한이 없습니다.',
  bad_code: '1회용 코드가 맞지 않습니다.',
  setup_closed: '이미 관리자가 있습니다. 로그인해 주세요.',
  weak_password: '비밀번호는 8자 이상이어야 합니다.',
  same_password: '새 비밀번호가 지금 비밀번호와 같습니다.',
  bad_request: '입력한 내용을 확인해 주세요.',
  exists: '이미 있는 이메일입니다.',
  not_found: '그 계정을 찾지 못했습니다.',
  self_change: '내 계정의 권한·상태는 여기서 바꿀 수 없습니다.',
  save_failed: '저장하지 못했습니다. 구글 드라이브 용량이 꽉 찼을 수 있습니다.',
  server_error: '서버에서 오류가 났습니다.',
};

export function errorText(r) {
  if (!r) return '알 수 없는 오류입니다.';
  return ERROR_TEXT[r.error] || r.message || '알 수 없는 오류입니다.';
}
