// 회사별 실적(첫 화면): KPI 카드 5장 · 핵심 요약 · 비교 표 · 월별 추이 — GS 실적 리포트 구성
import { el, clear, msg, card, headRight, pageHeader } from '../dom.js';
import { buildCompanyModel, buildChart, periodList, periodLabel, SEGMENTS, mainEntities } from '../company-model.js';
import { fmtDec } from '../format.js';
import { loadNews, openNewsFor } from './news.js';
import { recentFor, pickTop, spotlight, relevantItems } from '../news-model.js';

const view = { period: null, segment: 'total', metric: 'occ', open: new Set(), showWarn: false, focus: null };
let chart = null;
const observers = []; // 카드 폭이 바뀌면 그림을 다시 그리는 감시자(다시 그릴 때마다 정리)

function chip(label, on, onClick) {
  return el('button', { type: 'button', class: on ? 'chip on' : 'chip', 'aria-pressed': on ? 'true' : 'false', onclick: onClick }, label);
}

// 큰 글자 = 올해, 작은 줄 = 전년 값 · 전년 대비 증감
function valueCell(c) {
  return el('td', {}, c.value, el('span', { class: 'd' },
    el('span', { class: 'prev' }, `전년 ${c.prev}`), ' ', el('span', { class: c.delta.dir || '' }, c.delta.text)));
}

// 회사마다 고정 색(순위가 바뀌어도 색은 그대로). 우리 회사는 진한 파랑·굵게
const OWN_COLOR = '#0b4f9c';
const PALETTE = ['#e07b39', '#2a9d6f', '#8a63c7', '#d1495b', '#1b9aaa', '#a8743a', '#c2559a'];
const SHOW_SUMMARY = false; // 핵심 요약: 지침 받을 때까지 숨김
export function companyColors(data, own) {
  const map = {};
  let i = 0;
  for (const e of mainEntities(data)) map[e.id] = e.name === own ? OWN_COLOR : PALETTE[i++ % PALETTE.length];
  return map;
}

function kpiCard(cls, label, cell, unit) {
  const raw = cell.value;
  const num = unit === '%' && raw.endsWith('%') ? raw.slice(0, -1) : raw;
  return el('div', { class: `kpi-card ${cls}` },
    el('div', { class: 'kpi-label' }, label),
    el('div', { class: 'kpi-value' }, num, raw === '-' ? null : el('span', { class: 'unit' }, unit)),
    el('div', { class: 'kpi-sub' }, '전년비 ', el('span', { class: cell.delta.dir || '' }, cell.delta.text)));
}

