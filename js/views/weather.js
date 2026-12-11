// 날씨: GS 트렌드 리포트와 같은 표현 — 모니터링 머리 → 🔥 주말 날씨 주의(카드) → 지역별 10일 → 지난달 요약
// 자료: Open-Meteo(예보·과거). 공개 자료라 브라우저에서 바로 받는다(30분 동안 다시 받지 않음).
import { el, clear, msg, card } from '../dom.js';
import { POINTS, sky, toDays, weekendAlerts, archiveDays, monthSummary, monthRange } from '../weather-model.js';
import { fmtDec } from '../format.js';

let cache = null; // { at, forecast, last, prev }
const view = { day: null };
let korea = null; // 한국 윤곽(세계 지도 자료에서 대한민국만)
const KIND_COLOR = { rain: '#2f80c8', snow: '#7f93ad', heat: '#d64545', cold: '#1aa3a3' };

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`날씨 자료를 받지 못했습니다(${res.status})`);
  return res.json();
}

async function load() {
  if (cache && Date.now() - cache.at < 30 * 60 * 1000) return cache;
  const lat = POINTS.map((p) => p.lat).join(',');
  const lon = POINTS.map((p) => p.lon).join(',');
  const f = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,snowfall_sum&timezone=Asia%2FSeoul&forecast_days=10`;
  const last = monthRange(new Date(), 0);
  const prev = monthRange(new Date(), 1);
  const a = (r) => `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${r.start}&end_date=${r.end}&daily=temperature_2m_mean,precipitation_sum,snowfall_sum&timezone=Asia%2FSeoul`;
  const [fc, la, pa] = await Promise.all([getJson(f), getJson(a(last)).catch(() => null), getJson(a(prev)).catch(() => null)]);
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  cache = { at: Date.now(), forecast: arr(fc), last: arr(la), prev: arr(pa), lastLabel: last.label, prevLabel: prev.label };
  return cache;
}

const t = (x) => (x == null ? '-' : `${fmtDec(x, 0)}°`);

export async function renderWeather(main, ctx) {
  const { filters: slot, mobileFilters: mobileSlot, subnav } = ctx.slots;
  clear(main);
  for (const s of [slot, mobileSlot, subnav]) if (s) clear(s);
  main.append(el('p', { class: 'note' }, '날씨를 불러오는 중…'));
  let w;
  try { w = await load(); } catch (e) { clear(main); main.append(msg('err', e.message || String(e))); return; }
  clear(main);
  const regions = POINTS.map((p, i) => ({ ...p, days: w.forecast[i] ? toDays(w.forecast[i].daily) : [] }));
  const alerts = weekendAlerts(regions);
  if (subnav) {
    for (const [id, label] of [['wx-alerts', '사업장 날씨 지도'], ['wx-regions', '사업장별 10일'], ['wx-month', '지난달 요약']]) {
      subnav.append(el('button', { type: 'button', onclick: () => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, label));
    }
  }
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  const today = `${k.getUTCFullYear()}.${String(k.getUTCMonth() + 1).padStart(2, '0')}.${String(k.getUTCDate()).padStart(2, '0')} (${'일월화수목금토'[k.getUTCDay()]})`;
  const at = new Date(w.at + 9 * 3600 * 1000);
  const head = el('div', { class: 'news-head' },
    el('div', {},
      el('div', { class: 'news-kicker' }, 'WEATHER MONITORING · ', el('span', { class: 'gold' }, today)),
      el('h2', { class: 'news-title' }, '이번 주 ', el('em', {}, '지역 날씨'))),
    el('div', { class: 'news-meta' }, el('div', {}, `사업장 위치 ${POINTS.length}곳 · 10일 예보`), el('div', {}, `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')} 불러옴`)));

  // 한국 지도: 고른 날의 사업장별 날씨 + 주의 표시(오른쪽 목록)
  const days0 = regions[0] ? regions[0].days : [];
  if (view.day == null || view.day >= days0.length) { const sat = days0.findIndex((d) => d.dow === '토'); view.day = sat >= 0 ? sat : 0; }
  const rerender = () => renderWeather(main, ctx);
  const dayChips = el('div', { class: 'chips' }, days0.map((d, i) => el('button', {
    type: 'button', class: `chip${view.day === i ? ' on' : ''}${d.dow === '금' || d.dow === '토' ? ' wk' : ''}`,
    onclick: () => { view.day = i; rerender(); },
  }, `${d.date.slice(5).replace('-', '.')} ${d.dow}`)));
  const alertOf = (d) => {
    if (!d) return null;
    if (d.snow > 0) return 'snow';
    if (d.rain >= 5 || d.pop >= 60) return 'rain';
    if (d.tmax >= 33) return 'heat';
    if (d.tmin <= -12) return 'cold';
    return null;
  };
  const sel = regions.map((r) => ({ ...r, d: r.days[view.day], kind: alertOf(r.days[view.day]) }));
  const mapBox = el('div', { class: 'wx-map' }, el('p', { class: 'note' }, '지도를 불러오는 중…'));
  const dayList = el('div', { class: 'wx-daylist' },
    el('div', { class: 'wx-list-head' }, `${days0[view.day] ? `${days0[view.day].date.slice(5).replace('-', '.')} (${days0[view.day].dow})` : ''} 사업장 날씨`),
    [...sel].sort((a, b) => (b.kind ? 1 : 0) - (a.kind ? 1 : 0)).map((r) => el('div', { class: `wx-row${r.kind ? ` k-${r.kind}` : ''}` },
      el('span', { class: 'ic' }, r.d ? sky(r.d.code).icon : '·'),
      el('span', { class: 'nm' }, r.place, el('span', { class: 'rg' }, r.region)),
      el('span', { class: 'tp' }, r.d ? [el('b', { class: 'hi' }, t(r.d.tmax)), ' / ', el('b', { class: 'lo' }, t(r.d.tmin))] : '-'),
      el('span', { class: 'pp' }, r.d ? (r.d.snow > 0 ? `눈 ${fmtDec(r.d.snow, 1)}cm` : r.d.rain >= 1 ? `비 ${fmtDec(r.d.rain, 0)}mm` : r.d.pop != null ? `${r.d.pop}%` : '-') : '-'))),
    el('div', { class: 'wx-list-head', style: 'margin-top:12px' }, '앞으로 10일 금·토 주의'),
    alerts.length
      ? alerts.slice(0, 10).map((a) => el('div', { class: `wx-row k-${a.kind}` }, el('span', { class: 'ic' }, sky(a.code).icon), el('span', { class: 'nm' }, `${a.date.slice(5).replace('-', '.')}(${a.dow}) ${a.place}`), el('span', { class: 'why' }, a.why.join(' · '))))
      : el('p', { class: 'note' }, '없음'));
  const alertBox = el('section', { id: 'wx-alerts' },
    el('div', { class: 'sec-head' }, el('i', { class: 'bar' }), el('h3', {}, '사업장 날씨 지도'), el('span', { class: 'en' }, '날짜를 고르면 지도가 바뀝니다 · 색 테두리 = 비·눈·더위·추위 주의')),
    dayChips,
    el('div', { class: 'wx-map-wrap' }, mapBox, dayList));
  drawMap(mapBox, sel);

  // 사업장별 10일(GS 리포트 순서)
  const regionCards = regions.map((r) => el('div', { class: 'wx-card' },
    el('div', { class: 'wx-card-head' }, el('span', { class: 'name' }, r.place), el('span', { class: 'place' }, r.region)),
    el('div', { class: 'wx-strip' }, r.days.map((d) => el('div', { class: `wx-day${d.dow === '금' || d.dow === '토' ? ' wk' : ''}`, title: `${d.date} ${sky(d.code).text} · 비 ${d.rain ?? '-'}mm · 눈 ${d.snow ?? '-'}cm` },
      el('div', { class: 'd' }, d.date.slice(8), el('span', {}, d.dow)),
      el('div', { class: 'i' }, sky(d.code).icon),
      el('div', { class: 'tt' }, el('b', { class: 'hi' }, t(d.tmax)), el('b', { class: 'lo' }, t(d.tmin))),
      el('div', { class: 'p' }, d.pop == null ? '-' : `${d.pop}%`))))));
  const regionBox = el('section', { id: 'wx-regions' },
    el('div', { class: 'sec-head' }, el('i', { class: 'bar' }), el('h3', {}, '사업장별 10일 예보'), el('span', { class: 'en' }, '최고/최저 · 강수확률 · 금·토 금색')),
    el('div', { class: 'wx-grid' }, regionCards));

  // 지난달 요약(작년 같은 달과 비교)
  const rows = POINTS.map((p, i) => {
    const L = w.last[i] ? monthSummary(archiveDays(w.last[i].daily)) : null;
    const P = w.prev[i] ? monthSummary(archiveDays(w.prev[i].daily)) : null;
    return el('tr', {},
      el('td', {}, `${p.place} · ${p.region}`),
      el('td', {}, L ? `${L.weekendWet} / ${L.weekendDays}` : '-'),
      el('td', {}, P ? `${P.weekendWet} / ${P.weekendDays}` : '-'),
      el('td', {}, L && L.tmean != null ? `${fmtDec(L.tmean, 1)}℃` : '-'),
      el('td', {}, P && P.tmean != null ? `${fmtDec(P.tmean, 1)}℃` : '-'),
      el('td', {}, L ? `${fmtDec(L.rainSum, 0)}mm` : '-'),
      el('td', {}, P ? `${fmtDec(P.rainSum, 0)}mm` : '-'));
  });
  const monthCard = card(`지난달 날씨 · ${w.lastLabel} vs 작년 ${w.prevLabel}`,
    el('div', { class: 'table-wrap' }, el('table', { class: 'data', id: 'wx-month-table' },
      el('thead', {}, el('tr', {}, el('th', {}, '사업장'), el('th', {}, `금·토 비·눈 (${w.lastLabel})`), el('th', {}, `작년 (${w.prevLabel})`), el('th', {}, '평균기온'), el('th', {}, '작년'), el('th', {}, '강수 합'), el('th', {}, '작년'))),
      el('tbody', {}, rows))),
    el('p', { class: 'note' }, '비·눈 온 날 = 하루 강수 1mm 이상 또는 눈. 실적이 전년과 다를 때 주말 날씨 탓인지 보는 용도입니다.'));
  monthCard.id = 'wx-month';

  main.append(head, alertBox, regionBox, monthCard,
    el('p', { class: 'note' }, '날씨 자료: Open-Meteo.com (CC BY 4.0) · 대표 지점 1곳씩이라 같은 지역 안에서도 차이가 있을 수 있습니다.'));
}

