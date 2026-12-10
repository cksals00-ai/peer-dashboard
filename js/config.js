// 서버(Apps Script 웹앱) 주소. 배포한 뒤 여기에 넣는다.
export const API_URL = 'https://script.google.com/macros/s/AKfycbwXKpRWIsfuIZ682vkbF5gcDpKMywOqLO3acIkBC5rVyoRR_nkqTuyLw92bQVIcMouE7Q/exec';

// 내 컴퓨터에서 시험할 때만: http://localhost:포트/?api=mock → 로컬 mock 서버
export function apiUrl() {
  const q = new URLSearchParams(location.search);
  if (q.get('api') === 'mock' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return '/mock-api';
  return API_URL;
}