export function renderCompany(main, ctx) {
  const { data, settings, meta } = ctx.state;
  if (chart) { chart.destroy(); chart = null; }
  while (observers.length) observers.pop().disconnect();
  clear(main);
  if (!data) {
    main.append(pageHeader('회사별 실적', 'COMPANY'),
      card('자료 없음', ctx.canUpload
        ? el('p', {}, el('a', { href: '#upload' }, '엑셀 올리기'), ' 화면에서 실적 취합 파일을 올려 주세요.')
        : el('p', { class: 'note' }, '올리기 담당자가 파일을 올리면 여기에 나옵니다.')));
    return;
  }
  const own = settings.ownCompany || null;
  if (!view.period || (view.period !== 'cum' && Number(view.period) > data.baseMonth)) view.period = String(data.baseMonth);
  const rerender = () => renderCompany(main, ctx);
  const model = buildCompanyModel(data, { period: view.period, segment: view.segment, own });
  const n = mainEntities(data).length;
  const label = periodLabel(data, view.period);
  const segLabel = SEGMENTS[view.segment].label;

  // 제목 한 줄 + 필터 한 줄(기간 고르기 · 합계/회원/비회원) — 사이드바 없이 본문 위에
  const months = periodList(data).filter((p) => p.key !== 'cum').reverse();
  const cum = periodList(data).find((p) => p.key === 'cum');
  const periodSel = el('select', { class: 'fsel', 'aria-label': '기간', onchange: (e) => { view.period = e.target.value; rerender(); } },
    [...months, ...(cum ? [cum] : [])].map((p) => el('option', { value: p.key, selected: view.period === p.key }, p.key === 'cum' ? `누계 (1~${data.baseMonth}월)` : p.label)));
  const seg = el('div', { class: 'seg', role: 'group', 'aria-label': '회원 구분' },
    Object.entries(SEGMENTS).map(([k, s]) => el('button', { type: 'button', class: view.segment === k ? 'on' : '', 'aria-pressed': view.segment === k ? 'true' : 'false', onclick: () => { view.segment = k; rerender(); } }, s.label)));
  const header = el('div', { class: 'ph' },
    el('div', {},
      el('h1', { class: 'ph-title' }, '회사별 실적'),
      el('p', { class: 'ph-sub' }, `${data.year}년 ${data.baseMonth}월까지 자료 · ${n}개사${meta && meta.uploadedAt ? ` · ${meta.uploadedAt} 올림` : ''}`)),
    el('div', { class: 'fbar' },
      el('label', { class: 'fl' }, '기간', periodSel),
      el('div', { class: 'fl' }, el('span', {}, '구분'), seg)));

  // KPI 카드(우리 회사)
  const me = model.rows.find((r) => r.isOwn);
  // 맨 위 우리 회사 카드는 뺌(사용자 지시). 우리 회사를 안 골랐을 때만 안내
  const kpis = me
    ? null
    : msg('warn', ctx.canUpload ? '우리 회사를 아직 고르지 않았습니다. 엑셀 올리기 화면에서 고를 수 있습니다.' : '우리 회사가 아직 정해지지 않았습니다.');

  // 핵심 요약
  const summary = SHOW_SUMMARY && model.summary.length
    ? card(`핵심 요약 · ${label}`, el('ul', { class: 'summary', id: 'summary' }, model.summary.map((s) => el('li', {}, s))))
    : null;

  // 비교 표
  const segM = buildCompanyModel(data, { period: view.period, segment: 'member', own });
  const segN = buildCompanyModel(data, { period: view.period, segment: 'nonmember', own });
  const segT = view.segment === 'total' ? model : buildCompanyModel(data, { period: view.period, segment: 'total', own });
  const body = [];
  for (const r of model.rows) {
    const opened = view.open.has(r.id);
    body.push(el('tr', {
      class: `clickable${r.isOwn ? ' own' : ''}`, dataset: { id: r.id }, title: `${r.name} — 눌러서 회원/비회원 보기`,
      onclick: () => { if (opened) view.open.delete(r.id); else view.open.add(r.id); rerender(); },
    },
    el('td', {}, `${opened ? '▾' : '▸'} ${r.short}`, el('span', { class: 'news-cell', dataset: { co: r.short, own: r.isOwn ? '1' : '' } })),
    valueCell(r.occ), valueCell(r.rn), valueCell(r.rev), valueCell(r.adr), valueCell(r.share)));
    if (opened) {
      for (const [nm, mdl] of [['회원', segM], ['비회원', segN], ['합계', segT]]) {
        const x = mdl.rows.find((y) => y.id === r.id);
        body.push(el('tr', { class: 'detail' }, el('td', {}, `　${nm}`), el('td', { class: 'muted-cell' }, ''), valueCell(x.rn), valueCell(x.rev), valueCell(x.adr), valueCell(x.share)));
      }
    }
  }
  const table = card(`${n}개사 비교 · ${label} · ${segLabel}`,
    el('div', { class: 'table-wrap' },
      el('table', { class: 'data', id: 'company-table' },
        el('thead', {}, el('tr', {},
          el('th', {}, '회사'), el('th', {}, view.segment === 'total' ? 'Occ' : 'Occ(전체)'), el('th', {}, '객실수(실)'),
          el('th', {}, '매출(백만원)'), el('th', {}, 'ADR(천원)'), el('th', {}, '매출 점유율'))),
        el('tbody', {}, body))),
    el('p', { class: 'note' }, '큰 글자는 올해, 작은 줄은 전년 같은 기간 값과 전년 대비 증감(▲오름 ▼내림). 회사 줄을 누르면 회원/비회원으로 나눠 봅니다. 회사 이름 옆 「뉴스 n」은 최근 7일 기사 수이고, 누르면 그 회사 기사로 갑니다.'));

  // 분석: 가격·점유 이동(전년 → 올해) + 매출 증감 원인(객실수 효과 vs ADR 효과)
  const colorsA = companyColors(data, own);
  const take = takeaways(model.rows.find((r) => r.isOwn));
  const analysis = el('div', { class: 'grid2 charts', id: 'sec-analysis' },
    card(`가격·점유 이동 · ${label} · ${segLabel}`, take.pos ? el('p', { class: 'take' }, take.pos) : null, positionMap(model.rows, colorsA),
      el('p', { class: 'note' }, '빈 점 = 전년 같은 기간, 찬 점 = 올해. 화살표가 오른쪽이면 ADR이 오름, 위쪽이면 Occ가 오름. 점선 = 8개사 올해 평균.')),
    card(`매출 증감 원인 · ${label} · ${segLabel}`, take.rev ? el('p', { class: 'take' }, take.rev) : null, decompBars(model.rows, colorsA),
      el('p', { class: 'note' }, '매출 증감률 ≈ 객실수 증감률 + ADR 증감률 (+ 둘의 곱). 막대 = 객실수 효과·ADR 효과, 검은 눈금 = 실제 매출 증감률.')));

  // 월별 추이
  const canvas = el('canvas', { id: 'trend-chart', 'aria-label': '월별 추이 그래프', role: 'img' });
  const colors = companyColors(data, own);
  // 범례를 누르면 그 회사만 진하게(소노는 늘 진하게). 다시 누르면 풀림
  const legend = el('div', { class: 'chart-legend' }, mainEntities(data).map((e) => el('button', {
    type: 'button', class: `legend-item${e.name === own ? ' own-name' : ''}`, dataset: { id: e.id, own: e.name === own ? '1' : '' },
    title: e.name === own ? '' : '눌러서 이 회사만 진하게', onclick: () => { if (e.name !== own) { view.focus = view.focus === e.id ? null : e.id; applyFocus(); } },
  }, el('i', { class: 'legend-dot', style: `background:${colors[e.id]}` }), e.short)));
  const chartCard = card(`월별 추이 · ${data.year}년 · ${segLabel}`,
    headRight(el('div', { class: 'chips', role: 'group', 'aria-label': '그래프 지표' },
      [['occ', 'Occ'], ['rev', '매출'], ['adr', 'ADR']].map(([k, t]) => chip(t, view.metric === k, () => { view.metric = k; rerender(); })))),
    legend,
    el('div', { class: 'chart-box', style: 'margin-top:10px' }, canvas));

  // 계산 방법 · 원본 경고
  const warns = data.warnings || [];
  const foot = card('계산 방법 · 자료',
    el('p', { class: 'note' }, `점유율 = 회사 매출 ÷ ${n}개사 매출 합. 그 밖의 숫자는 엑셀 값 그대로입니다. 매출은 백만원, ADR은 천원입니다.`),
    el('p', { class: 'note' }, `자료: ${data.year}년 ${data.baseMonth}월 기준${meta && meta.uploadedAt ? ` · ${meta.uploadedAt} 올림` : ''}${meta && meta.uploadedBy ? ` (${meta.uploadedBy})` : ''}`),
    warns.length
      ? el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => { view.showWarn = !view.showWarn; rerender(); } }, `원본 경고 ${warns.length}건 ${view.showWarn ? '접기' : '보기'}`))
      : null,
    view.showWarn && warns.length
      ? el('ul', { class: 'warn-list' }, warns.map((w) => el('li', {}, w.text, w.details ? el('ul', {}, w.details.map((x) => el('li', { class: 'sub' }, x))) : null)))
      : null);

  if (summary) summary.id = 'sec-summary';
  table.id = 'sec-table';
  chartCard.id = 'sec-chart';
  foot.id = 'sec-foot';
  // 빈 자리(null)는 빼고 붙인다 — DOM append는 null을 글자 "null"로 찍는다
  main.append(...[header, kpis, summary, table, analysis, chartCard, foot].filter(Boolean));
  drawChart(canvas, data, own);
  // 뉴스는 따로 받아서 표와 요약에 붙인다(실적 화면을 먼저 보여 줌)
  loadNews().then((res) => fillNews(res, segT.rows)).catch(() => fillNews(null, segT.rows));
}

