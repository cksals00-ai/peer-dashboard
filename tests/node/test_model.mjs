// 숫자 형식·회사별 모델 시험(가짜 회사 3곳, 손으로 계산한 기대값)
//   node --test tests/node/test_model.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtInt, fmtPct, fmtDec, fmtMillionFromThousand, fmtThousandFromWon, deltaPct, deltaPp, fixed } from '../../js/format.js';
import { buildCompanyModel, buildSummary, buildChart, periodList } from '../../js/company-model.js';

const pair = (prev, cur) => ({ prev, cur });
function metrics({ occ, rn, rnM, rev, revM, adr }) {
  return {
    occ: pair(...occ),
    rn: { member: pair(...rnM), nonmember: pair(rn[0] - rnM[0], rn[1] - rnM[1]), total: pair(...rn) },
    rev: { member: pair(...revM), nonmember: pair(rev[0] - revM[0], rev[1] - revM[1]), total: pair(...rev) },
    adr: { member: pair(...adr), nonmember: pair(...adr), avg: pair(...adr) },
  };
}
const A = metrics({ occ: [0.5, 0.45], rn: [1000, 900], rnM: [600, 500], rev: [100000, 99000], revM: [60000, 55000], adr: [100000, 110000] });
const B = metrics({ occ: [0.6, 0.6], rn: [500, 500], rnM: [300, 300], rev: [50000, 52500], revM: [30000, 31500], adr: [100000, 105000] });
const C = metrics({ occ: [0.7, 0.7004], rn: [300, 300], rnM: [150, 150], rev: [30000, 29990], revM: [15000, 14995], adr: [100000, 99950] });
const DATA = {
  kind: 'collected', baseMonth: 2, year: 2026, prevYear: 2025,
  entities: [
    { id: 'm1', name: 'A호텔앤리조트', short: 'A', group: 'main' },
    { id: 'm2', name: 'B리조트', short: 'B', group: 'main' },
    { id: 'm3', name: 'C', short: 'C', group: 'main' },
    { id: 'p1', name: 'P', short: 'P', group: 'pair' },
  ],
  months: { 1: { m1: A, m2: B, m3: C, p1: A }, 2: { m1: A, m2: B, m3: C, p1: A } },
  cumulative: { m1: { ...A, corrected: false }, m2: { ...B, corrected: false }, m3: { ...C, corrected: false }, p1: { ...A, corrected: true } },
  warnings: [],
};

test('숫자 형식', () => {
  assert.equal(fmtInt(168425), '168,425');
  assert.equal(fmtInt(null), '-');
  assert.equal(fmtPct(0.4846), '48.5%');
  assert.equal(fmtMillionFromThousand(31236021.5), '31,236');
  assert.equal(fmtThousandFromWon(185459.5), '185.5');
  assert.equal(fmtThousandFromWon(1163040), '1,163.0');
  assert.equal(fmtDec(-1234.56, 1), '-1,234.6');
  assert.equal(fixed(-0.04, 1), '0.0');
  assert.deepEqual(deltaPct(29990, 30000), { text: '0.0%', dir: 'zero' });
  assert.deepEqual(deltaPct(900, 1000), { text: '▼10.0%', dir: 'down' });
  assert.deepEqual(deltaPct(110000, 100000), { text: '▲10.0%', dir: 'up' });
  assert.deepEqual(deltaPct(5, 0), { text: '-', dir: null });
  assert.deepEqual(deltaPp(0.4846, 0.5589), { text: '▼7.4%p', dir: 'down' });
  assert.deepEqual(deltaPp(0.7004, 0.7), { text: '0.0%p', dir: 'zero' });
});

test('표: 우리 회사가 맨 위, 점유율은 3개사 합 기준', () => {
  const m = buildCompanyModel(DATA, { period: '2', own: 'A호텔앤리조트' });
  assert.deepEqual(m.rows.map((r) => r.short), ['A', 'B', 'C']);
  const a = m.rows[0];
  assert.equal(a.isOwn, true);
  assert.equal(a.occ.value, '45.0%');
  assert.equal(a.occ.delta.text, '▼5.0%p');
  assert.equal(a.rn.value, '900');
  assert.equal(a.rn.delta.text, '▼10.0%');
  assert.equal(a.rev.value, '99');
  assert.equal(a.rev.delta.text, '▼1.0%');
  assert.equal(a.adr.value, '110.0');
  assert.equal(a.adr.delta.text, '▲10.0%');
  assert.equal(a.share.value, '54.5%');
  assert.equal(a.share.delta.text, '▼1.0%p');
  const b = m.rows[1];
  assert.equal(b.share.value, '28.9%');
  assert.equal(b.share.delta.text, '▲1.1%p');
  const c = m.rows[2];
  assert.equal(c.rev.delta.text, '0.0%');
  assert.equal(c.share.delta.text, '▼0.1%p');
});

test('우리 회사를 바꾸면 그 회사가 맨 위', () => {
  const m = buildCompanyModel(DATA, { period: '1', own: 'C' });
  assert.deepEqual(m.rows.map((r) => r.short), ['C', 'A', 'B']);
});

test('회원만 보기: 점유율도 회원 매출 합 기준', () => {
  const m = buildCompanyModel(DATA, { period: '2', segment: 'member', own: 'A호텔앤리조트' });
  const a = m.rows[0];
  assert.equal(a.rn.value, '500');
  assert.equal(a.rn.delta.text, '▼16.7%');
  assert.equal(a.rev.delta.text, '▼8.3%');
  assert.equal(a.share.value, '54.2%');
  assert.equal(a.share.delta.text, '▼3.0%p');
});

test('핵심 요약 3줄', () => {
  const s = buildSummary(DATA, '2', 'A호텔앤리조트');
  assert.deepEqual(s, [
    'A 매출 99백만원(전년비 ▼1.0%) · 3개사 합 ▲0.8% → 점유율 54.5%(▼1.0%p)',
    '매출 변화: 객실수 ▼10.0%, ADR ▲10.0% (두 요인 비슷)',
    '3개사 중 매출 증감률 3위 · 1위 B ▲5.0%',
  ]);
  assert.deepEqual(buildSummary(DATA, '2', null), []);
  const top = buildSummary(DATA, '2', 'B리조트');
  assert.equal(top[1], '매출 변화: 객실수 0.0%, ADR ▲5.0% (ADR 쪽 영향이 큼)');
  assert.equal(top[2], '3개사 중 매출 증감률 1위 · 2위 C 0.0%');
});

test('누계·기간 목록·그래프', () => {
  assert.deepEqual(periodList(DATA).map((p) => p.label), ['1월', '2월', '1~2월 누계']);
  const cum = buildCompanyModel(DATA, { period: 'cum', own: 'A호텔앤리조트' });
  assert.equal(cum.rows[0].rn.value, '900');
  assert.equal(cum.corrected, false);
  const ch = buildChart(DATA, 'occ', 'total', 'B리조트');
  assert.deepEqual(ch.labels, ['1월', '2월']);
  assert.equal(ch.series[0].short, 'B');
  assert.equal(ch.series[0].isOwn, true);
  assert.equal(ch.series[1].values[1], 45);
  assert.equal(buildChart(DATA, 'rev').series[0].values[0], 99);
  assert.equal(buildChart(DATA, 'adr').series[0].values[0], 110);
});
