// 비회원(공개 판매가) 날짜별: 한 줄 해석 → 권역 × 날짜 가격 지수표 → 권역 날짜 그래프 → 호텔별 표
import { el, clear, card } from '../dom.js';
import { fmtInt, fmtDec } from '../format.js';
import { marketSummary, hotelTable, dowOf, isWeekend } from '../ota-model.js';
import { byPropertyOrder, missingPlaces, PROPERTY_ORDER } from '../property-order.js';

const view = { market: null };
let chart = null;
const i0 = (x) => (x == null ? '-' : fmtDec(x, 0));
const pct = (x) => (x == null ? '-' : `${x >= 0 ? '+' : ''}${fmtDec(x, 0)}%`);
const won = (x) => (x == null ? '-' : fmtInt(Math.round(x)));
const md = (iso) => `${iso.slice(5, 7)}.${iso.slice(8, 10)}`;
// 가격 지수 색: 100보다 비싸면 주황, 싸면 파랑(회원가 지수표와 같은 규칙)
function idxColor(v) {
  if (v == null) return 'transparent';
  const t = Math.min(1, Math.abs(v - 100) / 60);
  return v >= 100 ? `rgba(217,130,43,${0.06 + t * 0.55})` : `rgba(31,95,174,${0.06 + t * 0.5})`;
}