const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);

function fillNews(res, totalRows) {
  const table = document.getElementById('company-table');
  if (!table) return; // 그새 다른 화면으로 이동
  const items = res && res.ok ? relevantItems(res.items, res.keywords) : null;
  const tracked = res && res.ok ? res.companies : [];
  for (const span of table.querySelectorAll('span.news-cell')) {
    const co = span.dataset.co;
    clear(span);
    if (!items || span.dataset.own || !tracked.includes(co)) continue;
    const list = recentFor(items, co);
    if (!list.length) continue;
    const top = pickTop(list);
    span.append(el('button', {
      type: 'button', class: 'news-link', title: top ? `최근 7일 기사 ${list.length}건 · 「${top.title}」` : '',
      onclick: (ev) => { ev.stopPropagation(); openNewsFor(co); },
    }, `뉴스 ${list.length} ›`));
  }
  const ul = document.getElementById('summary');
  if (!ul || !items) return;
  const s = spotlight(totalRows, items);
  if (!s) return;
  ul.append(el('li', { class: 'summary-news' },
    `뉴스: ${s.row.short}(매출 ${s.row.rev.delta.text}, 증감률 ${s.rank}위) — `,
    el('button', { type: 'button', class: 'news-link', onclick: () => openNewsFor(s.row.short) }, `「${cut(s.top.title, 38)}」`),
    s.count > 1 ? ` 외 ${s.count - 1}건` : ''));
}

