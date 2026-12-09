// 회사별 실적(첫 화면): 핵심 요약 3줄 · 표 · 월별 추이
import { el, clear, msg } from '../dom.js';
import { buildCompanyModel, buildChart, periodList, periodLabel, SEGMENTS, mainEntities } from '../company-model.js';
import { fmtDec } from '../format.js';

const view = { period: null, segment: 'total', metric: 'occ', open: new Set(), showWarn: false };
let chart = null;

function chip(label, on, onClick, attrs = {}) {
  return el('button', { type: 'button', class: on ? 'chip on' : 'chip', 'aria-pressed': on ? 'true' : 'false', onclick: onClick, ...attrs }, label);
}

function valueCell(c) {
  return el('td', {}, c.value, el('span', { class: `d ${c.delta.dir || ''}` }, c.delta.text));
}

export function renderCompany(main, ctx) {
  const { data, settings, meta } = ctx.state;
  if (chart) { chart.destroy(); chart = null; }
  clear(main);
  if (!data) {
    main.append(el('div', { class: 'card' }, el('h2', {}, '아직 올린 실적이 없습니다'),
      ctx.canUpload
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

  // 1) 핵심 요약
  const summary = el('div', { class: 'card' }, el('h2', {}, `${label} 핵심 요약`));
  if (model.summary.length) summary.append(el('ul', { class: 'summary', id: 'summary' }, model.summary.map((s) => el('li', {}, s))));
  else summary.append(msg('warn', ctx.canUpload ? '우리 회사를 아직 고르지 않았습니다. 엑셀 올리기 화면에서 고를 수 있습니다.' : '우리 회사가 아직 정해지지 않았습니다.'));

  // 2) 고르기
  const controls = el('div', { class: 'card' },
    el('div', { class: 'chips', role: 'group', 'aria-label': '기간' },
      periodList(data).map((p) => chip(p.label, view.period === p.key, () => { view.period = p.key; rerender(); }))),
    el('div', { class: 'chips', role: 'group', 'aria-label': '회원 구분' },
      Object.entries(SEGMENTS).map(([k, s]) => chip(s.label, view.segment === k, () => { view.segment = k; rerender(); }))));

  // 3) 표
  const occHead = view.segment === 'total' ? 'Occ' : 'Occ(전체)';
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
    el('td', {}, `${opened ? '▾' : '▸'} ${r.short}`),
    valueCell(r.occ), valueCell(r.rn), valueCell(r.rev), valueCell(r.adr), valueCell(r.share)));
    if (opened) {
      for (const [nm, mdl] of [['회원', segM], ['비회원', segN], ['합계', segT]]) {
        const x = mdl.rows.find((y) => y.id === r.id);
        body.push(el('tr', { class: 'detail' }, el('td', {}, `　${nm}`), el('td', {}, ''), valueCell(x.rn), valueCell(x.rev), valueCell(x.adr), valueCell(x.share)));
      }
    }
  }
  const table = el('div', { class: 'card' },
    el('div', { class: 'table-wrap' },
      el('table', { class: 'data', id: 'company-table' },
        el('thead', {}, el('tr', {}, el('th', {}, '회사'), el('th', {}, occHead), el('th', {}, '객실수(실)'), el('th', {}, '매출(백만원)'), el('th', {}, 'ADR(천원)'), el('th', {}, '매출 점유율'))),
        el('tbody', {}, body))),
    el('p', { class: 'note' }, `아래 작은 글자는 전년 같은 기간 대비(▲오름 ▼내림). 회사 줄을 누르면 회원/비회원으로 나눠 봅니다.`));

  // 4) 월별 추이
  const canvas = el('canvas', { id: 'trend-chart', 'aria-label': '월별 추이 그래프', role: 'img' });
  const ownShort = model.rows.find((r) => r.isOwn)?.short;
  const legend = el('div', { class: 'legend' },
    ownShort ? el('span', {}, el('i', { style: 'background:var(--accent)' }), ownShort) : null,
    el('span', {}, el('i', { style: 'background:var(--other-line)' }), ownShort ? `다른 ${n - 1}개사` : `${n}개사`));
  const chartCard = el('div', { class: 'card' },
    el('h2', {}, `월별 추이 (${data.year}년, ${SEGMENTS[view.segment].label})`),
    el('div', { class: 'chips', role: 'group', 'aria-label': '그래프 지표' },
      [['occ', 'Occ'], ['rev', '매출'], ['adr', 'ADR']].map(([k, t]) => chip(t, view.metric === k, () => { view.metric = k; rerender(); }))),
    legend,
    el('div', { class: 'chart-box' }, canvas));

  // 5) 계산 방법 · 원본 경고
  const warns = data.warnings || [];
  const warnBtn = warns.length
    ? el('button', { type: 'button', class: 'btn', onclick: () => { view.showWarn = !view.showWarn; rerender(); } }, `원본 경고 ${warns.length}건 ${view.showWarn ? '접기' : '보기'}`)
    : null;
  const foot = el('div', { class: 'card' },
    el('p', { class: 'note' }, `계산: 점유율 = 회사 매출 ÷ ${n}개사 매출 합. 그 밖의 숫자는 엑셀 값 그대로입니다. 매출은 백만원, ADR은 천원입니다.`),
    el('p', { class: 'note' }, `자료: ${data.year}년 ${data.baseMonth}월 기준${meta && meta.uploadedAt ? ` · ${meta.uploadedAt} 올림` : ''}${meta && meta.uploadedBy ? ` (${meta.uploadedBy})` : ''}`),
    warnBtn,
    view.showWarn && warns.length
      ? el('ul', { class: 'warn-list' }, warns.map((w) => el('li', {}, w.text, w.details ? el('ul', {}, w.details.map((x) => el('li', { class: 'sub' }, x))) : null)))
      : null);

  main.append(summary, controls, table, chartCard, foot);
  drawChart(canvas, data, own);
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
  const accent = color('--accent');
  const other = color('--other-line');
  const text2 = color('--text-2');
  const line = color('--line');
  const c = buildChart(data, view.metric, view.segment, own);
  const datasets = c.series.map((s) => ({
    label: s.short,
    data: s.values,
    borderColor: s.isOwn ? accent : other,
    backgroundColor: s.isOwn ? accent : other,
    borderWidth: s.isOwn ? 3 : 1.5,
    pointRadius: s.isOwn ? 3 : 0,
    pointHoverRadius: 5,
    tension: 0,
    order: s.isOwn ? 0 : 1,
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
          itemSort: (a, b) => (b.parsed.y ?? -Infinity) - (a.parsed.y ?? -Infinity),
          callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${fmtY(ctx.parsed.y)}` },
        },
      },
      scales: {
        x: { ticks: { color: text2 }, grid: { color: line } },
        y: { ticks: { color: text2, callback: (v) => fmtY(v) }, grid: { color: line } },
      },
    },
  });
}
