// 실적 ↔ 뉴스 연결 계산 시험(가짜 회사)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recentFor, pickTop, spotlight } from '../../js/news-model.js';

const NOW = Date.parse('2026-12-10T05:00:00Z');
const it = (company, topic, published, title) => ({ company, topic, published, title });
const ITEMS = [
  it('가', '실적', '2026-12-09T01:00:00Z', 'a1'),
  it('가', '상품·프로모션', '2026-12-08T01:00:00Z', 'a2'),
  it('가', '기타', '2026-11-20T01:00:00Z', 'old'),
  it('나', '기타', '2026-12-09T03:00:00Z', 'b1'),
];
const row = (short, revYoy, isOwn = false) => ({ short, isOwn, raw: { revYoy }, rev: { delta: { text: '' } } });

test('최근 7일 · 주요 기사 고르기', () => {
  assert.deepEqual(recentFor(ITEMS, '가', 7, NOW).map((x) => x.title), ['a1', 'a2']);
  assert.equal(recentFor(ITEMS, '다', 7, NOW).length, 0);
  assert.equal(pickTop(recentFor(ITEMS, '가', 7, NOW)).title, 'a2'); // 상품·프로모션이 실적보다 앞
  assert.equal(pickTop([]), null);
});

test('요약 뉴스 한 줄: 증감률 높은 경쟁사부터, 기사 있는 회사', () => {
  const rows = [row('우리', 0.10, true), row('다', 0.05), row('나', 0.02), row('가', -0.01)];
  const s = spotlight(rows, ITEMS, { now: NOW });
  assert.equal(s.row.short, '나'); // '다'는 기사 없음 → 다음 '나'
  assert.equal(s.rank, 3); // 우리 포함 순위
  assert.equal(s.count, 1);
  assert.equal(spotlight([row('우리', 0.1, true)], ITEMS, { now: NOW }), null);
});

test('관련 없는 기사 거르기', async () => {
  const { isRelevant } = await import('../../js/news-model.js');
  assert.equal(isRelevant({ title: '가나리조트, 겨울 할인', query: '가나리조트', source: 'A' }), true);
  assert.equal(isRelevant({ title: '다라호텔, 겨울 할인', query: '가나리조트', source: 'A' }), false); // 제목에 검색어 없음
  const { relevantItems } = await import('../../js/news-model.js');
  const two = [{ company: '가나', title: '가나호텔앤리조트, 할인', query: '가나리조트' }, { company: '가나', title: '가나호텔 새 단장', query: '가나호텔' }];
  assert.equal(relevantItems(two).length, 2); // 다른 검색어(가나호텔)가 제목에 있으면 남김
  const one = [{ company: '가나', title: '다라리조트 연말 이벤트', query: '가나호텔' }];
  assert.equal(relevantItems(one).length, 0);
  assert.equal(relevantItems(one, [['가나', '가나호텔', '다라리조트']]).length, 1); // 서버 검색어 목록에 있는 브랜드면 남김
  assert.equal(isRelevant({ title: '[소비] 갑호텔, 을랜드, 가나리조트, 병타워', query: '가나리조트', source: 'A' }), false); // 모음 기사
  assert.equal(isRelevant({ title: '가나리조트 가볼만한곳', query: '가나리조트', source: '판다랭크' }), false); // 블로그성
});
