// 회원가 분석: KPI · 지역×시즌 지수표 · 가격 사다리 · 회사별 요금표 · 계산 기준 (GS 리포트 구성)
import { el, clear, msg, card, headRight, pageHeader } from '../dom.js';
import { BUCKETS } from '../parse-rates.js';
import { expandRates, monthsOf, defaultMonth, seasonOfMonth, indexMatrix, ladder, companyTable, companiesOf, propertiesOf } from '../rates-model.js';
import { fmtInt, fmtDec } from '../format.js';

const view = { month: null, season: null, region: null, bucket: '토', company: null, property: null };
let cache = { data: null, rows: null };

function chip(label, on, onClick, extra = {}) {
  return el('button', { type: 'button', class: on ? 'chip on' : 'chip', 'aria-pressed': on ? 'true' : 'false', onclick: onClick, ...extra }, label);
}

const won = (x) => (x == null ? '-' : `${fmtInt(x)}원`);
const idxText = (x) => (x == null ? '-' : fmtDec(x, 0));
const idxClass = (x) => (x == null ? '' : x >= 110 ? 'idx-hi' : x <= 90 ? 'idx-lo' : 'idx-mid');
const ym = (m) => (m ? `${m.slice(2, 4)}.${m.slice(5, 7)}` : '-');

