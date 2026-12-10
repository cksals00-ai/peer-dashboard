// 날씨: GS 트렌드 리포트와 같은 표현 — 모니터링 머리 → 🔥 주말 날씨 주의(카드) → 지역별 10일 → 지난달 요약
// 자료: Open-Meteo(예보·과거). 공개 자료라 브라우저에서 바로 받는다(30분 동안 다시 받지 않음).
import { el, clear, msg, card } from '../dom.js';
import { POINTS, sky, toDays, weekendAlerts, archiveDays, monthSummary, monthRange } from '../weather-model.js';
import { fmtDec } from '../format.js';

let cache = null; // { at, forecast, last, prev }
const KIND_COLOR = { rain: '#5a9fc4', snow: '#e0e0e3', heat: '#e57373', cold: '#7ec8e3' };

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
    for (const [id, label] of [['wx-alerts', '주말 날씨 주의'], ['wx-regions', '지역별 10일'], ['wx-month', '지난달 요약']]) {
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
    el('div', { class: 'news-meta' }, el('div', {}, `지역 ${POINTS.length}곳 · 10일 예보`), el('div', {}, `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')} 불러옴`)));

  // 🔥 주말 날씨 주의
  const alertCards = alerts.slice(0, 8).map((a) => el('div', { class: 'feat-card', style: `border-left-color:${KIND_COLOR[a.kind]}` },
    el('div', { class: 'feat-body' },
      el('div', { class: 'tags' }, el('span', { class: 'pill', style: `background:${KIND_COLOR[a.kind]};color:#0d0d0d` }, { rain: '비', snow: '눈', heat: '더위', cold: '추위' }[a.kind]), el('span', { class: 'kw' }, `[${a.region} · ${a.place}]`)),
      el('div', { class: 'feat-title' }, `${a.date.slice(5).replace('-', '.')} (${a.dow}) ${sky(a.code).icon} ${a.why.join(' · ')}`))));
  const alertBox = el('section', { id: 'wx-alerts' },
    el('div', { class: 'sec-head' }, el('i', { class: 'bar' }), el('h3', {}, '🔥 주말 날씨 주의'), el('span', { class: 'en' }, 'Fri · Sat, next 10 days')),
    alertCards.length ? el('div', { class: 'feat-grid' }, alertCards) : el('p', { class: 'note' }, '앞으로 10일 동안 금·토 날씨 주의(비·눈 60%↑, 비 5mm↑, 눈, 33℃↑, -12℃↓)가 없습니다.'));

  // 지역별 10일
  const regionCards = regions.map((r) => el('div', { class: 'wx-card' },
    el('div', { class: 'wx-card-head' }, el('span', { class: 'name' }, r.region), el('span', { class: 'place' }, r.place)),
    el('div', { class: 'wx-strip' }, r.days.map((d) => el('div', { class: `wx-day${d.dow === '금' || d.dow === '토' ? ' wk' : ''}`, title: `${d.date} ${sky(d.code).text} · 비 ${d.rain ?? '-'}mm · 눈 ${d.snow ?? '-'}cm` },
      el('div', { class: 'd' }, `${d.date.slice(8)} ${d.dow}`),
      el('div', { class: 'i' }, sky(d.code).icon),
      el('div', { class: 'tt' }, el('b', {}, t(d.tmax)), ' ', el('span', {}, t(d.tmin))),
      el('div', { class: 'p' }, d.pop == null ? '-' : `${d.pop}%`))))));
  const regionBox = el('section', { id: 'wx-regions' },
    el('div', { class: 'sec-head' }, el('i', { class: 'bar' }), el('h3', {}, '지역별 10일 예보'), el('span', { class: 'en' }, '최고/최저 · 강수확률 · 금·토 금색')),
    el('div', { class: 'wx-grid' }, regionCards));

  // 지난달 요약(작년 같은 달과 비교)
  const rows = POINTS.map((p, i) => {
    const L = w.last[i] ? monthSummary(archiveDays(w.last[i].daily)) : null;
    const P = w.prev[i] ? monthSummary(archiveDays(w.prev[i].daily)) : null;
    return el('tr', {},
      el('td', {}, `${p.region} · ${p.place}`),
      el('td', {}, L ? `${L.weekendWet} / ${L.weekendDays}` : '-'),
      el('td', {}, P ? `${P.weekendWet} / ${P.weekendDays}` : '-'),
      el('td', {}, L && L.tmean != null ? `${fmtDec(L.tmean, 1)}℃` : '-'),
      el('td', {}, P && P.tmean != null ? `${fmtDec(P.tmean, 1)}℃` : '-'),
      el('td', {}, L ? `${fmtDec(L.rainSum, 0)}mm` : '-'),
      el('td', {}, P ? `${fmtDec(P.rainSum, 0)}mm` : '-'));
  });
  const monthCard = card(`지난달 날씨 · ${w.lastLabel} vs 작년 ${w.prevLabel}`,
    el('div', { class: 'table-wrap' }, el('table', { class: 'data', id: 'wx-month-table' },
      el('thead', {}, el('tr', {}, el('th', {}, '지역'), el('th', {}, `금·토 비·눈 (${w.lastLabel})`), el('th', {}, `작년 (${w.prevLabel})`), el('th', {}, '평균기온'), el('th', {}, '작년'), el('th', {}, '강수 합'), el('th', {}, '작년'))),
      el('tbody', {}, rows))),
    el('p', { class: 'note' }, '비·눈 온 날 = 하루 강수 1mm 이상 또는 눈. 실적이 전년과 다를 때 주말 날씨 탓인지 보는 용도입니다.'));
  monthCard.id = 'wx-month';

  main.append(head, alertBox, regionBox, monthCard,
    el('p', { class: 'note' }, '날씨 자료: Open-Meteo.com (CC BY 4.0) · 대표 지점 1곳씩이라 같은 지역 안에서도 차이가 있을 수 있습니다.'));
}
