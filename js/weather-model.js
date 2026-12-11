// 날씨 계산(순수 함수). 원자료: Open-Meteo daily (weather_code·기온·강수·눈).
// 우리 사업장 위치(대략 좌표, 날씨 격자 기준이라 몇 km 차이는 영향 없음). 이름은 지명으로만 적는다
// 순서는 GS 실적 리포트 순서(property-order.js)
import { byPropertyOrder } from './property-order.js';

export const POINTS = byPropertyOrder([
  { region: '서울', place: '고양', lat: 37.6585, lon: 126.7717 },
  { region: '부산', place: '해운대', lat: 35.1587, lon: 129.1604 },
  { region: '강원서부', place: '비발디', lat: 37.6513, lon: 127.6855 },
  { region: '강원서부', place: '양평', lat: 37.4590, lon: 127.5530 },
  { region: '강원동부', place: '델피노', lat: 38.2122, lon: 128.4966 },
  { region: '강원동부', place: '양양', lat: 38.0754, lon: 128.6190 },
  { region: '강원동부', place: '삼척', lat: 37.4418, lon: 129.1723 },
  { region: '충청도', place: '단양', lat: 36.9846, lon: 128.3655 },
  { region: '충청도', place: '천안', lat: 36.7578, lon: 127.2408 },
  { region: '경상도', place: '청송', lat: 36.3925, lon: 129.1508 },
  { region: '경상도', place: '경주', lat: 35.8437, lon: 129.2853 },
  { region: '경상도', place: '거제', lat: 34.8165, lon: 128.6890 },
  { region: '경상도', place: '남해', lat: 34.7360, lon: 127.8900 },
  { region: '전라도', place: '여수', lat: 34.7470, lon: 127.7480 },
  { region: '전라도', place: '진도', lat: 34.3940, lon: 126.3340 },
  { region: '전라도', place: '변산', lat: 35.6770, lon: 126.5270 },
  { region: '제주도', place: '제주 함덕', lat: 33.5423, lon: 126.6690 },
  { region: '제주도', place: '서귀포 표선', lat: 33.3271, lon: 126.8432 },
], (p) => p.place);

// WMO 날씨 코드 → 그림·말
export function sky(code) {
  if (code == null) return { icon: '·', text: '-' };
  if (code === 0) return { icon: '☀️', text: '맑음' };
  if (code <= 2) return { icon: '🌤️', text: '구름 조금' };
  if (code === 3) return { icon: '☁️', text: '흐림' };
  if (code === 45 || code === 48) return { icon: '🌫️', text: '안개' };
  if (code >= 51 && code <= 57) return { icon: '🌦️', text: '이슬비' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { icon: '🌧️', text: '비' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { icon: '❄️', text: '눈' };
  if (code >= 95) return { icon: '⛈️', text: '뇌우' };
  return { icon: '·', text: '-' };
}

// 'YYYY-MM-DD'(한국 날짜) → 요일. 그날 정오(UTC)로 계산하면 날짜가 넘어가지 않는다.
export const dow = (iso) => '일월화수목금토'[new Date(`${iso}T12:00:00Z`).getUTCDay()];

export function toDays(daily) {
  return (daily.time || []).map((t, i) => ({
    date: t, dow: dow(t),
    code: daily.weather_code?.[i] ?? null,
    tmax: daily.temperature_2m_max?.[i] ?? null,
    tmin: daily.temperature_2m_min?.[i] ?? null,
    rain: daily.precipitation_sum?.[i] ?? null,
    pop: daily.precipitation_probability_max?.[i] ?? null,
    snow: daily.snowfall_sum?.[i] ?? null,
  }));
}

// 금·토 날씨 주의: 비·눈 확률 60%↑ 또는 비 5mm↑ 또는 눈 있음 또는 33℃↑ 또는 -12℃↓
export function weekendAlerts(regions) {
  const out = [];
  for (const r of regions) {
    for (const d of r.days) {
      if (d.dow !== '금' && d.dow !== '토') continue;
      const why = [];
      if (d.snow > 0) why.push(`눈 ${d.snow.toFixed(1)}cm`);
      if (d.rain >= 5) why.push(`비 ${d.rain.toFixed(1)}mm`);
      if (d.pop >= 60 && !(d.rain >= 5) && !(d.snow > 0)) why.push(`강수확률 ${d.pop}%`);
      if (d.tmax >= 33) why.push(`최고 ${d.tmax.toFixed(0)}℃`);
      if (d.tmin <= -12) why.push(`최저 ${d.tmin.toFixed(0)}℃`);
      if (why.length) out.push({ region: r.region, place: r.place, date: d.date, dow: d.dow, code: d.code, kind: d.snow > 0 ? 'snow' : d.tmax >= 33 ? 'heat' : d.tmin <= -12 ? 'cold' : 'rain', why });
    }
  }
  // 날짜순. 같은 날은 받은 순서(= 사업장 순서) 그대로(sort는 안정 정렬)
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// 한 달 요약: 금·토 중 비·눈 온 날(강수 1mm↑ 또는 눈), 평균기온, 강수 합
export function monthSummary(days) {
  const wk = days.filter((d) => d.dow === '금' || d.dow === '토');
  const wet = (d) => (d.rain ?? 0) >= 1 || (d.snow ?? 0) > 0;
  const temps = days.map((d) => d.tmean).filter((x) => x != null);
  return {
    weekendDays: wk.length,
    weekendWet: wk.filter(wet).length,
    wetDays: days.filter(wet).length,
    tmean: temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null,
    rainSum: days.reduce((a, d) => a + (d.rain ?? 0), 0),
  };
}

export function archiveDays(daily) {
  return (daily.time || []).map((t, i) => ({
    date: t, dow: dow(t),
    tmean: daily.temperature_2m_mean?.[i] ?? null,
    rain: daily.precipitation_sum?.[i] ?? null,
    snow: daily.snowfall_sum?.[i] ?? null,
  }));
}

export function monthRange(today = new Date(), yearsBack = 0) {
  const k = new Date(today.getTime() + 9 * 3600 * 1000);
  let y = k.getUTCFullYear();
  let m = k.getUTCMonth(); // 지난달(0~11 기준으로 이번 달 -1)
  if (m === 0) { m = 12; y -= 1; }
  y -= yearsBack;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  return { label: `${y}.${mm}`, start: `${y}-${mm}-01`, end: `${y}-${mm}-${String(last).padStart(2, '0')}` };
}
