// 지역 경쟁 지수(시장분석 첫 부분): 한 줄 해석 → 가격·점유 4분면 + 지역별 매출 지수 → 월별 흐름 → 사업장 순위
import { el, clear, card } from '../dom.js';
import { fmtDec, fmtInt } from '../format.js';
import { regionIndex, rgiByMonth, propertyRanking, monthsWithData, quadrant } from '../status-model.js';

const view = { month: null, region: null };
const BLUE = '#1f5fae';
const ORANGE = '#d9822b';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const i0 = (x) => (x == null ? '-' : fmtDec(x, 0));

function svg(markup, cls) {
  const box = el('div', { class: cls });
  box.innerHTML = markup; // 모든 글자는 esc()를 거친다
  return box;
}

// 지역별 매출 지수: 100에서 갈라지는 막대
function rgiBars(rows) {
  const list = rows.filter((r) => r.rgi != null).sort((a, b) => b.rgi - a.rgi);
  const W = 560; const rowH = 34; const top = 26; const left = 78; const right = 150;
  const H = top + list.length * rowH + 10;
  const lo = Math.min(40, ...list.map((r) => r.rgi - 10));
  const hi = Math.max(160, ...list.map((r) => r.rgi + 10));
  const x = (v) => left + ((v - lo) / (hi - lo)) * (W - left - right);
  let m = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="지역별 매출 지수">`;
  m += `<line x1="${x(100)}" y1="${top - 14}" x2="${x(100)}" y2="${H - 6}" stroke="var(--ink-muted)" stroke-dasharray="3 3"/>`;
  m += `<text x="${x(100)}" y="${top - 12}" text-anchor="middle" class="ax">경쟁사 = 100</text>`;
  list.forEach((r, i) => {
    const y = top + i * rowH;
    const a = x(Math.min(100, r.rgi)); const b = x(Math.max(100, r.rgi));
    const c = r.rgi >= 100 ? BLUE : ORANGE;
    m += `<text x="${left - 10}" y="${y + 19}" text-anchor="end" class="lb">${esc(r.region)}${r.comp.n <= 1 ? '*' : ''}</text>`;
    m += `<rect x="${a}" y="${y + 7}" width="${Math.max(2, b - a)}" height="18" rx="3" fill="${c}"/>`;
    m += `<text x="${r.rgi >= 100 ? b + 6 : a - 6}" y="${y + 21}" text-anchor="${r.rgi >= 100 ? 'start' : 'end'}" class="vl" fill="${c}">${i0(r.rgi)}</text>`;
    m += `<text x="${W - right + 40}" y="${y + 20}" class="sm">가격 ${i0(r.ari)} · 점유 ${i0(r.mpi)}</text>`;
  });
  return svg(`${m}</svg>`, 'chart-svg');
}

// 가격(가로) × 점유(세로) 4분면
function quadrantChart(rows, sel) {
  // 비교 사업장이 1곳 이하인 지역은 축을 크게 흔들어 뺀다(아래 문구로 알림)
  const pts = rows.filter((r) => r.ari != null && r.mpi != null && r.comp.n > 1 && r.own.n > 0);
  const W = 520; const H = 380; const pad = 46;
  const xs = pts.map((p) => p.ari); const ys = pts.map((p) => p.mpi);
  const span = (vals) => Math.max(40, ...vals.map((v) => Math.abs(v - 100) + 12));
  const sx = span(xs); const sy = span(ys);
  const x = (v) => pad + ((v - (100 - sx)) / (2 * sx)) * (W - 2 * pad);
  const y = (v) => H - pad - ((v - (100 - sy)) / (2 * sy)) * (H - 2 * pad);
  let m = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="가격·점유 4분면">`;
  // 4분면 바탕(오른쪽 위 = 좋음)
  m += `<rect x="${x(100)}" y="${pad}" width="${W - pad - x(100)}" height="${y(100) - pad}" fill="rgba(31,95,174,0.07)"/>`;
  m += `<rect x="${pad}" y="${y(100)}" width="${x(100) - pad}" height="${H - pad - y(100)}" fill="rgba(217,130,43,0.08)"/>`;
  m += `<line x1="${x(100)}" y1="${pad}" x2="${x(100)}" y2="${H - pad}" stroke="var(--ink-muted)" stroke-dasharray="3 3"/>`;
  m += `<line x1="${pad}" y1="${y(100)}" x2="${W - pad}" y2="${y(100)}" stroke="var(--ink-muted)" stroke-dasharray="3 3"/>`;
  m += `<text x="${W - pad - 4}" y="${pad + 14}" text-anchor="end" class="qd">가격·점유 모두 앞섬</text>`;
  m += `<text x="${W - pad - 4}" y="${H - pad - 8}" text-anchor="end" class="qd">가격 높고 점유 낮음</text>`;
  m += `<text x="${pad + 4}" y="${pad + 14}" class="qd">점유 높고 가격 낮음 → 올릴 여지</text>`;
  m += `<text x="${pad + 4}" y="${H - pad - 8}" class="qd">가격·점유 모두 뒤짐</text>`;
  m += `<text x="${W / 2}" y="${H - 10}" text-anchor="middle" class="ax">가격 지수(ADR) →  100 = 경쟁사</text>`;
  m += `<text x="14" y="${H / 2}" text-anchor="middle" class="ax" transform="rotate(-90 14 ${H / 2})">점유 지수(Occ) →</text>`;
  pts.forEach((p) => {
    const on = p.region === sel;
    const c = p.rgi != null && p.rgi >= 100 ? BLUE : ORANGE;
    m += `<circle cx="${x(p.ari)}" cy="${y(p.mpi)}" r="${on ? 9 : 7}" fill="${c}" stroke="#fff" stroke-width="2"/>`;
    m += `<text x="${x(p.ari) + 11}" y="${y(p.mpi) + 4}" class="${on ? 'pt on' : 'pt'}">${esc(p.region)}</text>`;
  });
  return svg(`${m}</svg>`, 'chart-svg');
}