// 세계 지도 자료(world-atlas 50m, TopoJSON)에서 대한민국(410) 윤곽만 꺼낸다
async function koreaRings() {
  if (korea) return korea;
  const topo = await getJson('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json');
  const [kx, ky] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((arc) => { let x = 0; let y = 0; return arc.map(([a, b]) => { x += a; y += b; return [x * kx + tx, y * ky + ty]; }); });
  const ring = (ids) => { const out = []; ids.forEach((i, k) => { const a = i < 0 ? [...arcs[~i]].reverse() : arcs[i]; out.push(...(k ? a.slice(1) : a)); }); return out; };
  const g = topo.objects.countries.geometries.find((x) => String(x.id) === '410');
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  korea = polys.map((poly) => poly.map(ring));
  return korea;
}

// 메르카토르 투영으로 그린다(경도 124.4~130.2, 위도 33.0~38.75: 울릉·독도는 화면 밖)
async function drawMap(box, pts) {
  let rings;
  try { rings = await koreaRings(); } catch (e) { box.replaceChildren(el('p', { class: 'note' }, '지도 자료를 불러오지 못했습니다.')); return; }
  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * (180 / Math.PI);
  const L0 = 124.4; const L1 = 130.2; const Y0 = merc(33.0); const Y1 = merc(38.75);
  const W = 560; const H = Math.round(W * ((Y1 - Y0) / (L1 - L0)));
  const X = (lon) => ((lon - L0) / (L1 - L0)) * W;
  const Y = (lat) => ((Y1 - merc(lat)) / (Y1 - Y0)) * H;
  const esc = (t2) => String(t2).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const path = rings.map((poly) => poly.map((r) => `M${r.map(([lo, la]) => `${X(lo).toFixed(1)},${Y(la).toFixed(1)}`).join('L')}Z`).join('')).join('');
  // 글자 자리(겹치지 않게 지점마다 방향을 정함): [dx, dy, 정렬]
  const LAB = { 고양: [-10, 4, 'end'], 해운대: [10, 4, 'start'], 비발디: [10, 4, 'start'], 양평: [-10, 12, 'end'], 델피노: [-10, -4, 'end'], 양양: [10, 6, 'start'],
    삼척: [10, 4, 'start'], 단양: [10, 4, 'start'], 천안: [-10, 4, 'end'], 청송: [10, 4, 'start'], 경주: [10, 6, 'start'], 거제: [10, 12, 'start'],
    남해: [6, 22, 'start'], 여수: [-10, 16, 'end'], 진도: [-10, 4, 'end'], 변산: [-10, 4, 'end'], '제주 함덕': [10, -2, 'start'], '서귀포 표선': [10, 14, 'start'] };
  let m = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="사업장 날씨 지도">`;
  m += `<rect x="0" y="0" width="${W}" height="${H}" fill="#eaf2fb"/>`;
  m += `<path d="${path}" fill="#ffffff" stroke="#9fb6d3" stroke-width="1.2" stroke-linejoin="round"/>`;
  for (const p of pts) {
    const x = X(p.lon); const y = Y(p.lat);
    const [dx, dy, anchor] = LAB[p.place] || [10, 4, 'start'];
    const c = p.kind ? KIND_COLOR[p.kind] : '#1f5fae';
    if (p.kind) m += `<circle cx="${x}" cy="${y}" r="11" fill="none" stroke="${c}" stroke-width="3" opacity="0.9"/>`;
    m += `<circle cx="${x}" cy="${y}" r="5.5" fill="${c}" stroke="#fff" stroke-width="2"/>`;
    const d = p.d;
    const deg = (v) => (v == null ? '-' : `${Math.round(v)}°`);
    m += `<text x="${x + dx}" y="${y + dy - 6}" text-anchor="${anchor}" class="mp${p.kind ? ' warn' : ''}">${esc(d ? `${sky(d.code).icon} ${p.place}` : p.place)}</text>`;
    if (d) {
      m += `<text x="${x + dx}" y="${y + dy + 12}" text-anchor="${anchor}" class="mt"><tspan class="hi">${deg(d.tmax)}</tspan><tspan class="sep"> / </tspan><tspan class="lo">${deg(d.tmin)}</tspan>${d.pop != null && d.pop >= 40 ? `<tspan class="pp"> ☂${d.pop}%</tspan>` : ''}</text>`;
    }
  }
  m += '</svg>';
  box.innerHTML = m;
}
