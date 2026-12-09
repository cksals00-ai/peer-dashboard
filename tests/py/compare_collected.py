"""취합 파일 파서 대조 (openpyxl로 따로 읽어 같은지 본다).
사용법: python3.12 -I tests/py/compare_collected.py <엑셀.xlsx> <parse 결과.json> [기대값.json]
- 1~기준월 모든 값 = 엑셀 칸
- 누계: 엑셀 누계가 월 합과 같으면 엑셀 칸, 다르면 1~기준월 다시 계산(Occ = 객실수 합 ÷ 누계 시트 가용 합)
- 경고: Occ 불일치·Occ 오류·누계 보정을 여기서 따로 계산해 같은지
- 기대값 파일(저장소 밖)은 회사 이름·숫자를 담은 개별 확인용
"""
import json
import re
import sys

import openpyxl
from openpyxl.utils import column_index_from_string as c2n
from openpyxl.utils import get_column_letter as n2c

ROW = {
    "occ": {"prev": 6, "cur": 7},
    "rn": {"member": {"prev": 9, "cur": 12}, "nonmember": {"prev": 10, "cur": 13}, "total": {"prev": 11, "cur": 14}},
    "rev": {"member": {"prev": 21, "cur": 24}, "nonmember": {"prev": 22, "cur": 25}, "total": {"prev": 23, "cur": 26}},
    "adr": {"member": {"prev": 33, "cur": 36}, "nonmember": {"prev": 34, "cur": 37}, "avg": {"prev": 35, "cur": 38}},
}
YEARS = ("prev", "cur")


def norm(s):
    return re.sub(r"\s+", "", "" if s is None else str(s))


def num(ws, ref):
    c = ws[ref]
    if c.data_type == "e":
        return None
    v = c.value
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def paths():
    yield ("occ",), ROW["occ"]
    for k in ("rn", "rev", "adr"):
        for s, rows in ROW[k].items():
            yield (k, s), rows


def get(d, path):
    for p in path:
        d = d[p]
    return d


def avail_table(ws):
    header = None
    for r in range(1, 61):
        if norm(ws[f"S{r}"].value) == "누계" and norm(ws[f"T{r}"].value) == "1월":
            header = r
            break
    if header is None:
        return []
    rows = []
    for r in range(header + 1, header + 41):
        label = ws[f"Q{r}"].value
        if not isinstance(label, str) or not label.strip():
            if rows:
                break
            continue
        months = [num(ws, f"{n2c(c2n('T') + m)}{r}") for m in range(12)]
        rows.append({"label": label.strip(), "r2": ws[f"R{r}"].value, "months": months})
    return rows


def avail_row_for(name, group, year, table):
    nm = norm(name)
    hits = []
    for t in table:
        m = re.match(r"^(.*?)\s*\((.*?)\)\s*$", t["label"])
        base = norm(m.group(1) if m else t["label"])
        qual = norm(m.group(2)) if m else ""
        ty = None
        if re.fullmatch(r"\d{4}", qual):
            ty = int(qual)
        else:
            y = re.fullmatch(r"(\d{2})년도", norm(t["r2"]))
            if y:
                ty = 2000 + int(y.group(1))
        if ty is not None and ty != year:
            continue
        pair_qual = qual != "" and not re.fullmatch(r"\d{4}", qual) and qual != "합계"
        ok = (pair_qual and qual in nm and base in nm) if group == "pair" else ((not pair_qual) and base != "" and nm.startswith(base))
        if ok:
            hits.append(t)
    return hits[0] if len(hits) == 1 else None


def same(a, b, tol=1e-9):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= tol * max(1.0, abs(b))


