// 지역 경쟁 지수(호텔 업계 표준 STR 지수, 객실수 가중). 100 = 경쟁사와 같음
//   점유 지수 MPI = 우리 Occ ÷ 경쟁 Occ × 100
//   가격 지수 ARI = 우리 ADR ÷ 경쟁 ADR × 100
//   매출 지수 RGI = 우리 RevPAR ÷ 경쟁 RevPAR × 100 (= MPI × ARI ÷ 100)
// 가중: Occ·RevPAR = 객실수 가중평균, ADR = 가중 RevPAR ÷ 가중 Occ. 값 0(미입수)·객실수 없음은 그 달에서 뺀다.

function pool(list, mi) {
  let rooms = 0; let occ = 0; let rev = 0; let n = 0;
  for (const p of list) {
    const o = p.occ[mi]; const v = p.rev[mi];
    if (!p.rooms || !o || !v) continue;
    rooms += p.rooms; occ += p.rooms * o; rev += p.rooms * v; n += 1;
  }
  if (!rooms) return { n: 0, rooms: 0, occ: null, adr: null, rev: null };
  const o = occ / rooms; const v = rev / rooms;
  return { n, rooms, occ: o, adr: v / o, rev: v };
}

const idx = (a, b) => (a != null && b ? (a / b) * 100 : null);

export function monthsWithData(data) {
  const out = [];
  for (let i = 0; i < 12; i++) if (data.properties.some((p) => p.occ[i])) out.push(i + 1);
  return out;
}

// 한 달의 지역별 지수
export function regionIndex(data, month) {
  const mi = month - 1;
  return data.regions.map((region) => {
    const here = data.properties.filter((p) => p.region === region);
    const own = pool(here.filter((p) => p.own), mi);
    const comp = pool(here.filter((p) => !p.own), mi);
    return {
      region, own, comp,
      mpi: idx(own.occ, comp.occ), ari: idx(own.adr, comp.adr), rgi: idx(own.rev, comp.rev),
    };
  });
}

// 지역 × 월 매출 지수(RGI) 표
export function rgiByMonth(data) {
  const months = monthsWithData(data);
  return data.regions.map((region) => ({
    region,
    values: months.map((m) => regionIndex(data, m).find((x) => x.region === region).rgi),
  })).map((r) => ({ ...r, months }));
}

// 한 지역·한 달의 사업장 순위(RevPAR 높은 순), 값 없는 곳은 아래로
export function propertyRanking(data, region, month) {
  const mi = month - 1;
  return data.properties.filter((p) => p.region === region)
    .map((p) => ({ name: p.name, own: p.own, rooms: p.rooms, occ: p.occ[mi] || null, adr: p.adr[mi] || null, rev: p.rev[mi] || null }))
    .sort((a, b) => (b.rev ?? -1) - (a.rev ?? -1));
}

// 4분면 이름(가격 지수 × 점유 지수)
export function quadrant(ari, mpi) {
  if (ari == null || mpi == null) return null;
  if (ari >= 100 && mpi >= 100) return '가격·점유 모두 앞섬';
  if (ari >= 100) return '가격은 높고 점유는 낮음';
  if (mpi >= 100) return '점유는 높고 가격은 낮음 → 가격 올릴 여지';
  return '가격·점유 모두 뒤짐';
}
