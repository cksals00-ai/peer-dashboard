"""엑셀 리더 전 칸 대조: openpyxl(data_only) 값 vs node 덤프.
사용법: python3.12 -I tests/py/compare_cells.py <엑셀.xlsx> <node_dump.json>
빈 칸('' 포함)은 양쪽 모두 무시, 날짜는 엑셀 일련번호로 바꿔 비교한다."""
import datetime as dt
import json
import sys

import openpyxl
from openpyxl.utils.datetime import to_excel


def norm_openpyxl(c):
    v = c.value
    if v is None or (isinstance(v, str) and v == ""):
        return None
    if c.data_type == "e":
        return ("e", str(v))
    if isinstance(v, bool):
        return ("b", v)
    if isinstance(v, (dt.datetime, dt.date, dt.time, dt.timedelta)):
        return ("n", float(to_excel(v)))
    if isinstance(v, (int, float)):
        return ("n", float(v))
    return ("s", str(v))


def norm_node(t, v):
    if t == "s" and v == "":
        return None
    if t == "n":
        return ("n", float(v))
    if t == "b":
        return ("b", bool(v))
    return (t if t != "d" else "s", v)


def main():
    xlsx, dump = sys.argv[1], sys.argv[2]
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    node = json.load(open(dump, encoding="utf-8"))
    if wb.sheetnames != node["sheetNames"]:
        print("시트 이름·순서 다름", wb.sheetnames, node["sheetNames"])
        sys.exit(1)
    total, bad = 0, []
    for ws in wb.worksheets:
        ncells = node["cells"][ws.title]
        seen = set()
        for row in ws.iter_rows():
            for c in row:
                exp = norm_openpyxl(c)
                if exp is None:
                    continue
                total += 1
                seen.add(c.coordinate)
                got = ncells.get(c.coordinate)
                got = norm_node(*got) if got else None
                if got != exp:
                    bad.append(f"{ws.title}!{c.coordinate}: openpyxl={exp!r} node={got!r}")
        for r, (t, v) in ncells.items():
            if r not in seen and norm_node(t, v) is not None:
                bad.append(f"{ws.title}!{r}: node에만 있음 {t}={v!r}")
    print(f"대조 칸 {total:,}개, 다른 칸 {len(bad)}개")
    for b in bad[:20]:
        print("  ", b)
    sys.exit(1 if bad else 0)


main()
