// 사업장 순서(GS 실적 리포트 순서) 시험.
//   node --test tests/node/test_property_order.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byPropertyOrder, propertyRank, missingPlaces, PROPERTY_ORDER } from '../../js/property-order.js';
import { POINTS, weekendAlerts } from '../../js/weather-model.js';

test('비회원 권역은 GS 리포트 순서, 목록에 없는 곳은 맨 뒤', () => {
  const markets = ['고양', '해운대', '비발디', '양평', '델피노', '양양', '천안', '거제', '청송', '영덕', '여수', '진도', '변산', '제주'];
  assert.deepEqual(byPropertyOrder(markets), ['비발디', '양평', '델피노', '양양', '청송', '천안', '변산', '여수', '거제', '진도', '제주', '고양', '해운대', '영덕']);
  assert.ok(propertyRank('쏠비치 양양') < propertyRank('쏠비치 삼척'));
  assert.ok(propertyRank('소노벨 양평') < propertyRank('델피노'));
});

test('비회원 자료에서 빠진 GS 사업장 지명 찾기(서귀포는 제주 권역에 포함)', () => {
  const markets = ['고양', '해운대', '비발디', '양평', '델피노', '양양', '천안', '거제', '청송', '영덕', '여수', '진도', '변산', '제주'];
  assert.deepEqual(missingPlaces(markets, PROPERTY_ORDER.filter((k) => k !== '서귀포')), ['삼척', '단양', '경주', '남해']);
});

test('날씨 사업장 18곳도 GS 리포트 순서', () => {
  assert.deepEqual(POINTS.map((p) => p.place), ['비발디', '양평', '델피노', '양양', '삼척', '단양', '경주', '청송', '천안', '변산', '여수', '거제', '진도', '제주 함덕', '서귀포 표선', '고양', '해운대', '남해']);
});

test('주말 주의 목록: 날짜순, 같은 날은 사업장 순서', () => {
  const days = [{ date: '2026-12-12', dow: '토', snow: 1, rain: 0, pop: 0, tmax: 1, tmin: -3, code: 71 }];
  const al = weekendAlerts([{ region: '서울', place: '고양', days }, { region: '강원서부', place: '비발디', days }, { region: '강원동부', place: '델피노', days }]);
  assert.deepEqual(al.map((a) => a.place), ['고양', '비발디', '델피노']);
});
