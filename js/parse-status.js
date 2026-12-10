// 사업장 현황 파일(Occ · ADR · Revpar 요약 시트) 읽기
// 시트마다 5행 머리 = 지역 | 호텔앤리조트 | 객실수 | 1월~12월(B~P), 6행부터 사업장. 지역은 묶음 첫 줄에만 있음.
// 값: Occ = 비율, ADR·RevPAR = 천원, 0 = 아직 못 받음(미입수)
import { val, ref } from './xlsx-read.js';

export const STATUS_SHEETS = ['Occ', 'ADR', 'Revpar'];
const HEAD = ['지역', '호텔앤리조트', '객실수', ...Array.from({ length: 12 }, (_, i) => `${i + 1}월`)];
// 우리 회사 사업장 이름 규칙(관리자가 나중에 바꿀 수 있게 설정으로 뺄 자리)
export const OWN_RULE = /소노|쏠비치|델피노/;

export function isStatusWorkbook(wb) {
  return STATUS_SHEETS.every((s) => wb.sheetNames.includes(s));
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

export function parseStatus(wb, fileName = '', { year } = {}) {
  const errors = [];
  const warnings = [];
  if (!isStatusWorkbook(wb)) return { ok: false, errors: ['Occ · ADR · Revpar 시트가 모두 있어야 합니다.'] };
  const read = {};
  for (const name of STATUS_SHEETS) {
    const sh = wb.sheets[name];
    const head = HEAD.map((_, i) => text(val(sh, ref(2 + i, 5))));
    const badAt = head.findIndex((h, i) => h !== HEAD[i]);
    if (badAt >= 0) { errors.push(`${name} 시트 ${ref(2 + badAt, 5)} 칸이 '${HEAD[badAt]}'이어야 합니다(지금: '${head[badAt] || '빈칸'}').`); continue; }
    const rows = [];
    let region = '';
    for (let r = 6; r <= 400; r++) {
      const reg = text(val(sh, ref(2, r)));
      const prop = text(val(sh, ref(3, r)));
      if (reg) region = reg;
      if (!prop) continue;
      rows.push({ r, region, name: prop, rooms: num(val(sh, ref(4, r))), m: Array.from({ length: 12 }, (_, i) => num(val(sh, ref(5 + i, r)))) });
    }
    read[name] = rows;
  }
  if (errors.length) return { ok: false, errors };
  // 세 시트의 사업장 목록이 같아야 한다
  const key = (x) => `${x.region}|${x.name}`;
  const base = read.Occ.map(key).join('\n');
  for (const name of ['ADR', 'Revpar']) {
    if (read[name].map(key).join('\n') !== base) errors.push(`${name} 시트의 지역·사업장 목록이 Occ 시트와 다릅니다.`);
  }
  if (!read.Occ.length) errors.push('사업장이 한 곳도 없습니다.');
  if (errors.length) return { ok: false, errors };

  // 기준월 = 값이 하나라도 있는 마지막 달, 연도 = 파일 이름의 (26.11) 또는 지정값
  let last = 0;
  for (const name of STATUS_SHEETS) for (const x of read[name]) x.m.forEach((v, i) => { if (v) last = Math.max(last, i + 1); });
  const fm = /\((\d{2})\.(\d{1,2})\)/.exec(fileName);
  const y = year || (fm ? 2000 + Number(fm[1]) : new Date().getFullYear());
  if (fm && Number(fm[2]) !== last) warnings.push({ code: 'MONTH', text: `파일 이름은 ${Number(fm[2])}월인데 값이 있는 마지막 달은 ${last}월입니다.` });
  const properties = read.Occ.map((x, i) => ({
    region: x.region, name: x.name, rooms: x.rooms, own: OWN_RULE.test(x.name),
    occ: x.m, adr: read.ADR[i].m, rev: read.Revpar[i].m,
  }));
  // 확인할 점: 객실수 없음, RevPAR ≠ Occ × ADR
  for (const p of properties) {
    if (!p.rooms) warnings.push({ code: 'ROOMS', text: `${p.region} ${p.name}: 객실수가 없어 지역 평균에서 뺍니다.` });
    for (let i = 0; i < 12; i++) {
      const o = p.occ[i]; const a = p.adr[i]; const v = p.rev[i];
      if (o && a && v && Math.abs(o * a - v) > 1.5) warnings.push({ code: 'REVPAR', text: `${p.region} ${p.name} ${i + 1}월: RevPAR ${v.toFixed(1)} ≠ Occ×ADR ${(o * a).toFixed(1)}` });
    }
  }
  const data = {
    kind: 'status', schema: 1, period: `${y}-${String(last).padStart(2, '0')}`, year: y, baseMonth: last, fileName,
    regions: [...new Set(properties.map((p) => p.region))], properties, warnings,
  };
  return { ok: true, errors: [], data };
}
