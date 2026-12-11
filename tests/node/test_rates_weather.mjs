// 회원가 표준 양식·지수 계산, 날씨 계산 시험(가짜 회사·가짜 날씨)
//   node --test tests/node/test_rates_weather.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRates, RATE_HEAD } from '../../js/parse-rates.js';
import { expandRates, indexMatrix, ladder, companyTable, monthsOf, defaultMonth, seasonOfMonth, median } from '../../js/rates-model.js';
import { sky, dow, toDays, weekendAlerts, monthSummary, archiveDays, monthRange } from '../../js/weather-model.js';
import { numToCol } from '../../js/xlsx-read.js';

function book(rows, head = RATE_HEAD) {
  const cells = {};
  [head, ...rows].forEach((r, i) => r.forEach((v, j) => { if (v !== '' && v != null) cells[`${numToCol(j + 1)}${i + 1}`] = { t: typeof v === 'number' ? 'n' : 's', v }; }));
  return { sheetNames: ['요금표준'], sheets: { 요금표준: { cells } } };
}
const R = (co, prop, region, room, bucket, variant, rate) => [co, prop, region, '', room, '', '기명', bucket, variant, rate, 'x', ''];
const ROWS = [
  R('우리', '우리-가', '충청도', '작은방', '토', '', 100000),
  R('우리', '우리-가', '충청도', '큰방', '토', '', 200000),
  R('경쟁', '경쟁-가', '충청도', 'S20', '토', '', 120000),
  R('경쟁', '경쟁-가', '충청도', 'S30', '토', '', 160000),
  R('경쟁', '경쟁-가', '충청도', 'S20', '성수기', '여름', 300000),
  R('경쟁', '경쟁-가', '충청도', 'S20', '성수기', '겨울', 250000),
  R('우리', '우리-가', '충청도', '작은방', '성수기', '', 280000),
  R('달별', '달별-가', '충청도', '디럭스', '토', '2026-12', 150000),
  R('달별', '달별-가', '충청도', '디럭스', '토', '2027-01', 170000),
  R('달별', '달별-가', '충청도', '디럭스', '준성수기', '2026-12 A', 180000),
  R('달별', '달별-가', '충청도', '디럭스', '준성수기', '2026-12 B', 190000),
];

test('표준 양식 읽기: 통과·오류', () => {
  const ok = parseRates(book(ROWS), 'x.xlsx', { year: 2026 });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.period, '2026');
  assert.equal(ok.data.rows.length, ROWS.length);
  const badHead = parseRates(book(ROWS, ['회사', ...RATE_HEAD.slice(1, 9), '요금'].concat(RATE_HEAD.slice(10))), 'x');
  assert.equal(badHead.ok, false);
  assert.match(badHead.errors[0], /J1 칸이 '요금\(원\)'/);
  assert.match(parseRates(book([R('우리', 'p', '충청도', 'r', '평일', '', 1)]), 'x').errors[0], /공통구분/);
  assert.match(parseRates(book([R('우리', 'p', '달나라', 'r', '토', '', 1)]), 'x').errors[0], /지역/);
  assert.match(parseRates(book([ROWS[0], ROWS[0]]), 'x').errors[0], /두 번/);
  assert.equal(parseRates({ sheetNames: ['x'], sheets: {} }, 'x').ok, false);
});

test('회원 기준: 무기명 파일(구분 없는 회사 섞임)은 통과, 기명·무기명이 섞이면 거절', () => {
  const M = (row, member) => row.map((v, i) => (i === 6 ? member : v));
  const mu = [M(ROWS[0], '무기명'), M(ROWS[2], '구분없음'), M(ROWS[3], '구분없음'), M(ROWS[7], '무기명')];
  const ok = parseRates(book(mu), 'x', { year: 2026 });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.member, '무기명');
  assert.deepEqual(ok.data.noSplit, ['경쟁']);
  assert.equal(parseRates(book(ROWS), 'x', { year: 2026 }).data.member, '기명');
  const mixed = parseRates(book([M(ROWS[0], '무기명'), ROWS[1]]), 'x');
  assert.equal(mixed.ok, false);
  assert.match(mixed.errors[0], /기명과 무기명이 섞여/);
  assert.match(parseRates(book([M(ROWS[0], '정회원')]), 'x').errors[0], /회원구분/);
});

