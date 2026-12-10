// 지역 경쟁 지수 계산 시험(가짜 사업장)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { regionIndex, propertyRanking, quadrant, monthsWithData } from '../../js/status-model.js';

const z = (v) => [v, ...Array(11).fill(0)];
const P = (region, name, rooms, own, occ, adr) => ({ region, name, rooms, own, occ: z(occ), adr: z(adr), rev: z(occ * adr) });
const DATA = { regions: ['가'], properties: [
  P('가', '우리1', 100, true, 0.5, 200), P('가', '우리2', 300, true, 0.7, 100),
  P('가', '남1', 200, false, 0.8, 100), P('가', '남2', 200, false, 0.6, 150), P('가', '미입수', 500, false, 0, 0),
] };

test('객실수 가중 STR 지수(미입수 제외)', () => {
  const [r] = regionIndex(DATA, 1);
  // 우리: Occ = (50+210)/400 = 0.65, RevPAR = (100*100 + 300*70)/400 = 77.5, ADR = 77.5/0.65
  assert.equal(r.own.n, 2); assert.equal(r.comp.n, 2);
  assert.ok(Math.abs(r.own.occ - 0.65) < 1e-12);
  assert.ok(Math.abs(r.own.rev - 77.5) < 1e-12);
  // 경쟁: Occ = 0.7, RevPAR = (200*80 + 200*90)/400 = 85
  assert.ok(Math.abs(r.comp.occ - 0.7) < 1e-12);
  assert.ok(Math.abs(r.rgi - (77.5 / 85) * 100) < 1e-9);
  assert.ok(Math.abs(r.rgi - (r.mpi * r.ari) / 100) < 1e-9); // RGI = MPI × ARI ÷ 100
  assert.deepEqual(monthsWithData(DATA), [1]);
  assert.deepEqual(propertyRanking(DATA, '가', 1).map((p) => p.name), ['우리1', '남2', '남1', '우리2', '미입수']);
  assert.equal(quadrant(120, 80), '가격은 높고 점유는 낮음');
  assert.equal(quadrant(90, 110), '점유는 높고 가격은 낮음 → 가격 올릴 여지');
});