function heatColor(v) {
  if (v == null) return 'transparent';
  const t = Math.min(1, Math.abs(v - 100) / 50);
  return v >= 100 ? `rgba(31,95,174,${0.08 + t * 0.5})` : `rgba(217,130,43,${0.08 + t * 0.5})`;
}

export function renderRegion(box, ctx) {
  const { filters: slot, mobileFilters: mobileSlot, subnav } = ctx.slots;
  clear(box);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
  const data = ctx.state.status;
  const head = el('div', { class: 'sec-head', id: 'region-index' }, el('i', { class: 'bar' }), el('h3', {}, '지역 경쟁 지수'), el('span', { class: 'en' }, 'MPI · ARI · RGI  |  100 = 경쟁사와 같음'));
  if (!data) {
    box.append(head, card('자료 없음', el('p', {}, ctx.canUpload ? '「엑셀 올리기」에서 동종사 실적 현황 파일(Occ·ADR·Revpar 시트)을 올리면 나옵니다.' : '올리기 담당자가 동종사 실적 현황 파일을 올리면 나옵니다.')));
    return;
  }
  const months = monthsWithData(data);
  if (!view.month || !months.includes(view.month)) view.month = months[months.length - 1];
  const rows = regionIndex(data, view.month);
  if (!view.region || !data.regions.includes(view.region)) view.region = (rows.find((r) => r.rgi != null) || rows[0]).region;
  const rerender = () => renderRegion(box, ctx);

  const chip = (label, on, fn) => el('button', { type: 'button', class: on ? 'chip on' : 'chip', onclick: fn }, label);
  const monthChips = () => el('div', { class: 'chips' }, months.map((m) => chip(`${m}월`, view.month === m, () => { view.month = m; rerender(); })));
  const regionChips = () => el('div', { class: 'chips' }, data.regions.map((g) => chip(g, view.region === g, () => { view.region = g; rerender(); })));
  if (slot) slot.append(el('div', {}, el('div', { class: 'side-label' }, '지수 기준 월'), monthChips()), el('div', {}, el('div', { class: 'side-label' }, '사업장 순위 지역'), regionChips()));
  if (mobileSlot) mobileSlot.append(el('span', { class: 'side-label' }, '월'), monthChips());
  if (subnav) {
    for (const [id, t] of [['region-index', '지역 경쟁 지수'], ['region-rank', '사업장 순위']]) {
      subnav.append(el('button', { type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, t));
    }
  }

  // 한 줄 해석
  const valid = rows.filter((r) => r.rgi != null);
  const up = valid.filter((r) => r.rgi >= 100).sort((a, b) => b.rgi - a.rgi);
  const down = valid.filter((r) => r.rgi < 100).sort((a, b) => a.rgi - b.rgi);
  const hiLo = valid.filter((r) => r.ari >= 100 && r.mpi < 100);
  const loHi = valid.filter((r) => r.ari < 100 && r.mpi >= 100);
  const thin = valid.filter((r) => r.comp.n <= 1 || r.own.n === 0);
  const lines = [
    `${view.month}월 매출 지수(RGI) 100 이상 ${up.length}곳${up.length ? `(${up.map((r) => `${r.region} ${i0(r.rgi)}`).join(', ')})` : ''} · 100 미만 ${down.length}곳${down.length ? `(${down.map((r) => `${r.region} ${i0(r.rgi)}`).join(', ')})` : ''}`,
    hiLo.length ? `${hiLo.length}개 지역이 「가격은 높고 점유는 낮음」: 경쟁사보다 비싸게 받고 덜 채움 — ${hiLo.map((r) => r.region).join(', ')}` : null,
    loHi.length ? `「점유는 높고 가격은 낮음」(가격 올릴 여지): ${loHi.map((r) => `${r.region}(가격 ${i0(r.ari)} · 점유 ${i0(r.mpi)})`).join(', ')}` : null,
    thin.length ? `참고: ${thin.map((r) => r.region).join(', ')}은 이번 달 비교할 사업장이 1곳 이하라 지수 차이가 크게 나옵니다.` : null,
  ].filter(Boolean);
  const insight = el('ul', { class: 'summary insight' }, lines.map((t) => el('li', {}, t)));

  const charts = el('div', { class: 'grid2 charts' },
    card(`가격·점유 4분면 · ${view.month}월`, quadrantChart(rows, view.region),
      el('p', { class: 'note' }, `점 하나 = 지역. 오른쪽일수록 경쟁사보다 비싸고, 위쪽일수록 경쟁사보다 많이 채움. 파랑 = 매출 지수 100 이상.${thin.length ? ` 비교 사업장 1곳 이하(${thin.map((r) => r.region).join(', ')})는 뺌.` : ''}`)),
    card(`지역별 매출 지수(RGI) · ${view.month}월`, rgiBars(rows),
      el('p', { class: 'note' }, `매출 지수 = 점유 지수 × 가격 지수 ÷ 100. 경쟁사 객실당 매출을 100으로 봤을 때 우리 객실당 매출.${thin.length ? ' * = 비교 사업장 1곳 이하.' : ''}`)));

  // 월별 흐름(지역 × 월)
  const heat = rgiByMonth(data);
  const heatCard = card('월별 매출 지수 흐름',
    el('div', { class: 'table-wrap' }, el('table', { class: 'data heat' },
      el('thead', {}, el('tr', {}, el('th', {}, '지역'), heat[0].months.map((m) => el('th', { class: m === view.month ? 'sel' : '' }, `${m}월`)))),
      el('tbody', {}, heat.map((r) => el('tr', {}, el('td', {}, r.region),
        r.values.map((v, i) => el('td', { style: `background:${heatColor(v)}`, class: r.months[i] === view.month ? 'sel' : '' }, i0(v)))))))),
    el('p', { class: 'note' }, '파랑 = 경쟁사보다 객실당 매출이 높음, 주황 = 낮음. 색이 진할수록 차이가 큼.'));

  // 사업장 순위
  const rank = propertyRanking(data, view.region, view.month);
  const r0 = rows.find((r) => r.region === view.region);
  const avgRow = (label, p) => el('tr', { class: 'avg' }, el('td', {}, ''), el('td', {}, label), el('td', {}, p.rooms ? fmtInt(p.rooms) : '-'),
    el('td', {}, p.occ == null ? '-' : `${fmtDec(p.occ * 100, 1)}%`), el('td', {}, p.adr == null ? '-' : fmtDec(p.adr, 1)), el('td', {}, p.rev == null ? '-' : fmtDec(p.rev, 1)));
  let k = 0;
  const rankCard = card(`사업장 순위 · ${view.region} · ${view.month}월 (객실당 매출 RevPAR 순)`,
    el('div', { class: 'table-wrap' }, el('table', { class: 'data', id: 'rank-table' },
      el('thead', {}, el('tr', {}, el('th', {}, '#'), el('th', {}, '사업장'), el('th', {}, '객실'), el('th', {}, 'Occ'), el('th', {}, 'ADR(천원)'), el('th', {}, 'RevPAR(천원)'))),
      el('tbody', {},
        rank.map((p) => el('tr', { class: p.own ? 'own' : '' },
          el('td', {}, p.rev ? String(++k) : '-'), el('td', {}, p.name), el('td', {}, p.rooms ? fmtInt(p.rooms) : '-'),
          el('td', {}, p.occ ? `${fmtDec(p.occ * 100, 1)}%` : '미입수'), el('td', {}, p.adr ? fmtDec(p.adr, 1) : '-'), el('td', {}, p.rev ? fmtDec(p.rev, 1) : '-'))),
        r0 ? avgRow(`소노 ${r0.own.n}곳 (객실 가중)`, r0.own) : null,
        r0 ? avgRow(`경쟁 ${r0.comp.n}곳 (객실 가중)`, r0.comp) : null))),
    el('p', { class: 'note' }, '미입수 = 아직 값을 받지 못한 곳(지수 계산에서 뺌). 소노 사업장은 이름 기준(소노·쏠비치·델피노).'));
  rankCard.id = 'region-rank';

  box.append(head, insight, charts, heatCard, rankCard,
    el('p', { class: 'note' }, `자료: ${data.fileName || '-'} · ${data.year}년 · 사업장 ${data.properties.length}곳(소노 ${data.properties.filter((p) => p.own).length}곳)`));
}