test('지수·사다리·요금표: 월·시즌 고르기', () => {
  const rows = expandRates(parseRates(book(ROWS), 'x', { year: 2026 }).data);
  assert.deepEqual(monthsOf(rows), ['2026-12', '2027-01']);
  assert.equal(defaultMonth(['2026-12', '2027-01'], new Date('2026-12-10')), '2026-12');
  assert.equal(defaultMonth(['2026-12', '2027-01'], new Date('2027-05-01')), '2027-01');
  assert.equal(seasonOfMonth('2026-12'), '겨울');
  assert.equal(seasonOfMonth('2026-07'), '여름');
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const m = indexMatrix(rows, { own: '우리', month: '2026-12', season: '겨울' });
  const sat = m.cells['충청도']['토'];
  // 우리 중간값 150,000 · 경쟁(경쟁 120,000·160,000 + 달별 12월 150,000) 중간값 150,000 → 100
  assert.equal(sat.ownMed, 150000);
  assert.equal(sat.compMed, 150000);
  assert.equal(sat.medIdx, 100);
  assert.equal(sat.minIdx, (100000 / 120000) * 100);
  const peak = m.cells['충청도']['성수기'];
  assert.equal(peak.compMed, 250000); // 겨울 요금
  assert.equal(indexMatrix(rows, { own: '우리', month: '2026-12', season: '여름' }).cells['충청도']['성수기'].compMed, 300000);
  assert.equal(indexMatrix(rows, { own: '우리', month: '2027-01', season: '겨울' }).cells['충청도']['토'].compN, 3);
  const L = ladder(rows, { own: '우리', region: '충청도', bucket: '토', month: '2026-12', season: '겨울' });
  assert.deepEqual(L.entries.map((e) => e.rate), [100000, 120000, 150000, 160000, 200000]);
  assert.equal(L.entries.filter((e) => e.isOwn).length, 2);
  assert.equal(L.summary.ownAboveCompMed, 1);
  const t = companyTable(rows, { company: '달별', property: '달별-가', month: '2026-12', season: '겨울' });
  assert.deepEqual(t.map((r) => r.label), ['디럭스', '디럭스 (A)', '디럭스 (B)']);
});

test('날씨: 하늘·요일·주말 주의·지난달 요약', () => {
  assert.equal(sky(0).text, '맑음');
  assert.equal(sky(63).text, '비');
  assert.equal(sky(73).text, '눈');
  assert.equal(sky(95).text, '뇌우');
  assert.equal(dow('2026-12-11'), '금');
  assert.equal(dow('2026-12-12'), '토');
  const days = toDays({
    time: ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-18'],
    weather_code: [0, 61, 71, 3], temperature_2m_max: [5, 4, -2, 34], temperature_2m_min: [-1, 0, -13, 20],
    precipitation_sum: [0, 7.2, 0, 0], precipitation_probability_max: [10, 90, 40, 70], snowfall_sum: [0, 0, 2.5, 0],
  });
  const al = weekendAlerts([{ region: '가', place: '가곳', days }]);
  assert.deepEqual(al.map((a) => [a.date, a.kind]), [['2026-12-11', 'rain'], ['2026-12-12', 'snow'], ['2026-12-18', 'heat']]);
  assert.deepEqual(al[1].why, ['눈 2.5cm', '최저 -13℃']);
  assert.deepEqual(al[2].why, ['강수확률 70%', '최고 34℃']);
  const s = monthSummary(archiveDays({ time: ['2026-11-06', '2026-11-07', '2026-11-08'], temperature_2m_mean: [10, 12, 14], precipitation_sum: [3, 0, 0.5], snowfall_sum: [0, 0, 0] }));
  assert.deepEqual(s, { weekendDays: 2, weekendWet: 1, wetDays: 1, tmean: 12, rainSum: 3.5 });
  assert.deepEqual(monthRange(new Date('2026-12-10T03:00:00Z')), { label: '2026.11', start: '2026-11-01', end: '2026-11-30' });
  assert.deepEqual(monthRange(new Date('2026-12-10T03:00:00Z'), 1), { label: '2025.11', start: '2025-11-01', end: '2025-11-30' });
  assert.deepEqual(monthRange(new Date('2027-01-05T03:00:00Z')), { label: '2026.12', start: '2026-12-01', end: '2026-12-31' });
});
