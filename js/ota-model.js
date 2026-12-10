// 비회원(공개 판매가) 날짜별 계산. 원자료 = 호텔·체크인별 OTA 최저 판매가(원)
// 가격 지수 = 우리 호텔 가격(우리가 여러 곳이면 중간값) ÷ 경쟁 호텔 가격 중간값 × 100
export function median(xs) {
  const s = xs.filter((x) => x != null).sort((a, b) => a - b);
  if (!s.length) return null;
  const k = Math.floor(s.length / 2);
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
}
const mean = (xs) => { const s = xs.filter((x) => x != null); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; };
export const dowOf = (iso) => '일월화수목금토'[new Date(`${iso}T12:00:00Z`).getUTCDay()];
export const isWeekend = (iso) => ['금', '토'].includes(dowOf(iso)); // 금·토 = 주말(가격 분석기와 같은 기준)

// 권역 하나의 날짜별 값
export function marketDaily(mk, dates) {
  return dates.map((date, i) => {
    const own = mk.hotels.filter((h) => h.own).map((h) => h.min[i]).filter((x) => x != null);
    const comp = mk.hotels.filter((h) => !h.own).map((h) => h.min[i]).filter((x) => x != null);
    const ownP = median(own); const compMed = median(comp);
    const all = mk.hotels.map((h) => h.min[i]).filter((x) => x != null).sort((a, b) => b - a);
    return {
      date, own: ownP, compMed, compMin: comp.length ? Math.min(...comp) : null, compMax: comp.length ? Math.max(...comp) : null, compN: comp.length,
      idx: ownP != null && compMed ? (ownP / compMed) * 100 : null,
      rank: ownP != null ? all.indexOf(ownP) + 1 : null, of: all.length, // 1 = 가장 비쌈
    };
  });
}

// 권역 요약: 기간 평균 지수, 주중·주말 평균(우리·경쟁)
export function marketSummary(mk, dates) {
  const d = marketDaily(mk, dates);
  const pick = (f) => d.filter((x) => f(x.date));
  const wd = pick((t) => !isWeekend(t)); const we = pick(isWeekend);
  return {
    market: mk.market, region: mk.region, days: d,
    idx: mean(d.map((x) => x.idx)),
    own: mean(d.map((x) => x.own)), comp: mean(d.map((x) => x.compMed)),
    ownWd: mean(wd.map((x) => x.own)), ownWe: mean(we.map((x) => x.own)),
    compWd: mean(wd.map((x) => x.compMed)), compWe: mean(we.map((x) => x.compMed)),
    compN: Math.max(0, ...d.map((x) => x.compN)), ownN: mk.hotels.filter((h) => h.own).length,
  };
}

// 호텔별 기간 평균(표)
export function hotelTable(mk, dates) {
  const ownAvg = mean(marketDaily(mk, dates).map((x) => x.own));
  return mk.hotels.map((h) => {
    const avg = mean(h.min);
    const wd = mean(h.min.filter((_, i) => !isWeekend(dates[i])));
    const we = mean(h.min.filter((_, i) => isWeekend(dates[i])));
    return { name: h.name, own: h.own, avg, wd, we, premium: wd && we ? (we / wd - 1) * 100 : null, vsOwn: ownAvg && avg ? (avg / ownAvg - 1) * 100 : null, days: h.min.filter((x) => x != null).length };
  }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
}
