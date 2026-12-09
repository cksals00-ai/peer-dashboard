// 파서 검사 시험(형식 오류를 막는지). 실제 엑셀 경로는 환경변수로만 받는다(저장소에 파일 없음).
//   PEER_COLLECTED_XLSX=<취합 파일> PEER_STATUS_XLSX=<현황 파일> node --test tests/node/test_parse.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readWorkbook } from '../../js/xlsx-read.js';
import { parseCollected, detectKind } from '../../js/parse-collected.js';

const COLLECTED = process.env.PEER_COLLECTED_XLSX;
const STATUS = process.env.PEER_STATUS_XLSX;
const NAME = '(취합) 투숙 실적_2026년 11월.xlsx';

async function load(path) {
  return readWorkbook(await readFile(path));
}
const clone = (wb) => structuredClone(wb);

test('취합 파일은 통과하고 기준월을 찾는다', { skip: !COLLECTED }, async () => {
  const wb = await load(COLLECTED);
  assert.equal(detectKind(wb), 'collected');
  const r = parseCollected(wb, NAME);
  assert.equal(r.ok, true);
  assert.equal(r.data.baseMonth, 11);
  assert.deepEqual(Object.keys(r.data.months).map(Number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(r.data.entities.filter((e) => e.group === 'main').length, 8);
  assert.equal(r.data.entities.filter((e) => e.group === 'pair').length, 2);
});

test('현황 파일을 넣으면 2단계 안내와 함께 막는다', { skip: !STATUS }, async () => {
  const r = parseCollected(await load(STATUS), 'x.xlsx');
  assert.equal(r.ok, false);
  assert.match(r.errors[0], /실적 취합 파일이 아닙니다/);
  assert.match(r.errors[0], /2단계/);
});

test('칸 이름이 바뀌면 시트와 칸을 알려 주고 막는다', { skip: !COLLECTED }, async () => {
  const wb = clone(await load(COLLECTED));
  wb.sheets['11월'].cells.B21.v = 'Rev';
  const r = parseCollected(wb, NAME);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e === "「11월」 시트 B21 칸이 'Revenue'이어야 하는데 'Rev'입니다"), r.errors.join('\n'));
});

test('기준월 뒤 시트의 칸 이름 오류는 무시한다', { skip: !COLLECTED }, async () => {
  const wb = clone(await load(COLLECTED));
  wb.sheets['12월'].cells.B21.v = 'Rev';
  assert.equal(parseCollected(wb, NAME).ok, true);
});

test('한 시트만 회사 이름이 다르면 막는다', { skip: !COLLECTED }, async () => {
  const wb = clone(await load(COLLECTED));
  wb.sheets['5월'].cells.F4.v = '다른 이름';
  const r = parseCollected(wb, NAME);
  assert.equal(r.ok, false);
  assert.ok(r.errors.some((e) => e.includes('「5월」 시트 4행 회사 이름')), r.errors.join('\n'));
});

test('누계 시트가 없으면 막는다', { skip: !COLLECTED }, async () => {
  const wb = clone(await load(COLLECTED));
  wb.sheetNames = wb.sheetNames.filter((s) => s !== '누계');
  delete wb.sheets['누계'];
  assert.equal(parseCollected(wb, NAME).ok, false);
});

test('파일 이름 월과 숫자 월이 다르면 경고한다', { skip: !COLLECTED }, async () => {
  const r = parseCollected(await load(COLLECTED), '실적_2026년 10월.xlsx');
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.code === 'BASE_MONTH_DIFF'));
});

test('기준월을 직접 고르면 그 달까지만 쓴다', { skip: !COLLECTED }, async () => {
  const r = parseCollected(await load(COLLECTED), NAME, { baseMonth: 9 });
  assert.equal(r.ok, true);
  assert.equal(r.data.period, '2026-09');
  assert.deepEqual(Object.keys(r.data.months).map(Number), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('xlsx가 아닌 파일은 알기 쉬운 오류', async () => {
  await assert.rejects(readWorkbook(new TextEncoder().encode('not a zip file at all').buffer), /엑셀\(xlsx\) 파일이 아닙니다/);
});