def main():
    xlsx, parsed = sys.argv[1], sys.argv[2]
    expect = json.load(open(sys.argv[3], encoding="utf-8")) if len(sys.argv) > 3 else None
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    res = json.load(open(parsed, encoding="utf-8"))
    if not res.get("ok"):
        print("파서가 실패함:", res.get("errors"))
        sys.exit(1)
    d = res["data"]
    base, year, prev_year = d["baseMonth"], d["year"], d["prevYear"]
    yearnum = {"prev": prev_year, "cur": year}
    bad, checked = [], 0

    # 회사 이름·열: 4행 E열부터 직접 읽어 비교
    ws1 = wb["1월"]
    cols = []
    c = c2n("E")
    while c < c2n("Q") and isinstance(ws1.cell(4, c).value, str) and ws1.cell(4, c).value.strip():
        cols.append((n2c(c), "main"))
        c += 1
    gap = 0
    while c < c2n("Q") and gap < 3 and not (ws1.cell(4, c).value or "").strip():
        c += 1
        gap += 1
    while c < c2n("Q") and isinstance(ws1.cell(4, c).value, str) and ws1.cell(4, c).value.strip():
        cols.append((n2c(c), "pair"))
        c += 1
    ents = d["entities"]
    if len(ents) != len(cols):
        bad.append(f"회사 수 다름: 파서 {len(ents)} / 엑셀 {len(cols)}")
    for e, (col, grp) in zip(ents, cols):
        if norm(e["name"]) != norm(ws1[f"{col}4"].value) or e["group"] != grp:
            bad.append(f"회사 이름 다름 {col}4: {e['name']} / {ws1[f'{col}4'].value}")
        e["col"] = col

    # 기준월 = 회사들 올해 객실수가 있는 마지막 달
    data_month = 0
    for m in range(1, 13):
        ws = wb[f"{m}월"]
        if sum(num(ws, f"{e['col']}14") or 0 for e in ents if e["group"] == "main") > 0:
            data_month = m
    if data_month != base:
        bad.append(f"기준월 다름: 파서 {base} / 엑셀 {data_month}")

    # 1~기준월 모든 값
    for m in range(1, base + 1):
        ws = wb[f"{m}월"]
        for e in ents:
            got = d["months"][str(m)][e["id"]]
            for path, rows in paths():
                for y in YEARS:
                    checked += 1
                    exp = num(ws, f"{e['col']}{rows[y]}")
                    if not same(get(got, path)[y], exp):
                        bad.append(f"{m}월 {e['col']} {'.'.join(path)}.{y}: 파서 {get(got, path)[y]} / 엑셀 {exp}")

    # 누계
    cum = wb["누계"]
    ctable = avail_table(cum)
    exp_corrected = set()
    for e in ents:
        got = d["cumulative"][e["id"]]
        sums = {}
        for k in ("rn", "rev"):
            for s in ("member", "nonmember", "total"):
                for y in YEARS:
                    sums[(k, s, y)] = sum(num(wb[f"{m}월"], f"{e['col']}{ROW[k][s][y]}") or 0 for m in range(1, base + 1))
        sheet_same = all(
            num(cum, f"{e['col']}{ROW[k][s][y]}") is not None
            and abs(num(cum, f"{e['col']}{ROW[k][s][y]}") - sums[(k, s, y)]) <= max(2, abs(sums[(k, s, y)]) * 1e-9)
            for (k, s, y) in sums
        )
        if not sheet_same:
            exp_corrected.add(e["id"])
        if got["corrected"] != (not sheet_same):
            bad.append(f"누계 보정 여부 다름 {e['col']}: 파서 {got['corrected']} / 계산 {not sheet_same}")
        if sheet_same:
            for path, rows in paths():
                for y in YEARS:
                    checked += 1
                    exp = num(cum, f"{e['col']}{rows[y]}")
                    if not same(get(got, path)[y], exp):
                        bad.append(f"누계 {e['col']} {'.'.join(path)}.{y}: 파서 {get(got, path)[y]} / 엑셀 {exp}")
        else:
            for (k, s, y), v in sums.items():
                checked += 1
                if not same(got[k][s][y], v):
                    bad.append(f"누계(보정) {e['col']} {k}.{s}.{y}: 파서 {got[k][s][y]} / 계산 {v}")
            for s, seg in (("member", "member"), ("nonmember", "nonmember"), ("avg", "total")):
                for y in YEARS:
                    checked += 1
                    rn = sums[("rn", seg, y)]
                    exp = sums[("rev", seg, y)] * 1000 / rn if rn else None
                    if not same(got["adr"][s][y], exp):
                        bad.append(f"누계(보정) {e['col']} adr.{s}.{y}: 파서 {got['adr'][s][y]} / 계산 {exp}")
            for y in YEARS:
                checked += 1
                row = avail_row_for(e["name"], e["group"], yearnum[y], ctable)
                av = sum((v or 0) for v in row["months"][:base]) if row else 0
                exp = sums[("rn", "total", y)] / av if av else None
                if not same(got["occ"][y], exp):
                    bad.append(f"누계(보정) {e['col']} occ.{y}: 파서 {got['occ'][y]} / 계산 {exp}")

    # 경고 다시 계산
    exp_w = set()
    occ_err = {}
    for m in range(1, base + 1):
        ws = wb[f"{m}월"]
        table = avail_table(ws)
        for e in ents:
            for y in YEARS:
                cref = f"{e['col']}{ROW['occ'][y]}"
                if ws[cref].data_type == "e":
                    occ_err.setdefault((e["id"], yearnum[y]), []).append(m)
                    continue
                occ, rn = num(ws, cref), num(ws, f"{e['col']}{ROW['rn']['total'][y]}")
                row = avail_row_for(e["name"], e["group"], yearnum[y], table)
                av = row["months"][m - 1] if row else None
                if occ is not None and rn is not None and av and abs(rn / av - occ) > 0.0005:
                    exp_w.add(("OCC_MISMATCH", m, e["id"], yearnum[y]))
    for (eid, y), ms in occ_err.items():
        exp_w.add(("OCC_ERROR", tuple(ms), eid, y))
    if exp_corrected:
        exp_w.add(("CUM_CORRECTED", tuple(sorted(exp_corrected))))
    got_w = set()
    for w in d["warnings"]:
        if w["code"] == "OCC_MISMATCH":
            got_w.add(("OCC_MISMATCH", w["month"], w["entity"], w["year"]))
        elif w["code"] == "OCC_ERROR":
            got_w.add(("OCC_ERROR", tuple(w["months"]), w["entity"], w["year"]))
        elif w["code"] == "CUM_CORRECTED":
            got_w.add(("CUM_CORRECTED", tuple(sorted(w["entities"]))))
        elif w["code"] in ("ADR_MISMATCH", "BASE_MONTH_DIFF", "YEAR_DIFF"):
            got_w.add((w["code"],))
    if exp_w != got_w:
        bad.append(f"경고 다름: 파서에만 {sorted(got_w - exp_w)} / 계산에만 {sorted(exp_w - got_w)}")

    # 개별 기대값(저장소 밖 파일)
    if expect:
        byname = {norm(e["name"]): e for e in ents}
        if expect.get("baseMonth") not in (None, base):
            bad.append(f"기대 기준월 {expect['baseMonth']} / 파서 {base}")
        if expect.get("warningCount") not in (None, len(d["warnings"])):
            bad.append(f"기대 경고 수 {expect['warningCount']} / 파서 {len(d['warnings'])}")
        for name, want in expect.get("cumulative", {}).items():
            e = byname[norm(name)]
            got = d["cumulative"][e["id"]]
            for key, v in want.items():
                k, s, y = key.split(".") if key.count(".") == 2 else (key.split(".")[0], None, key.split(".")[1])
                gv = got[k][s][y] if s else got[k][y]
                tol = 0.0005 if k == "occ" else 0.5
                if (v is None) != (gv is None) or (v is not None and abs(gv - v) > tol):
                    bad.append(f"기대 누계 {name} {key}: 기대 {v} / 파서 {gv}")
        for want in expect.get("warnings", []):
            hit = [w for w in d["warnings"] if w["code"] == want["code"]
                   and ("entity" not in want or norm(byname[norm(want["entity"])]["id"]) == norm(w.get("entity")))
                   and ("month" not in want or want["month"] == w.get("month"))
                   and ("year" not in want or want["year"] == w.get("year"))]
            if not hit:
                bad.append(f"기대 경고 없음: {want}")

    print(f"대조 값 {checked:,}개, 경고 {len(d['warnings'])}건, 다른 곳 {len(bad)}개")
    for b in bad[:25]:
        print("  ", b)
    sys.exit(1 if bad else 0)


main()