function fmtY(v) {
  if (v == null) return '-';
  if (view.metric === 'occ') return `${fmtDec(v, 1)}%`;
  if (view.metric === 'rev') return fmtDec(v, 0);
  return fmtDec(v, 1);
}

function drawChart(canvas, data, own) {
  if (!window.Chart) {
    canvas.parentElement.replaceWith(msg('warn', '그래프 도구를 불러오지 못했습니다. 새로고침해 보세요.'));
    return;
  }
  const cs = getComputedStyle(document.documentElement);
  const color = (name) => cs.getPropertyValue(name).trim();
  const colors = companyColors(data, own);
  const tick = color('--ink-muted');
  const grid = color('--rule');
  const c = buildChart(data, view.metric, view.segment, own);
  window.Chart.defaults.font.family = "'Pretendard Variable', Pretendard, 'Noto Sans KR', sans-serif";
  window.Chart.defaults.font.size = 12.5;
  const datasets = c.series.map((s) => ({
    label: s.short,
    data: s.values,
    borderColor: colors[s.id],
    backgroundColor: colors[s.id],
    borderWidth: 2,
    pointRadius: 2,
    pointHoverRadius: 5,
    tension: 0,
    _id: s.id, _own: s.isOwn, _color: colors[s.id],
  }));
  chart = new window.Chart(canvas, {
    type: 'line',
    data: { labels: c.labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: color('--bg-card'),
          borderColor: color('--gold'),
          borderWidth: 1,
          titleColor: color('--gold-bright'),
          bodyColor: color('--ink-soft'),
          itemSort: (a, b) => (b.parsed.y ?? -Infinity) - (a.parsed.y ?? -Infinity),
          callbacks: { label: (x) => ` ${x.dataset.label}: ${fmtY(x.parsed.y)}` },
        },
      },
      scales: {
        x: { ticks: { color: tick }, grid: { color: grid } },
        y: { ticks: { color: tick, callback: (v) => fmtY(v) }, grid: { color: grid } },
      },
      // 선을 눌러도 그 회사만 진하게
      onClick: (evt) => {
        const hit = chart.getElementsAtEventForMode(evt, 'nearest', { intersect: false }, true)[0];
        if (!hit) return;
        const ds = chart.data.datasets[hit.datasetIndex];
        if (ds._own) return;
        view.focus = view.focus === ds._id ? null : ds._id;
        applyFocus();
      },
    },
  });
  applyFocus();
}

const hexA = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };

// 소노·고른 회사 = 진하게·굵게, 나머지 = 연하게·가늘게
function applyFocus() {
  if (!chart) return;
  for (const ds of chart.data.datasets) {
    const strong = ds._own || ds._id === view.focus;
    ds.borderColor = strong ? ds._color : hexA(ds._color, 0.22);
    ds.backgroundColor = ds.borderColor;
    ds.borderWidth = ds._own ? 3.5 : strong ? 3 : 1.5;
    ds.pointRadius = strong ? 3.5 : 0;
    ds.order = ds._own ? 0 : strong ? 1 : 2;
  }
  chart.update('none');
  for (const b of document.querySelectorAll('.chart-legend .legend-item')) {
    b.classList.toggle('faded', !(b.dataset.own === '1' || b.dataset.id === view.focus));
    b.classList.toggle('on', b.dataset.id === view.focus);
  }
}

const escS = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const yo = (c, p) => (c != null && p ? c / p - 1 : null);