export function renderRates(main, ctx) {
  const data = ctx.state.rates;
  const own = ctx.ownShort;
  const { filters: slot, mobileFilters: mobileSlot, subnav } = ctx.slots;
  clear(main);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
  if (!data) {
    main.append(pageHeader('회원가 분석', 'MEMBER RATE'),
      card('자료 없음', ctx.canUpload
        ? el('p', {}, el('a', { href: '#upload' }, '엑셀 올리기'), ' 화면에서 회원가 표준 양식(요금표준 시트)을 올려 주세요.')
        : el('p', { class: 'note' }, '올리기 담당자가 회원가 표준 양식을 올리면 여기에 나옵니다.')));
    return;
  }
  if (cache.data !== data) cache = { data, rows: expandRates(data) };
  const rows = cache.rows;
  const months = monthsOf(rows);
  if (!view.month || (months.length && !months.includes(view.month))) view.month = defaultMonth(months);
  if (!view.season) view.season = seasonOfMonth(view.month);
  const rerender = () => renderRates(main, ctx);
  const opts = { own, month: view.month, season: view.season };
  const m = indexMatrix(rows, opts);
  if (!view.region || !m.regions.includes(view.region)) view.region = m.regions.find((r) => Object.values(m.cells[r]).some((c) => c.medIdx != null)) || m.regions[0];

  // 필터(사이드바·휴대폰)
  const monthChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '월' },
    months.map((mo) => chip(ym(mo), view.month === mo, () => { view.month = mo; view.season = seasonOfMonth(mo); rerender(); })));
  const seasonChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '성수기 시즌' },
    ['여름', '겨울'].map((s) => chip(s, view.season === s, () => { view.season = s; rerender(); })));
  const bucketChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '구분' },
    BUCKETS.map((b) => chip(b, view.bucket === b, () => { view.bucket = b; rerender(); })));
  const regionChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '지역' },
    m.regions.map((r) => chip(r, view.region === r, () => { view.region = r; rerender(); })));
  if (slot) {
    slot.append(
      el('div', {}, el('div', { class: 'side-label' }, '요금 월'), monthChips()),
      el('div', { class: 'side-divider' }),
      el('div', {}, el('div', { class: 'side-label' }, '성수기 시즌'), seasonChips()),
      el('div', { class: 'side-divider' }),
      el('div', {}, el('div', { class: 'side-label' }, '사다리 지역'), regionChips()),
      el('div', {}, el('div', { class: 'side-label' }, '사다리 구분'), bucketChips()));
  }
  if (mobileSlot) mobileSlot.append(el('span', { class: 'side-label' }, '월'), monthChips(), el('span', { class: 'side-label' }, '구분'), bucketChips());
  if (subnav) {
    for (const [id, t] of [['rate-kpi', '핵심 지표'], ['sec-matrix', '지역 × 시즌 지수'], ['sec-ladder', '가격 사다리'], ['sec-ctable', '회사별 요금표'], ['sec-rules', '계산 기준']]) {
      subnav.append(el('button', { type: 'button', onclick: () => { const x = document.getElementById(id); if (x) x.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, t));
    }
  }

  const header = pageHeader('회원가 분석', `MEMBER RATE · 기명 · ${companiesOf(rows).length} COMPANIES`,
    el('div', { class: 'base-date-tag' }, '요금 월 ', el('strong', {}, ym(view.month)), ` · 성수기 ${view.season}`));

  // KPI
  const k = m.kpi;
  const kpi = el('div', { class: 'kpi-strip', id: 'rate-kpi' },
    kcard('k-rev', '중간값 지수', idxText(k.medAvg), '', `${k.cells}칸 평균 · 100 = 경쟁사와 같음`),
    kcard('k-share', '최저가 지수', idxText(k.minAvg), '', '가장 싼 객실끼리'),
    kcard('k-occ', `${own || '우리'}가 더 비싼 칸`, `${k.pricier}`, `/ ${k.cells}`, '지역 × 시즌 기준'),
    kcard('k-rn', '비교 지역', `${k.regions}`, '곳', `요금 있는 지역 ${m.regions.length}곳`),
    kcard('k-adr', '비교 객실', `${k.ownRooms}`, `/ ${k.compRooms}`, `${own || '우리'} / 경쟁사`));

  // 지수표
  const headRow = el('tr', {}, el('th', {}, '지역'), BUCKETS.map((b) => el('th', {}, b)));
  const bodyRows = m.regions.map((reg) => el('tr', {},
    el('td', {}, el('div', {}, reg), el('div', { class: 'sub-cell' }, (m.cells[reg][BUCKETS[0]].compCompanies || []).join('·') || '경쟁 자료 없음')),
    BUCKETS.map((b) => {
      const c = m.cells[reg][b];
      const on = view.region === reg && view.bucket === b;
      return el('td', {
        class: `idx-cell ${idxClass(c.medIdx)}${on ? ' sel' : ''}`,
        title: `${reg} ${b}: 우리 ${c.ownN}실 중간 ${won(c.ownMed)} · 경쟁 ${c.compN}실 중간 ${won(c.compMed)} (눌러서 사다리 보기)`,
        onclick: () => { view.region = reg; view.bucket = b; rerender(); setTimeout(() => document.getElementById('sec-ladder')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); },
      },
      el('div', { class: 'idx-main' }, idxText(c.medIdx)),
      el('div', { class: 'idx-sub' }, `최저 ${idxText(c.minIdx)} · ${c.ownN}:${c.compN}`));
    })));
  const matrix = card(`지역 × 시즌 회원가 지수 · ${ym(view.month)}`,
    el('div', { class: 'table-wrap' }, el('table', { class: 'data idx-table', id: 'rate-matrix' }, el('thead', {}, headRow), el('tbody', {}, bodyRows))),
    el('p', { class: 'note' }, `큰 숫자 = 중간값 지수(${own || '우리'} 객실 요금 중간값 ÷ 같은 지역 경쟁사 중간값 × 100). 작은 숫자 = 최저가 지수 · 객실 수(우리:경쟁). 110 이상 금색, 90 이하 파랑. 칸을 누르면 아래 가격 사다리가 바뀝니다.`));
  matrix.id = 'sec-matrix';

  // 가격 사다리
  const L = ladder(rows, { ...opts, region: view.region, bucket: view.bucket });
  const s = L.summary;
  const summaryLine = s.ownN && s.compN
    ? `${own} 중간값 ${won(s.ownMed)} vs 경쟁 ${won(s.compMed)} → 지수 ${idxText(s.medIdx)} · ${own} 객실 ${s.ownN}개 중 ${s.ownAboveCompMed}개가 경쟁 중간값보다 비쌈`
    : '이 지역·구분은 비교할 경쟁 요금이 없습니다.';
  const ladderRows = L.entries.map((e, i) => el('div', { class: `ladder-row${e.isOwn ? ' own' : ''}` },
    el('span', { class: 'ladder-rank' }, String(i + 1)),
    el('span', { class: 'ladder-co' }, e.company),
    el('span', { class: 'ladder-name', title: `${e.property} ${e.label}` }, `${e.property} · ${e.label}`),
    el('span', { class: 'ladder-bar' }, el('i', { style: `width:${L.max ? Math.max(2, (e.rate / L.max) * 100).toFixed(1) : 0}%` })),
    el('span', { class: 'ladder-rate' }, won(e.rate))));
  const ladderCard = card(`가격 사다리 · ${view.region} · ${view.bucket} · ${ym(view.month)}`,
    headRight(el('div', { class: 'chips' }, BUCKETS.map((b) => chip(b, view.bucket === b, () => { view.bucket = b; rerender(); })))),
    el('p', { class: 'summary-line', id: 'ladder-summary' }, summaryLine),
    el('div', { class: 'ladder', id: 'ladder' }, ladderRows.length ? ladderRows : el('p', { class: 'note' }, '요금 없음')));
  ladderCard.id = 'sec-ladder';

  // 회사별 요금표
  const companies = companiesOf(rows);
  if (!view.company || !companies.includes(view.company)) view.company = companies.includes(own) ? own : companies[0];
  const props = propertiesOf(rows, view.company);
  if (!view.property || !props.includes(view.property)) view.property = props[0];
  const coSel = el('select', { 'aria-label': '회사' }, companies.map((c) => el('option', { value: c, selected: c === view.company }, c)));
  coSel.addEventListener('change', () => { view.company = coSel.value; view.property = null; rerender(); });
  const prSel = el('select', { 'aria-label': '사업장' }, props.map((p) => el('option', { value: p, selected: p === view.property }, p)));
  prSel.addEventListener('change', () => { view.property = prSel.value; rerender(); });
  const t = companyTable(rows, { company: view.company, property: view.property, month: view.month, season: view.season });
  const ctable = card(`회사별 요금표 · ${ym(view.month)}`,
    headRight(el('div', { class: 'row', style: 'margin:0' }, coSel, prSel)),
    el('div', { class: 'table-wrap' }, el('table', { class: 'data', id: 'company-rates' },
      el('thead', {}, el('tr', {}, el('th', {}, '객실'), BUCKETS.map((b) => el('th', {}, b)))),
      el('tbody', {}, t.map((r) => el('tr', { class: view.company === own ? 'own-soft' : '' }, el('td', {}, r.label), BUCKETS.map((b) => el('td', {}, r.rates[b] == null ? '-' : fmtInt(r.rates[b])))))))),
    el('p', { class: 'note' }, '단위 원 · 회원 기명 요금. 성수기 계열은 주말(토) 요금입니다.'));
  ctable.id = 'sec-ctable';

  // 계산 기준
  const rules = card('계산 기준 · 자료',
    el('ul', { class: 'warn-list', style: 'margin-top:0' },
      el('li', {}, '모든 회사의 회원 기명 요금을 씁니다. 원 단위, 부가세 포함 판매가 기준.'),
      el('li', {}, '공통 구분: 주중 · 금 · 토 · 준성수기 · 성수기 · 극성수기. 성수기 계열에 요일이 나뉜 회사는 주말(토) 요금을 대표로 씁니다.'),
      el('li', {}, '월마다 요금이 다른 회사는 고른 「요금 월」의 요금을, 여름·겨울이 나뉜 회사는 고른 「성수기 시즌」의 요금을 씁니다.'),
      el('li', {}, '회사별로 원래 이름이 다른 시즌·회원 구분을 이 기준에 맞춰 바꿨습니다. 바꾼 방법은 표준 양식의 「비고」 열에 적혀 있습니다.')),
    el('p', { class: 'note' }, `자료: ${data.fileName || '-'} · ${companies.length}개 회사 · ${fmtInt(rows.length)}행${ctx.state.ratesMeta && ctx.state.ratesMeta.uploadedAt ? ` · ${ctx.state.ratesMeta.uploadedAt} 올림` : ''}`));
  rules.id = 'sec-rules';

  main.append(header, kpi, matrix, ladderCard, ctable, rules);
}

function kcard(cls, label, value, unit, sub) {
  return el('div', { class: `kpi-card ${cls}` },
    el('div', { class: 'kpi-label' }, label),
    el('div', { class: 'kpi-value' }, value, unit ? el('span', { class: 'unit' }, unit) : null),
    el('div', { class: 'kpi-sub' }, sub));
}
