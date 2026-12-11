// 회원가 표준 양식(시트 '요금표준') → 숫자 JSON(짧은 배열 모양).
// 열: 회사 · 사업장 · 지역 · 동 · 객실 · 전망 · 회원구분 · 공통구분 · 변형 · 요금(원) · 원본 위치 · 비고
import { val, ref } from './xlsx-read.js';

export const RATE_SHEET = '요금표준';
export const RATE_HEAD = ['회사', '사업장', '지역', '동', '객실', '전망', '회원구분', '공통구분', '변형', '요금(원)', '원본 위치', '비고'];
export const BUCKETS = ['주중', '금', '토', '준성수기', '성수기', '극성수기'];
export const REGIONS = ['서울', '부산', '강원서부', '강원동부', '충청도', '경상도', '전라도', '제주도'];

const text = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

export function isRatesWorkbook(wb) {
  return wb.sheetNames.includes(RATE_SHEET);
}

export function parseRates(wb, fileName, { year } = {}) {
  const ws = wb.sheets[RATE_SHEET];
  if (!ws) return { ok: false, errors: [`'${RATE_SHEET}' 시트가 없습니다(회원가 표준 양식이 아님)`] };
  const errors = [];
  RATE_HEAD.forEach((h, i) => {
    const got = text(val(ws, ref(i + 1, 1)));
    if (got !== h) errors.push(`「${RATE_SHEET}」 시트 ${ref(i + 1, 1)} 칸이 '${h}'이어야 하는데 '${got}'입니다`);
  });
  if (errors.length) return { ok: false, errors };

  const dict = { company: [], building: [], room: [], view: [], variant: [] };
  const index = { company: new Map(), building: new Map(), room: new Map(), view: new Map(), variant: new Map() };
  const put = (k, v) => {
    if (!index[k].has(v)) { index[k].set(v, dict[k].length); dict[k].push(v); }
    return index[k].get(v);
  };
  const properties = [];
  const propIndex = new Map();
  const rows = [];
  const seen = new Set();
  const warnings = [];
  // 회원 기준: 파일 하나는 기명 또는 무기명 한 가지로만. 구분이 없는 회사(예: 회원가 하나뿐)는 '구분없음'
  let basis = null;
  const noSplit = new Set();
  for (let r = 2; ; r++) {
    const company = text(val(ws, `A${r}`));
    if (!company) break;
    const prop = text(val(ws, `B${r}`));
    const region = text(val(ws, `C${r}`));
    const building = text(val(ws, `D${r}`));
    const room = text(val(ws, `E${r}`));
    const view = text(val(ws, `F${r}`));
    const member = text(val(ws, `G${r}`));
    const bucket = text(val(ws, `H${r}`));
    const variant = text(val(ws, `I${r}`));
    const rate = val(ws, `J${r}`);
    const where = `「${RATE_SHEET}」 ${r}행`;
    if (!prop || !room) { errors.push(`${where}: 사업장·객실이 비어 있습니다`); continue; }
    if (!REGIONS.includes(region)) { errors.push(`${where}: 지역 '${region}'은(는) ${REGIONS.join('·')} 중 하나여야 합니다`); continue; }
    if (!['기명', '무기명', '구분없음'].includes(member)) { errors.push(`${where}: 회원구분은 '기명'·'무기명'·'구분없음' 중 하나여야 합니다('${member}')`); continue; }
    if (member === '구분없음') noSplit.add(company);
    else if (!basis) basis = member;
    else if (member !== basis) { errors.push(`${where}: 기명과 무기명이 섞여 있습니다(앞 행은 '${basis}', 이 행은 '${member}') — 한 파일은 한 기준으로 만들어 주세요`); continue; }
    const b = BUCKETS.indexOf(bucket);
    if (b < 0) { errors.push(`${where}: 공통구분 '${bucket}'은(는) ${BUCKETS.join('·')} 중 하나여야 합니다`); continue; }
    if (typeof rate !== 'number' || !(rate > 0)) { errors.push(`${where}: 요금이 숫자가 아닙니다`); continue; }
    const key = [company, prop, building, room, view, bucket, variant].join('|');
    if (seen.has(key)) { errors.push(`${where}: 같은 회사·사업장·객실·구분·변형이 두 번 있습니다`); continue; }
    seen.add(key);
    const c = put('company', company);
    const pk = `${company}|${prop}`;
    if (!propIndex.has(pk)) { propIndex.set(pk, properties.length); properties.push({ c, name: prop, region }); }
    else if (properties[propIndex.get(pk)].region !== region) warnings.push({ code: 'REGION_MIX', text: `${prop}: 행마다 지역이 다릅니다(${region})` });
    rows.push([propIndex.get(pk), put('building', building), put('room', room), put('view', view), b, put('variant', variant), Math.round(rate)]);
    if (errors.length > 30) break;
  }
  if (errors.length) return { ok: false, errors: errors.slice(0, 30) };
  if (!rows.length) return { ok: false, errors: ['요금 행이 하나도 없습니다'] };
  const y = year || Number(new Date().getFullYear());
  const data = {
    kind: 'rates', schema: 1, period: String(y), fileName: fileName || '',
    member: basis || '구분없음', noSplit: [...noSplit],
    buckets: BUCKETS, companies: dict.company, properties, buildings: dict.building, rooms: dict.room,
    views: dict.view, variants: dict.variant, rows, warnings,
  };
  return { ok: true, data, warnings };
}