// 그림 위 결론 한 줄(우리 회사 기준). 표와 같은 규칙: 반올림해 0.0이면 화살표 없음
function takeaways(r) {
  if (!r) return {};
  const pct = (v) => { const t = fmtDec(Math.abs(v) * 100, 1); return t === '0.0' ? '0.0%' : `${v > 0 ? '▲' : '▼'}${t}%`; };
  const pp = (v) => { const t = fmtDec(Math.abs(v), 1); return t === '0.0' ? '0.0%p' : `${v > 0 ? '▲' : '▼'}${t}%p`; };
  const out = {};
  const dAdr = yo(r.raw.adr.cur, r.raw.adr.prev);
  const dOcc = r.raw.occ.cur != null && r.raw.occ.prev != null ? (r.raw.occ.cur - r.raw.occ.prev) * 100 : null;
  if (dAdr != null && dOcc != null) {
    const a = dAdr >= 0; const o = dOcc >= 0;
    const what = a && o ? '가격과 점유가 모두 올랐습니다' : a ? '가격은 올렸고 점유는 줄었습니다' : o ? '가격을 낮추고 점유를 늘렸습니다' : '가격과 점유가 모두 내려갔습니다';
    out.pos = `${r.short}: ${what} — ADR ${pct(dAdr)} · Occ ${pp(dOcc)}`;
  }
  const dRn = yo(r.raw.rn.cur, r.raw.rn.prev);
  const dRev = yo(r.raw.rev.cur, r.raw.rev.prev);
  if (dRn != null && dAdr != null && dRev != null) {
    const why = Math.abs(dRn) >= Math.abs(dAdr) ? `객실수 ${dRn >= 0 ? '증가' : '감소'}` : `ADR ${dAdr >= 0 ? '상승' : '하락'}`;
    out.rev = `${r.short} 매출 ${pct(dRev)} — 주로 ${why} 때문 (객실수 ${pct(dRn)} · ADR ${pct(dAdr)})`;
  }
  return out;
}

// 카드 폭에 맞춰 그림을 그린다(배율 1 — 글자 크기 그대로). 폭이 바뀌면 다시 그림
function fitSvg(box, draw) {
  let last = 0;
  const run = () => {
    const w = Math.floor(box.clientWidth);
    if (w < 120 || Math.abs(w - last) < 4) return;
    last = w;
    box.innerHTML = draw(w);
  };
  const ro = new ResizeObserver(run);
  ro.observe(box);
  observers.push(ro);
}

// 가격(ADR, 가로) × 점유(Occ, 세로): 전년 → 올해 화살표
function positionMap(rows, colors) {
  const box = el('div', { class: 'chart-svg' });
  const pts = rows.map((r) => ({ r, x0: r.raw.adr.prev / 1000, y0: r.raw.occ.prev * 100, x1: r.raw.adr.cur / 1000, y1: r.raw.occ.cur * 100 }))
    .filter((p) => [p.x0, p.y0, p.x1, p.y1].every((v) => Number.isFinite(v) && v > 0));
  if (!pts.length) { box.append(el('p', { class: 'note' }, '비교할 값이 없습니다.')); return box; }
  fitSvg(box, (W) => positionSvg(pts, colors, W));
  return box;
}

