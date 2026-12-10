// 회원가 분석 계산(순수 함수).
// 변형: '' = 연중 같음 · 'YYYY-MM[ A|B]' = 그 달 요금 · '여름'/'겨울' = 성수기 계열 시즌.
// 지수 = 우리 회사 ÷ 같은 지역 경쟁사 × 100 (100 = 같은 수준, 100보다 크면 우리가 비쌈).
import { BUCKETS, REGIONS } from './parse-rates.js';

export function expandRates(data) {
  return data.rows.map(([p, b, room, view, bucket, variant, rate]) => {
    const prop = data.properties[p];
    return {
      company: data.companies[prop.c], property: prop.name, region: prop.region,
      building: data.buildings[b], room: data.rooms[room], view: data.views[view],
      bucket: data.buckets[bucket], variant: data.variants[variant], rate,
    };
  });
}

export function monthsOf(rows) {
  const s = new Set();
  for (const r of rows) { const m = /^(\d{4}-\d{2})/.exec(r.variant); if (m) s.add(m[1]); }
  return [...s].sort();
}

export function defaultMonth(months, today = new Date()) {
  const now = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  if (!months.length) return null;
  if (months.includes(now)) return now;
  return now < months[0] ? months[0] : months[months.length - 1];
}

export function seasonOfMonth(month) {
  const m = month ? Number(month.slice(5, 7)) : new Date().getMonth() + 1;
  return m >= 11 || m <= 2 ? '겨울' : '여름';
}

export function pickVariant(r, { month, season }) {
  if (!r.variant) return true;
  const m = /^(\d{4}-\d{2})/.exec(r.variant);
  if (m) return m[1] === month;
  if (r.variant === '여름' || r.variant === '겨울') return r.variant === season;
  return true;
}

export function roomLabel(r) {
  const sub = /\s([AB])$/.exec(r.variant);
  return [r.building, r.room].filter(Boolean).join(' ') + (r.view ? ` · ${r.view}` : '') + (sub ? ` (${sub[1]})` : '');
}

export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const ratio = (a, b) => (a != null && b ? (a / b) * 100 : null);

export function selectRows(rows, opts) {
  return rows.filter((r) => pickVariant(r, opts));
}

// 지역 × 구분 지수표
export function indexMatrix(rows, { own, month, season }) {
  const picked = selectRows(rows, { month, season });
  const cells = {};
  const regions = REGIONS.filter((reg) => picked.some((r) => r.region === reg));
  for (const reg of regions) {
    cells[reg] = {};
    for (const b of BUCKETS) {
      const here = picked.filter((r) => r.region === reg && r.bucket === b);
      const mine = here.filter((r) => r.company === own).map((r) => r.rate);
      const comp = here.filter((r) => r.company !== own).map((r) => r.rate);
      const ownMed = median(mine);
      const compMed = median(comp);
      const ownMin = mine.length ? Math.min(...mine) : null;
      const compMin = comp.length ? Math.min(...comp) : null;
      const compMax = comp.length ? Math.max(...comp) : null;
      cells[reg][b] = {
        ownN: mine.length, compN: comp.length, ownMed, compMed, ownMin, compMin, compMax,
        compCompanies: [...new Set(here.filter((r) => r.company !== own).map((r) => r.company))],
        medIdx: mine.length && comp.length ? ratio(ownMed, compMed) : null,
        minIdx: mine.length && comp.length ? ratio(ownMin, compMin) : null,
      };
    }
  }
  const all = Object.values(cells).flatMap((o) => Object.values(o)).filter((c) => c.medIdx != null);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const kpi = {
    regions: regions.filter((reg) => Object.values(cells[reg]).some((c) => c.medIdx != null)).length,
    cells: all.length,
    pricier: all.filter((c) => c.medIdx > 100).length,
    medAvg: avg(all.map((c) => c.medIdx)),
    minAvg: avg(all.map((c) => c.minIdx)),
    ownRooms: new Set(picked.filter((r) => r.company === own).map((r) => `${r.property}|${roomLabel(r)}`)).size,
    compRooms: new Set(picked.filter((r) => r.company !== own).map((r) => `${r.company}|${r.property}|${roomLabel(r)}`)).size,
  };
  return { regions, cells, kpi };
}

// 가격 사다리: 한 지역·한 구분의 모든 객실을 요금 순서로
export function ladder(rows, { region, bucket, own, month, season }) {
  const entries = selectRows(rows, { month, season })
    .filter((r) => r.region === region && r.bucket === bucket)
    .map((r) => ({ ...r, label: roomLabel(r), isOwn: r.company === own }))
    .sort((a, b) => a.rate - b.rate || a.company.localeCompare(b.company, 'ko') || a.label.localeCompare(b.label, 'ko'));
  const mine = entries.filter((e) => e.isOwn).map((e) => e.rate);
  const comp = entries.filter((e) => !e.isOwn).map((e) => e.rate);
  const ownMed = median(mine);
  const compMed = median(comp);
  return {
    entries,
    max: entries.length ? entries[entries.length - 1].rate : 0,
    summary: {
      ownN: mine.length, compN: comp.length, ownMed, compMed,
      medIdx: mine.length && comp.length ? ratio(ownMed, compMed) : null,
      ownAboveCompMed: compMed == null ? null : mine.filter((x) => x > compMed).length,
    },
  };
}

// 회사별 요금표: 객실 × 구분
export function companyTable(rows, { company, property, month, season }) {
  const picked = selectRows(rows, { month, season }).filter((r) => r.company === company && (!property || r.property === property));
  const byRoom = new Map();
  for (const r of picked) {
    const key = `${r.property}|${roomLabel(r)}`;
    if (!byRoom.has(key)) byRoom.set(key, { property: r.property, label: roomLabel(r), rates: {} });
    byRoom.get(key).rates[r.bucket] = r.rate;
  }
  return [...byRoom.values()];
}

export function companiesOf(rows) {
  return [...new Set(rows.map((r) => r.company))];
}

export function propertiesOf(rows, company) {
  return [...new Set(rows.filter((r) => r.company === company).map((r) => r.property))];
}
