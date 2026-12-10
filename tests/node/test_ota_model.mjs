// 비회원 판매가 계산 시험(가짜 호텔)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, marketDaily, marketSummary, hotelTable, isWeekend, dowOf } from '../../js/ota-model.js';

const DATES = ['2026-12-10', '2026-12-11', '2026-12-12']; // 목 금 토
const MK = { market: '가', region: '나', hotels: [
  { name: '우리A', own: true, min: [100, 200, null] },
  { name: '우리B', own: true, min: [300, 200, 400] },
  { name: '남1', own: false, min: [100, 100, 200] },
  { name: '남2', own: false, min: [300, null, 400] },
] };

test('날짜별 지수·순위·주말', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([]), null);
  assert.deepEqual([dowOf(DATES[0]), dowOf(DATES[1]), dowOf(DATES[2])], ['목', '금', '토']);
  assert.deepEqual(DATES.map(isWeekend), [false, true, true]);
  const d = marketDaily(MK, DATES);
  assert.equal(d[0].own, 200); assert.equal(d[0].compMed, 200); assert.equal(d[0].idx, 100);
  assert.equal(d[1].own, 200); assert.equal(d[1].compMed, 100); assert.equal(d[1].idx, 200);
  assert.equal(d[2].own, 400); assert.equal(d[2].compMed, 300); assert.equal(d[2].rank, 1); // 400 = 가장 비쌈(공동 1위)
  const s = marketSummary(MK, DATES);
  assert.equal(s.ownWd, 200); assert.equal(s.ownWe, 300); assert.equal(s.compWe, 200);
  const t = hotelTable(MK, DATES);
  assert.equal(t[0].name, '남2'); // 평균 350이 가장 비쌈
  assert.equal(t.find((h) => h.name === '남1').premium, 50); // 주말 150 ÷ 주중 100
});