export function renderOta(box, ctx) {
  const { filters: slot, mobileFilters: mobileSlot, subnav } = ctx.slots;
  clear(box);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
  if (chart) { chart.destroy(); chart = null; }
  const data = ctx.state.ota;
  const head = el('div', { class: 'sec-head', id: 'ota-top' }, el('i', { class: 'bar' }), el('h3', {}, '비회원 판매가 · 날짜별'),
    el('span', { class: 'en' }, data ? `OTA 최저 판매가 · 체크인 ${md(data.dates[0])}~${md(data.dates[data.dates.length - 1])} · ${data.period} 수집` : 'OTA 최저 판매가'));
  if (!data) {
    box.append(head, card('자료 없음', el('p', {}, '비회원 판매가 자료(OTA 가격 수집)를 아직 올리지 않았습니다.')));
    return;
  }
  const dates = data.dates;
  // 권역(우리 사업장 기준)은 GS 실적 리포트 순서로
  const sums = byPropertyOrder(data.markets, (mk) => mk.market).map((mk) => marketSummary(mk, dates));
  if (!view.market || !sums.some((s) => s.market === view.market)) view.market = (sums.find((s) => s.idx != null) || sums[0]).market;
  const rerender = () => renderOta(box, ctx);

  const chip = (label, on, fn) => el('button', { type: 'button', class: on ? 'chip on' : 'chip', onclick: fn }, label);
  const marketChips = () => el('div', { class: 'chips' }, sums.map((s) => chip(s.market, view.market === s.market, () => { view.market = s.market; rerender(); })));
  if (slot) slot.append(el('div', {}, el('div', { class: 'side-label' }, '권역(비회원)'), marketChips()));
  if (mobileSlot) mobileSlot.append(el('span', { class: 'side-label' }, '권역'), marketChips());
  if (subnav) {
    for (const [id, t] of [['ota-top', '비회원 날짜별 지수'], ['ota-market', '권역 날짜 그래프'], ['ota-hotels', '호텔별 판매가']]) {
      subnav.append(el('button', { type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t));
    }
  }

  // 한 줄 해석
  const valid = sums.filter((s) => s.idx != null).sort((a, b) => b.idx - a.idx);
  const pricier = valid.filter((s) => s.idx >= 100);
  const wePrem = (we, wd) => (we && wd ? (we / wd - 1) * 100 : null);
  const avg = (xs) => { const v = xs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const ownPrem = avg(valid.map((s) => wePrem(s.ownWe, s.ownWd)));
  const compPrem = avg(valid.map((s) => wePrem(s.compWe, s.compWd)));
  let peak = null;
  for (const s of valid) for (const d of s.days) if (d.idx != null && (!peak || d.idx > peak.idx)) peak = { ...d, market: s.market };
  // 가격 수집에 없는 우리 사업장: 자료에 적힌 이름, 없으면(예전 자료) 권역이 없는 GS 지명(서귀포는 제주 권역에 포함)
  const missing = Array.isArray(data.missing) && data.missing.length
    ? data.missing
    : missingPlaces(data.markets.map((m) => m.market), PROPERTY_ORDER.filter((k) => k !== '서귀포'));
  const lines = [
    missing.length ? `가격 수집에 없는 우리 사업장 ${missing.length}곳: ${missing.join(' · ')} — 아래 표에 안 나옵니다` : null,
    valid.length ? `체크인 ${dates.length}일 평균, 권역 ${valid.length}곳 중 소노가 경쟁 중간값보다 비싼 곳 ${pricier.length}곳 — 가장 비싼 ${valid[0].market} ${pct(valid[0].idx - 100)}, 가장 싼 ${valid[valid.length - 1].market} ${pct(valid[valid.length - 1].idx - 100)}` : null,
    ownPrem != null && compPrem != null ? `주말(금·토) 할증: 소노 평균 ${pct(ownPrem)} · 경쟁 ${pct(compPrem)} — ${ownPrem > compPrem ? '소노가 주말에 더 크게 올림' : '경쟁사가 주말에 더 크게 올림'}` : null,
    peak ? `차이가 가장 큰 날: ${md(peak.date)}(${dowOf(peak.date)}) ${peak.market} 지수 ${i0(peak.idx)} (소노 ${won(peak.own)}원 · 경쟁 중간 ${won(peak.compMed)}원)` : null,
  ].filter(Boolean);

  // 권역 × 날짜 가격 지수표
  const heat = card('권역 × 날짜 가격 지수',
    el('div', { class: 'table-wrap' }, el('table', { class: 'data heat ota-heat' },
      el('thead', {}, el('tr', {}, el('th', {}, '권역'), dates.map((d) => el('th', { class: isWeekend(d) ? 'we' : '' }, md(d), el('span', { class: 'dw' }, dowOf(d)))), el('th', {}, '평균'))),
      el('tbody', {}, sums.map((s) => el('tr', { class: `clickable${s.market === view.market ? ' sel-row' : ''}`, onclick: () => { view.market = s.market; rerender(); setTimeout(() => document.getElementById('ota-market')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); } },
        el('td', {}, s.market, el('span', { class: 'rg' }, s.region)),
        s.days.map((d) => el('td', { style: `background:${idxColor(d.idx)}`, title: d.idx == null ? '' : `소노 ${won(d.own)} · 경쟁 중간 ${won(d.compMed)} (${d.compN}곳) · 비싼 순 ${d.rank}/${d.of}` }, i0(d.idx))),
        el('td', { class: 'avg-cell' }, i0(s.idx))))))),
    el('p', { class: 'note' }, '지수 = 소노 판매가(여러 곳이면 중간값) ÷ 경쟁 호텔 판매가 중간값 × 100. 주황 = 소노가 비쌈, 파랑 = 쌈. 줄을 누르면 아래 그래프가 바뀝니다. 칸에 마우스를 올리면 금액이 보입니다.'));

  // 권역 날짜 그래프
  const mk = data.markets.find((x) => x.market === view.market);
  const sm = sums.find((s) => s.market === view.market);
  const canvas = el('canvas', { 'aria-label': `${view.market} 날짜별 판매가`, role: 'img' });
  const graph = card(`${view.market} · 날짜별 판매가 (원)`, el('div', { class: 'chart-box' }, canvas),
    el('p', { class: 'note' }, `파란 선 = 소노 호텔, 회색 점선 = 경쟁 ${sm.compN}곳 중간값, 회색 띠 = 경쟁 최저~최고. 주말(금·토) 기준 소노 ${won(sm.ownWe)}원 · 경쟁 중간 ${won(sm.compWe)}원.`));
  graph.id = 'ota-market';

  // 호텔별 표
  const ht = hotelTable(mk, dates);
  const hotels = card(`${view.market} · 호텔별 판매가 (체크인 ${dates.length}일 평균, 원)`,
    el('div', { class: 'table-wrap' }, el('table', { class: 'data', id: 'ota-hotels-table' },
      el('thead', {}, el('tr', {}, el('th', {}, '호텔'), el('th', {}, '평균'), el('th', {}, '주중(일~목)'), el('th', {}, '주말(금·토)'), el('th', {}, '주말 할증'), el('th', {}, '소노 대비'))),
      el('tbody', {}, ht.map((h) => el('tr', { class: h.own ? 'own' : '' },
        el('td', {}, h.name), el('td', {}, won(h.avg)), el('td', {}, won(h.wd)), el('td', {}, won(h.we)), el('td', {}, pct(h.premium)), el('td', {}, h.own ? '-' : pct(h.vsOwn))))))),
    el('p', { class: 'note' }, '소노 대비 = (호텔 평균 ÷ 소노 평균 − 1). 가격 = 체크인 날짜별 모든 OTA·객실 중 최저 판매가(부가세 포함).'));
  hotels.id = 'ota-hotels';

  box.append(head, el('ul', { class: 'summary insight' }, lines.map((t) => el('li', {}, t))), heat, graph, hotels);
  drawMarket(canvas, mk, dates, sm);
}

function drawMarket(canvas, mk, dates, sm) {
  if (!window.Chart) return;
  const labels = dates.map((d) => `${md(d)}(${dowOf(d)})`);
  const blues = ['#0b4f9c', '#2f7fd8', '#6aa6e8', '#173a6b'];
  const own = mk.hotels.filter((h) => h.own);
  const ds = [
    { label: '경쟁 최고', data: sm.days.map((d) => d.compMax), borderColor: 'rgba(120,135,155,0)', backgroundColor: 'rgba(120,135,155,0.16)', pointRadius: 0, fill: false },
    { label: '경쟁 최저', data: sm.days.map((d) => d.compMin), borderColor: 'rgba(120,135,155,0)', backgroundColor: 'rgba(120,135,155,0.16)', pointRadius: 0, fill: '-1' },
    { label: '경쟁 중간값', data: sm.days.map((d) => d.compMed), borderColor: '#5f6f86', borderDash: [5, 4], borderWidth: 2, pointRadius: 2, fill: false },
    ...own.map((h, i) => ({ label: h.name, data: h.min, borderColor: blues[i % blues.length], backgroundColor: blues[i % blues.length], borderWidth: 3, pointRadius: 3, fill: false, spanGaps: true })),
  ];
  chart = new window.Chart(canvas, {
    type: 'line',
    data: { labels, datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { filter: (it) => it.text !== '경쟁 최고', boxWidth: 12 } },
        tooltip: { callbacks: { label: (x) => ` ${x.dataset.label}: ${x.parsed.y == null ? '-' : `${fmtInt(x.parsed.y)}원`}` } },
      },
      scales: { y: { ticks: { callback: (v) => `${fmtInt(v / 1000)}천` } } },
    },
  });
}
