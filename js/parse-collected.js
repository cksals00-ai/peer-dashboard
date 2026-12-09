// 「(취합) 투숙 실적」 엑셀 → 숫자 JSON.
// 규칙(설계 문서 4-3): 엑셀 값 그대로. 기준월 뒤 달은 버림.
// 예외: 누계가 1~기준월 합과 다르면 그 회사 누계를 1~기준월로 다시 계산(경고 CUM_CORRECTED).
import { cell, val, numToCol, colToNum } from './xlsx-read.js';

export const MONTH_SHEETS = Array.from({ length: 12 }, (_, i) => `${i + 1}월`);
export const CUM_SHEET = '누계';
const SEGS_RN = ['member', 'nonmember', 'total'];
const SEGS_ADR = ['member', 'nonmember', 'avg'];
const YEARS = ['prev', 'cur'];

// 줄 번호(엑셀 양식 고정)
const ROW = {
  occ: { prev: 6, cur: 7 },
  rn: { member: { prev: 9, cur: 12 }, nonmember: { prev: 10, cur: 13 }, total: { prev: 11, cur: 14 } },
  rev: { member: { prev: 21, cur: 24 }, nonmember: { prev: 22, cur: 25 }, total: { prev: 23, cur: 26 } },
  adr: { member: { prev: 33, cur: 36 }, nonmember: { prev: 34, cur: 37 }, avg: { prev: 35, cur: 38 } },
};

// 칸 이름 검사(공백 무시)
const LABELS = [
  ['B4', '구분'], ['B9', 'Rns'], ['B21', 'Revenue'], ['B33', 'ADR'],
  ['D9', '회원'], ['D10', '비회원'], ['D11', '합계'], ['D12', '회원'], ['D13', '비회원'], ['D14', '합계'],
  ['D21', '회원'], ['D22', '비회원'], ['D23', '합계'], ['D24', '회원'], ['D25', '비회원'], ['D26', '합계'],
  ['D33', '회원'], ['D34', '비회원'], ['D35', '평균'], ['D36', '회원'], ['D37', '비회원'], ['D38', '평균'],
];

export const norm = (s) => String(s ?? '').replace(/\s+/g, '');
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

function num(ws, ref) {
  const c = cell(ws, ref);
  return c && c.t === 'n' ? c.v : null;
}

function readMetrics(ws, col) {
  const g = (row) => num(ws, col + row);
  const pair = (rows) => ({ prev: g(rows.prev), cur: g(rows.cur) });
  const out = { occ: pair(ROW.occ), rn: {}, rev: {}, adr: {} };
  for (const s of SEGS_RN) { out.rn[s] = pair(ROW.rn[s]); out.rev[s] = pair(ROW.rev[s]); }
  for (const s of SEGS_ADR) out.adr[s] = pair(ROW.adr[s]);
  return out;
}

function yearOfLabel(v) {
  const m = /^(\d{4})년$/.exec(norm(v));
  return m ? Number(m[1]) : null;
}

function monthFromFileName(name) {
  const s = String(name || '');
  let m = /(\d{4})\s*년\s*(\d{1,2})\s*월/.exec(s);
  if (m) return { year: Number(m[1]), month: Number(m[2]) };
  m = /\((\d{2})\.(\d{1,2})\)/.exec(s);
  if (m) return { year: 2000 + Number(m[1]), month: Number(m[2]) };
  return null;
}

function shortName(name, group) {
  if (group !== 'main') return name;
  const s = name.replace(/(호텔앤리조트|호텔&리조트|리조트)$/, '');
  return s || name;
}

// 4행 회사 머리글: E열부터 이어진 칸 = 회사, 빈 칸 뒤 이어진 칸 = 비교 쌍
function readEntities(ws) {
  const main = [];
  const pair = [];
  let c = colToNum('E');
  while (c < colToNum('Q') && typeof val(ws, numToCol(c) + 4) === 'string' && clean(val(ws, numToCol(c) + 4))) {
    main.push({ col: numToCol(c), name: clean(val(ws, numToCol(c) + 4)) });
    c++;
  }
  let gap = 0;
  while (c < colToNum('Q') && gap < 3 && !clean(val(ws, numToCol(c) + 4))) { c++; gap++; }
  while (c < colToNum('Q') && typeof val(ws, numToCol(c) + 4) === 'string' && clean(val(ws, numToCol(c) + 4))) {
    pair.push({ col: numToCol(c), name: clean(val(ws, numToCol(c) + 4)) });
    c++;
  }
  return [
    ...main.map((e, i) => ({ id: `m${i + 1}`, col: e.col, name: e.name, short: shortName(e.name, 'main'), group: 'main' })),
    ...pair.map((e, i) => ({ id: `p${i + 1}`, col: e.col, name: e.name, short: shortName(e.name, 'pair'), group: 'pair' })),
  ];
}