function positionSvg(pts, colors, W) {
  const H = Math.round(Math.max(300, Math.min(420, W * 0.62))); const pad = 50;
  const xs = pts.flatMap((p) => [p.x0, p.x1]); const ys = pts.flatMap((p) => [p.y0, p.y1]);
  const xl = Math.min(...xs); const xh = Math.max(...xs); const yl = Math.min(...ys); const yh = Math.max(...ys);
  const px = (xh - xl) * 0.12 || 10; const py = (yh - yl) * 0.12 || 5;
  const X = (v) => pad + ((v - (xl - px)) / ((xh + px) - (xl - px))) * (W - 2 * pad);
  const Y = (v) => H - pad - ((v - (yl - py)) / ((yh + py) - (yl - py))) * (H - 2 * pad);
  const mx = pts.reduce((a, p) => a + p.x1, 0) / pts.length; const my = pts.reduce((a, p) => a + p.y1, 0) / pts.length;
  let m = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="가격·점유 이동"><defs>`;
  pts.forEach((p, i) => { m += `<marker id="ah${i}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${colors[p.r.id]}"/></marker>`; });
  m += '</defs>';
  m += `<line x1="${X(mx)}" y1="${pad - 10}" x2="${X(mx)}" y2="${H - pad}" stroke="var(--ink-muted)" stroke-dasharray="3 3"/>`;
  m += `<line x1="${pad}" y1="${Y(my)}" x2="${W - pad + 10}" y2="${Y(my)}" stroke="var(--ink-muted)" stroke-dasharray="3 3"/>`;
  m += `<text x="${W - pad}" y="${pad - 16}" text-anchor="end" class="qd">높은 가격 · 높은 점유</text>`;
  m += `<text x="${pad}" y="${H - pad + 30}" class="qd">낮은 가격 · 낮은 점유</text>`;
  m += `<text x="${W / 2}" y="${H - 8}" text-anchor="middle" class="ax">ADR(천원) →</text>`;
  m += `<text x="14" y="${H / 2}" text-anchor="middle" class="ax" transform="rotate(-90 14 ${H / 2})">Occ(%) →</text>`;
  pts.forEach((p, i) => {
    const c = colors[p.r.id]; const own = p.r.isOwn;
    m += `<line x1="${X(p.x0)}" y1="${Y(p.y0)}" x2="${X(p.x1)}" y2="${Y(p.y1)}" stroke="${c}" stroke-width="${own ? 3 : 2}" marker-end="url(#ah${i})" opacity="${own ? 1 : 0.85}"/>`;
    m += `<circle cx="${X(p.x0)}" cy="${Y(p.y0)}" r="4" fill="#fff" stroke="${c}" stroke-width="2"/>`;
    m += `<circle cx="${X(p.x1)}" cy="${Y(p.y1)}" r="${own ? 7 : 5.5}" fill="${c}" stroke="#fff" stroke-width="2"/>`;
    m += `<text x="${X(p.x1) + 9}" y="${Y(p.y1) - 7}" class="${own ? 'pt on' : 'pt'}">${escS(p.r.short)}</text>`;
  });
  return `${m}</svg>`;
}

// 매출 증감 원인: 객실수 효과·ADR 효과 막대 + 실제 매출 증감 눈금.
// 화면 요소로 그려 폭에 맞춰 늘고 줄며 글자 크기는 그대로(휴대폰에선 숫자가 막대 아래로 내려감)
function decompBars(rows, colors) {
  const box = el('div', { class: 'dbars' });
  const list = rows.map((r) => ({ r, rn: yo(r.raw.rn.cur, r.raw.rn.prev), adr: yo(r.raw.adr.cur, r.raw.adr.prev), rev: yo(r.raw.rev.cur, r.raw.rev.prev) }))
    .filter((x) => x.rn != null && x.adr != null && x.rev != null).sort((a, b) => b.rev - a.rev);
  if (!list.length) { box.append(el('p', { class: 'note' }, '비교할 값이 없습니다.')); return box; }
  const lim = Math.max(0.05, ...list.flatMap((x) => [Math.abs(x.rn), Math.abs(x.adr), Math.abs(x.rev)])) * 1.1;
  const at = (v) => ((v + lim) / (2 * lim)) * 100; // 0 = 가운데(50%)
  const pc = (v) => { const t = fmtDec(Math.abs(v) * 100, 1); return t === '0.0' ? '0.0%' : `${v > 0 ? '▲' : '▼'}${t}%`; };
  const dir = (v) => { const t = fmtDec(Math.abs(v) * 100, 1); return t === '0.0' ? 'zero' : v > 0 ? 'up' : 'down'; };
  const bar = (v, cls) => el('i', { class: `db-bar ${cls}`, style: `left:${Math.min(at(0), at(v)).toFixed(2)}%;width:${Math.abs(at(v) - at(0)).toFixed(2)}%` });
  box.append(el('div', { class: 'db-row db-axis' }, el('span', {}),
    el('div', { class: 'db-track' }, el('span', { class: 'db-lab l' }, '◀ 줄어듦'), el('span', { class: 'db-lab r' }, '늘어남 ▶')), el('span', {})));
  for (const x of list) {
    box.append(el('div', { class: `db-row${x.r.isOwn ? ' own' : ''}` },
      el('span', { class: 'db-name' }, x.r.short),
      el('div', { class: 'db-track' }, el('i', { class: 'db-zero' }), bar(x.rn, 'rn'), bar(x.adr, 'adr'), el('i', { class: 'db-rev', style: `left:${at(x.rev).toFixed(2)}%` })),
      el('span', { class: 'db-val' },
        el('b', { class: dir(x.rev) }, `매출 ${pc(x.rev)}`),
        el('small', {}, `객실 ${pc(x.rn)} · ADR ${pc(x.adr)}`))));
  }
  box.append(el('div', { class: 'chart-legend', style: 'margin-top:8px' },
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#6aa6e8' }), '객실수 효과'),
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#e0a050' }), 'ADR 효과'),
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#0e2a4f' }), '실제 매출 증감')));
  return box;
}
