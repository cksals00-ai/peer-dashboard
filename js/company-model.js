// 회사별 화면 계산(순수 함수, 화면 없이 시험 가능).
// 점유율 = 회사 매출 ÷ 비교 회사(main) 매출 합 (설계 4-3 예외 1). 그 밖의 숫자는 엑셀 값 그대로.
import { fmtPct, fmtInt, fmtMillionFromThousand, fmtThousandFromWon, deltaPct, deltaPp, yoyValue } from './format.js';

export const SEGMENTS = {
  total: { rn: 'total', rev: 'total', adr: 'avg', label: '합계' },
  member: { rn: 'member', rev: 'member', adr: 'member', label: '회원' },
  nonmember: { rn: 'nonmember', rev: 'nonmember', adr: 'nonmember', label: '비회원' },
};

export function periodList(data) {
  const list = [];
  for (let m = 1; m <= data.baseMonth; m++) list.push({ key: String(m), label: `${m}월` });
  list.push({ key: 'cum', label: `1~${data.baseMonth}월 누계` });
  return list;
}

export function periodLabel(data, period) {
  return period === 'cum' ? `1~${data.baseMonth}월 누계` : `${period}월`;
}

export function metricsOf(data, period, id) {
  return period === 'cum' ? data.cumulative[id] : data.months[String(period)][id];
}

export function mainEntities(data) {
  return data.entities.filter((e) => e.group === 'main');
}

function sum(values) {
  let t = 0;
  let any = false;
  for (const v of values) if (typeof v === 'number' && Number.isFinite(v)) { t += v; any = true; }
  return any ? t : null;
}

export function buildCompanyModel(data, { period = String(data.baseMonth), segment = 'total', own = null } = {}) {
  const seg = SEGMENTS[segment] || SEGMENTS.total;
  const mains = mainEntities(data);
  const revOf = (e, y, s = seg) => metricsOf(data, period, e.id).rev[s.rev][y];
  const revSum = { prev: sum(mains.map((e) => revOf(e, 'prev'))), cur: sum(mains.map((e) => revOf(e, 'cur'))) };

  const rows = mains.map((e, order) => {
    const m = metricsOf(data, period, e.id);
    const rn = m.rn[seg.rn];
    const rev = m.rev[seg.rev];
    const adr = m.adr[seg.adr];
    const share = {
      prev: rev.prev != null && revSum.prev ? rev.prev / revSum.prev : null,
      cur: rev.cur != null && revSum.cur ? rev.cur / revSum.cur : null,
    };
    return {
      id: e.id, name: e.name, short: e.short, isOwn: own != null && e.name === own, order,
      occ: { value: fmtPct(m.occ.cur), prev: fmtPct(m.occ.prev), delta: deltaPp(m.occ.cur, m.occ.prev) },
      rn: { value: fmtInt(rn.cur), prev: fmtInt(rn.prev), delta: deltaPct(rn.cur, rn.prev) },
      rev: { value: fmtMillionFromThousand(rev.cur), prev: fmtMillionFromThousand(rev.prev), delta: deltaPct(rev.cur, rev.prev) },
      adr: { value: fmtThousandFromWon(adr.cur), prev: fmtThousandFromWon(adr.prev), delta: deltaPct(adr.cur, adr.prev) },
      share: { value: fmtPct(share.cur), prev: fmtPct(share.prev), delta: deltaPp(share.cur, share.prev) },
      raw: { occ: m.occ, rn, rev, adr, share, revYoy: yoyValue(rev.cur, rev.prev) },
    };
  });
  rows.sort((a, b) => (b.isOwn - a.isOwn) || (a.order - b.order));

  return { period, segment, rows, summary: buildSummary(data, period, own), revSum, corrected: !!(period === 'cum' && mains.some((e) => data.cumulative[e.id].corrected)) };
}

// 핵심 요약 3줄(항상 합계 기준). 우리 회사를 모르면 빈 배열.
export function buildSummary(data, period, own) {
  const mains = mainEntities(data);
  const me = mains.find((e) => e.name === own);
  if (!me) return [];
  const seg = SEGMENTS.total;
  const m = metricsOf(data, period, me.id);
  const revSum = {
    prev: sum(mains.map((e) => metricsOf(data, period, e.id).rev.total.prev)),
    cur: sum(mains.map((e) => metricsOf(data, period, e.id).rev.total.cur)),
  };
  const share = { prev: m.rev.total.prev / revSum.prev, cur: m.rev.total.cur / revSum.cur };
  const line1 = `${me.short} 매출 ${fmtMillionFromThousand(m.rev.total.cur)}백만원(전년비 ${deltaPct(m.rev.total.cur, m.rev.total.prev).text}) · ${mains.length}개사 합 ${deltaPct(revSum.cur, revSum.prev).text} → 점유율 ${fmtPct(share.cur)}(${deltaPp(share.cur, share.prev).text})`;

  const rnY = yoyValue(m.rn[seg.rn].cur, m.rn[seg.rn].prev);
  const adrY = yoyValue(m.adr[seg.adr].cur, m.adr[seg.adr].prev);
  let driver = '';
  if (rnY != null && adrY != null) {
    const a = Math.round(Math.abs(rnY) * 1000);
    const b = Math.round(Math.abs(adrY) * 1000);
    driver = a === b ? ' (두 요인 비슷)' : a > b ? ' (객실수 쪽 영향이 큼)' : ' (ADR 쪽 영향이 큼)';
  }
  const line2 = `매출 변화: 객실수 ${deltaPct(m.rn[seg.rn].cur, m.rn[seg.rn].prev).text}, ADR ${deltaPct(m.adr[seg.adr].cur, m.adr[seg.adr].prev).text}${driver}`;

  const ranked = mains
    .map((e) => {
      const x = metricsOf(data, period, e.id).rev.total;
      return { e, y: yoyValue(x.cur, x.prev), x };
    })
    .sort((a, b) => (b.y ?? -Infinity) - (a.y ?? -Infinity));
  const rank = ranked.findIndex((r) => r.e.id === me.id) + 1;
  const other = ranked[0].e.id === me.id ? ranked[1] : ranked[0];
  const otherRank = ranked[0].e.id === me.id ? 2 : 1;
  const line3 = `${mains.length}개사 중 매출 증감률 ${rank}위 · ${otherRank}위 ${other.e.short} ${deltaPct(other.x.cur, other.x.prev).text}`;
  return [line1, line2, line3];
}

// 월별 추이(올해): occ → %, rev → 백만원, adr → 천원
export function buildChart(data, metric = 'occ', segment = 'total', own = null) {
  const seg = SEGMENTS[segment] || SEGMENTS.total;
  const labels = [];
  for (let mo = 1; mo <= data.baseMonth; mo++) labels.push(`${mo}월`);
  const pick = (m) => {
    if (metric === 'occ') return m.occ.cur == null ? null : m.occ.cur * 100;
    if (metric === 'rev') return m.rev[seg.rev].cur == null ? null : m.rev[seg.rev].cur / 1000;
    return m.adr[seg.adr].cur == null ? null : m.adr[seg.adr].cur / 1000;
  };
  const series = mainEntities(data).map((e) => ({
    id: e.id, short: e.short, isOwn: own != null && e.name === own,
    values: labels.map((_, i) => pick(data.months[String(i + 1)][e.id])),
  }));
  series.sort((a, b) => b.isOwn - a.isOwn);
  return { labels, series, unit: metric === 'occ' ? '%' : metric === 'rev' ? '백만원' : '천원' };
}