// 가용 객실표(Q~AE): 머리글 행은 S칸 '누계', T칸 '1월'
export function readAvailTable(ws) {
  let header = null;
  for (let r = 1; r <= 60; r++) {
    if (norm(val(ws, 'S' + r)) === '누계' && norm(val(ws, 'T' + r)) === '1월') { header = r; break; }
  }
  if (!header) return [];
  const rows = [];
  for (let r = header + 1; r <= header + 40; r++) {
    const label = val(ws, 'Q' + r);
    if (typeof label !== 'string' || !label.trim()) { if (rows.length) break; continue; }
    const months = [];
    for (let m = 0; m < 12; m++) months.push(num(ws, numToCol(colToNum('T') + m) + r));
    rows.push({ label: label.trim(), r2: val(ws, 'R' + r), months });
  }
  return rows;
}

// 가용표 줄 ↔ 회사 맞추기(이름 앞부분·괄호 안 구분·연도). 하나로 정해지지 않으면 null
export function availRowFor(entity, yearNum, table) {
  const nm = norm(entity.name);
  const hits = table.filter((t) => {
    const m = /^(.*?)\s*\((.*?)\)\s*$/.exec(t.label);
    const base = norm(m ? m[1] : t.label);
    const qual = m ? norm(m[2]) : '';
    let ty = null;
    if (/^\d{4}$/.test(qual)) ty = Number(qual);
    else {
      const y = /^(\d{2})년도$/.exec(norm(t.r2));
      if (y) ty = 2000 + Number(y[1]);
    }
    if (ty !== null && ty !== yearNum) return false;
    const pairQual = qual !== '' && !/^\d{4}$/.test(qual) && qual !== '합계';
    if (entity.group === 'pair') return pairQual && nm.includes(qual) && nm.includes(base);
    return !pairQual && base !== '' && nm.startsWith(base);
  });
  return hits.length === 1 ? hits[0] : null;
}

const pct = (x) => (x == null ? '-' : `${(x * 100).toFixed(1)}%`);
const int = (x) => (x == null ? '-' : Math.round(x).toLocaleString('ko-KR'));
const close = (a, b) => a != null && b != null && Math.abs(a - b) <= Math.max(2, Math.abs(b) * 1e-9);

function monthsText(list) {
  if (!list.length) return '';
  const contiguous = list.every((m, i) => i === 0 || m === list[i - 1] + 1);
  return contiguous && list.length > 2 ? `${list[0]}~${list[list.length - 1]}월` : list.map((m) => `${m}월`).join('·');
}

export function detectKind(wb) {
  const names = new Set(wb.sheetNames);
  if (MONTH_SHEETS.every((s) => names.has(s)) && names.has(CUM_SHEET)) return 'collected';
  if (['Occ', 'ADR', 'Revpar'].every((s) => names.has(s))) return 'status';
  return 'unknown';
}

