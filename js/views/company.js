// 회사별 실적(첫 화면): KPI 카드 5장 · 핵심 요약 · 비교 표 · 월별 추이 — GS 실적 리포트 구성
import { el, clear, msg, card, headRight, pageHeader } from '../dom.js';
import { buildCompanyModel, buildChart, periodList, periodLabel, SEGMENTS, mainEntities } from '../company-model.js';
import { fmtDec } from '../format.js';
import { loadNews, openNewsFor } from './news.js';
import { recentFor, pickTop, spotlight, relevantItems } from '../news-model.js';

const view = { period: null, segment: 'total', metric: 'occ', open: new Set(), showWarn: false, focus: null };
let chart = null;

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
  const slot = ctx.slots.filters;
  const mobileSlot = ctx.slots.mobileFilters;
  const subnav = ctx.slots.subnav;
  if (chart) { chart.destroy(); chart = null; }
  clear(main);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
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

  // 필터: 사이드바(넓은 화면)와 휴대폰 필터 줄에 같은 칩을 그린다
  const periodChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '기간' },
    periodList(data).map((p) => chip(p.key === 'cum' ? '누계' : p.label, view.period === p.key, () => { view.period = p.key; rerender(); })));
  const segChips = () => el('div', { class: 'chips', role: 'group', 'aria-label': '회원 구분' },
    Object.entries(SEGMENTS).map(([k, s]) => chip(s.label, view.segment === k, () => { view.segment = k; rerender(); })));
  if (slot) {
    slot.append(
      el('div', {}, el('div', { class: 'side-label' }, '기간'), periodChips()),
      el('div', { class: 'side-divider' }),
      el('div', {}, el('div', { class: 'side-label' }, '회원 구분'), segChips()));
  }
  if (mobileSlot) {
    mobileSlot.append(el('span', { class: 'side-label' }, '기간'), periodChips(), el('span', { class: 'side-label' }, '구분'), segChips());
  }
  // 사이드바 섹션 이동
  if (subnav) {
    for (const [id, t] of [...(SHOW_SUMMARY ? [['sec-summary', '핵심 요약']] : []), ['sec-table', `${mainEntities(data).length}개사 비교`], ['sec-analysis', '가격·점유 이동 · 매출 원인'], ['sec-chart', '월별 추이'], ['sec-foot', '계산 방법 · 자료']]) {
      subnav.append(el('button', { type: 'button', onclick: () => { const t2 = document.getElementById(id); if (t2) t2.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, t));
    }
  }

  // 제목줄
  const header = pageHeader('회사별 실적', `${n} COMPANIES · ${label}`,
    el('div', { class: 'base-date-tag' }, '기준 ', el('strong', {}, `${data.year}.${String(data.baseMonth).padStart(2, '0')}`), segLabel !== '합계' ? ` · ${segLabel}` : ''));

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
  const analysis = el('div', { class: 'grid2 charts', id: 'sec-analysis' },
    card(`가격·점유 이동 · ${label} · ${segLabel}`, positionMap(model.rows, colorsA),
      el('p', { class: 'note' }, '빈 점 = 전년 같은 기간, 찬 점 = 올해. 화살표가 오른쪽이면 ADR이 오름, 위쪽이면 Occ가 오름. 점선 = 8개사 올해 평균.')),
    card(`매출 증감 원인 · ${label} · ${segLabel}`, decompBars(model.rows, colorsA),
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
  window.Chart.defaults.font.family = "'JetBrains Mono', 'Pretendard Variable', monospace";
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

// 가격(ADR, 가로) × 점유(Occ, 세로): 전년 → 올해 화살표
function positionMap(rows, colors) {
  const box = el('div', { class: 'chart-svg' });
  const pts = rows.map((r) => ({ r, x0: r.raw.adr.prev / 1000, y0: r.raw.occ.prev * 100, x1: r.raw.adr.cur / 1000, y1: r.raw.occ.cur * 100 }))
    .filter((p) => [p.x0, p.y0, p.x1, p.y1].every((v) => Number.isFinite(v) && v > 0));
  if (!pts.length) { box.append(el('p', { class: 'note' }, '비교할 값이 없습니다.')); return box; }
  const W = 560; const H = 400; const pad = 50;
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
  box.innerHTML = `${m}</svg>`;
  return box;
}

// 매출 증감 원인: 객실수 효과·ADR 효과 막대 + 실제 매출 증감 눈금
function decompBars(rows, colors) {
  const box = el('div', { class: 'chart-svg' });
  const list = rows.map((r) => ({ r, rn: yo(r.raw.rn.cur, r.raw.rn.prev), adr: yo(r.raw.adr.cur, r.raw.adr.prev), rev: yo(r.raw.rev.cur, r.raw.rev.prev) }))
    .filter((x) => x.rn != null && x.adr != null && x.rev != null).sort((a, b) => b.rev - a.rev);
  if (!list.length) { box.append(el('p', { class: 'note' }, '비교할 값이 없습니다.')); return box; }
  const W = 600; const rowH = 44; const top = 26; const left = 70; const right = 190; // 오른쪽 글자(객실·ADR 증감)가 안 잘리게
  const H = top + list.length * rowH + 8;
  const lim = Math.max(0.05, ...list.flatMap((x) => [Math.abs(x.rn), Math.abs(x.adr), Math.abs(x.rev)])) * 1.1;
  const X = (v) => left + ((v + lim) / (2 * lim)) * (W - left - right);
  // 표와 같은 규칙: 반올림한 값이 0.0이면 화살표 없음
  const pc = (v) => { const t = fmtDec(Math.abs(v) * 100, 1); return t === '0.0' ? '0.0%' : `${v > 0 ? '▲' : '▼'}${t}%`; };
  let m = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="매출 증감 원인">`;
  m += `<line x1="${X(0)}" y1="${top - 12}" x2="${X(0)}" y2="${H - 4}" stroke="var(--ink-muted)"/>`;
  m += `<text x="${X(-lim / 2)}" y="${top - 14}" text-anchor="middle" class="ax">◀ 줄어듦</text><text x="${X(lim / 2)}" y="${top - 14}" text-anchor="middle" class="ax">늘어남 ▶</text>`;
  list.forEach((x, i) => {
    const y = top + i * rowH;
    const own = x.r.isOwn;
    m += `<text x="${left - 10}" y="${y + 22}" text-anchor="end" class="${own ? 'lb own' : 'lb'}">${escS(x.r.short)}</text>`;
    const bar = (v, yy, fill) => { const a = X(Math.min(0, v)); const b = X(Math.max(0, v)); return `<rect x="${a}" y="${yy}" width="${Math.max(1.5, b - a)}" height="11" rx="2" fill="${fill}"/>`; };
    m += bar(x.rn, y + 6, '#6aa6e8');
    m += bar(x.adr, y + 20, '#e0a050');
    m += `<line x1="${X(x.rev)}" y1="${y + 2}" x2="${X(x.rev)}" y2="${y + 35}" stroke="#0e2a4f" stroke-width="3"/>`;
    m += `<text x="${W - right + 8}" y="${y + 16}" class="sm">매출 ${pc(x.rev)}</text>`;
    m += `<text x="${W - right + 8}" y="${y + 31}" class="sm">객실 ${pc(x.rn)} · ADR ${pc(x.adr)}</text>`;
  });
  m += '</svg>';
  box.innerHTML = m;
  box.append(el('div', { class: 'chart-legend', style: 'margin-top:6px' },
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#6aa6e8' }), '객실수 효과'),
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#e0a050' }), 'ADR 효과'),
    el('span', {}, el('i', { class: 'legend-dot', style: 'background:#0e2a4f' }), '실제 매출 증감')));
  return box;
}