export function parseCollected(wb, fileName, opts = {}) {
  const errors = [];
  const kind = detectKind(wb);
  if (kind !== 'collected') {
    const hint = kind === 'status' ? ' 사업장 현황 파일은 2단계에서 올릴 수 있습니다.' : '';
    return { ok: false, errors: [`실적 취합 파일이 아닙니다(1월~12월·누계 시트가 있어야 함).${hint}`] };
  }
  const cum = wb.sheets[CUM_SHEET];
  const prevYear = yearOfLabel(val(cum, 'C6'));
  const year = yearOfLabel(val(cum, 'C7'));
  if (!prevYear || !year || year !== prevYear + 1) {
    return { ok: false, errors: [`「누계」 시트 C6·C7 칸에 'YYYY년' 형식의 연이은 두 해가 있어야 합니다(지금: '${clean(val(cum, 'C6'))}', '${clean(val(cum, 'C7'))}')`] };
  }
  const entities = readEntities(wb.sheets['1월']);
  const mains = entities.filter((e) => e.group === 'main');
  if (mains.length < 2) return { ok: false, errors: ['「1월」 시트 4행에서 회사 이름을 찾지 못했습니다(E열부터)'] };

  // 기준월: 회사들의 올해 객실수가 있는 마지막 달
  let dataMonth = 0;
  MONTH_SHEETS.forEach((s, i) => {
    const ws = wb.sheets[s];
    const sum = mains.reduce((acc, e) => acc + (num(ws, e.col + ROW.rn.total.cur) || 0), 0);
    if (sum > 0) dataMonth = i + 1;
  });
  const fromName = monthFromFileName(fileName);
  const baseMonth = opts.baseMonth || dataMonth || (fromName && fromName.month) || 0;
  if (!baseMonth) return { ok: false, errors: ['숫자가 들어 있는 달이 없습니다'] };

  const warnings = [];
  if (fromName && fromName.month !== baseMonth) {
    warnings.push({ code: 'BASE_MONTH_DIFF', text: `파일 이름은 ${fromName.month}월인데 숫자는 ${baseMonth}월까지 있습니다. 기준월을 확인하세요.` });
  }
  if (fromName && fromName.year !== year) {
    warnings.push({ code: 'YEAR_DIFF', text: `파일 이름은 ${fromName.year}년인데 표는 ${year}년입니다.` });
  }

  // 쓰는 시트 검사: 1~기준월 + 누계
  const used = [...MONTH_SHEETS.slice(0, baseMonth), CUM_SHEET];
  for (const s of used) {
    const ws = wb.sheets[s];
    for (const [r, want] of LABELS) {
      if (norm(val(ws, r)).toLowerCase() !== want.toLowerCase()) {
        errors.push(`「${s}」 시트 ${r} 칸이 '${want}'이어야 하는데 '${clean(val(ws, r))}'입니다`);
      }
    }
    if (!norm(val(ws, 'B6')).toLowerCase().startsWith('occ')) errors.push(`「${s}」 시트 B6 칸이 'Occ.'이어야 하는데 '${clean(val(ws, 'B6'))}'입니다`);
    for (const [r, y] of [['C6', prevYear], ['C7', year], ['C9', prevYear], ['C12', year], ['C21', prevYear], ['C24', year], ['C33', prevYear], ['C36', year]]) {
      if (yearOfLabel(val(ws, r)) !== y) errors.push(`「${s}」 시트 ${r} 칸이 '${y}년'이어야 하는데 '${clean(val(ws, r))}'입니다`);
    }
    const here = readEntities(ws);
    if (here.length !== entities.length || here.some((e, i) => norm(e.name) !== norm(entities[i].name) || e.col !== entities[i].col)) {
      errors.push(`「${s}」 시트 4행 회사 이름이 「1월」 시트와 다릅니다`);
    }
  }
  if (errors.length) return { ok: false, errors };

  const yearNum = { prev: prevYear, cur: year };
  const yy = (y) => String(yearNum[y]).slice(2);

  // 월별 값 + 월별 점검
  const months = {};
  const occErrors = new Map(); // entity.id|y -> {months:[], error}
  for (let m = 1; m <= baseMonth; m++) {
    const ws = wb.sheets[`${m}월`];
    const table = readAvailTable(ws);
    months[m] = {};
    for (const e of entities) {
      const mt = readMetrics(ws, e.col);
      months[m][e.id] = mt;
      for (const y of YEARS) {
        const occCell = cell(ws, e.col + ROW.occ[y]);
        if (occCell && occCell.t === 'e') {
          const k = `${e.id}|${y}`;
          if (!occErrors.has(k)) occErrors.set(k, { entity: e, y, months: [], error: occCell.v });
          occErrors.get(k).months.push(m);
          continue;
        }
        const occ = mt.occ[y];
        const rn = mt.rn.total[y];
        const row = availRowFor(e, yearNum[y], table);
        const avail = row ? row.months[m - 1] : null;
        if (occ != null && rn != null && avail) {
          const calc = rn / avail;
          if (Math.abs(calc - occ) > 0.0005) {
            warnings.push({
              code: 'OCC_MISMATCH', month: m, entity: e.id, year: yearNum[y], excel: occ, calc,
              text: `${m}월 ${e.short} ${yy(y)}년 Occ: 엑셀 ${pct(occ)} · 객실수÷가용 ${pct(calc)}`,
            });
          }
        }
        for (const s of SEGS_RN) {
          const segAdr = s === 'total' ? 'avg' : s;
          const rnS = mt.rn[s][y];
          const revS = mt.rev[s][y];
          const adrS = mt.adr[segAdr][y];
          if (rnS && revS != null && adrS != null && Math.abs((revS * 1000) / rnS - adrS) > 1) {
            warnings.push({
              code: 'ADR_MISMATCH', month: m, entity: e.id, year: yearNum[y], seg: s,
              text: `${m}월 ${e.short} ${yy(y)}년 ADR: 엑셀 ${int(adrS)}원 · 매출÷객실수 ${int((revS * 1000) / rnS)}원`,
            });
          }
        }
      }
    }
  }
  for (const { entity, y, months: ms, error } of occErrors.values()) {
    warnings.push({
      code: 'OCC_ERROR', entity: entity.id, year: yearNum[y], months: ms, error,
      text: `${entity.short} ${yy(y)}년 Occ: ${monthsText(ms)} 계산 오류(${error}) — 원본의 가용 객실수 확인 필요`,
    });
  }

  // 누계
  const cumTable = readAvailTable(cum);
  const cumulative = {};
  const corrected = [];
  for (const e of entities) {
    const sheetVals = readMetrics(cum, e.col);
    const sums = { rn: {}, rev: {} };
    for (const k of ['rn', 'rev']) {
      for (const s of SEGS_RN) {
        sums[k][s] = {};
        for (const y of YEARS) {
          let t = 0;
          for (let m = 1; m <= baseMonth; m++) t += months[m][e.id][k][s][y] || 0;
          sums[k][s][y] = t;
        }
      }
    }
    const same = ['rn', 'rev'].every((k) => SEGS_RN.every((s) => YEARS.every((y) => close(sheetVals[k][s][y], sums[k][s][y]))));
    if (same) {
      cumulative[e.id] = { ...sheetVals, corrected: false };
      continue;
    }
    const fixed = { occ: {}, rn: sums.rn, rev: sums.rev, adr: {}, corrected: true };
    for (const s of SEGS_ADR) {
      fixed.adr[s] = {};
      const seg = s === 'avg' ? 'total' : s;
      for (const y of YEARS) {
        const rnS = sums.rn[seg][y];
        fixed.adr[s][y] = rnS ? (sums.rev[seg][y] * 1000) / rnS : null;
      }
    }
    const before = [];
    for (const y of YEARS) {
      const row = availRowFor(e, yearNum[y], cumTable);
      const avail = row ? row.months.slice(0, baseMonth).reduce((a, b) => a + (b || 0), 0) : 0;
      fixed.occ[y] = avail ? sums.rn.total[y] / avail : null;
      const oc = cell(cum, e.col + ROW.occ[y]);
      before.push(`${yy(y)}년 객실수 ${int(sheetVals.rn.total[y])}→${int(sums.rn.total[y])}, Occ ${oc && oc.t === 'e' ? oc.v : pct(sheetVals.occ[y])}→${pct(fixed.occ[y])}`);
    }
    cumulative[e.id] = fixed;
    corrected.push({ entity: e, detail: `${e.short}: ${before.join(' / ')}` });
  }
  if (corrected.length) {
    warnings.push({
      code: 'CUM_CORRECTED', entities: corrected.map((c) => c.entity.id),
      text: `누계 보정: 엑셀 누계가 1~${baseMonth}월 합과 달라 1~${baseMonth}월로 다시 계산했습니다(${corrected.map((c) => c.entity.short).join(', ')})`,
      details: corrected.map((c) => c.detail),
    });
  }

  const data = {
    kind: 'collected', schema: 1,
    period: `${year}-${String(baseMonth).padStart(2, '0')}`,
    year, prevYear, baseMonth, dataMonth, fileName: fileName || '',
    entities: entities.map(({ id, name, short, group }) => ({ id, name, short, group })),
    months, cumulative, warnings,
  };
  return { ok: true, data, warnings };
}
