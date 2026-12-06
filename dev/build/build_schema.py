#!/usr/bin/env python3
"""从 liblcf 的 CSV 表生成结构化 schema 数据。

输入：dev/build/inputs/liblcf-csv/*.csv（liblcf 格式表的快照，随仓库走）
输出：.work/schema/*.json

codes.json（指令码↔名）需要 liblcf 的 eventcommand.h，该文件不在本仓库内；
若它不可用，则沿用 dev/build/inputs/codes.json（已生成好的快照）。
"""
import csv, json, os, re, sys

REF = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(REF))
CSV = os.path.join(REF, "inputs", "liblcf-csv")
OUT = os.path.join(ROOT, ".work", "schema")
SNAPSHOT = os.path.join(REF, "inputs")
os.makedirs(OUT, exist_ok=True)

# 1) codes：优先读 liblcf 头文件；没有则用快照
hdr_path = os.environ.get("LIBLCF_EVENTCOMMAND_H")
codes = None
if hdr_path and os.path.exists(hdr_path):
    hdr = open(hdr_path, encoding="utf-8").read()
    enum_block = re.search(r"enum class Code \{(.*?)\};", hdr, re.S).group(1)
    codes = [{"name": m.group(1), "code": int(m.group(2))}
             for m in re.finditer(r"(\w+)\s*=\s*(\d+)\s*,", enum_block)]
    codes.sort(key=lambda x: x["code"])
if codes is None:
    codes = json.load(open(os.path.join(SNAPSHOT, "codes.json"), encoding="utf-8"))
    print("codes: 使用快照 dev/build/inputs/codes.json（设置 LIBLCF_EVENTCOMMAND_H 可从头文件重建）")
json.dump(codes, open(os.path.join(OUT, "codes.json"), "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)

# 2) fields.csv
fields = {}
with open(os.path.join(CSV, "fields.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        s = row["Structure"]
        fields.setdefault(s, []).append({
            "field": row["Field"],
            "index": row["Index"],
            "type": row["Type"],
            "default": row["Default Value"],
            "size": row["Size Field?"],
            "persist": row["PersistIfDefault"],
            "is2k3": row["Is2k3"],
            "comment": row["Comment"],
        })
json.dump(fields, open(os.path.join(OUT, "fields.json"), "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)

# 3) enums.csv  (format: Enum,Entry,Value,?)
enums = {}
with open(os.path.join(CSV, "enums.csv"), encoding="utf-8") as f:
    rdr = csv.reader(f)
    header = next(rdr)
    for row in rdr:
        if not row:
            continue
        enums.setdefault(row[0], []).append(row[1:])
json.dump({"_header": header, "enums": enums},
          open(os.path.join(OUT, "enums_raw.json"), "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)

# 4) structs.csv
structs = []
with open(os.path.join(CSV, "structs.csv"), encoding="utf-8") as f:
    for row in csv.DictReader(f):
        structs.append({
            "file": row["Type"],
            "structure": row["Structure"],
            "base": row["Base"],
            "has_index": row["Index available?"],
        })
json.dump(structs, open(os.path.join(OUT, "structs.json"), "w", encoding="utf-8"),
          ensure_ascii=False, indent=1)

# 5) constants / flags raw
for name in ("constants", "flags"):
    rows = list(csv.reader(open(os.path.join(CSV, name + ".csv"), encoding="utf-8")))
    json.dump(rows, open(os.path.join(OUT, name + ".json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)

print("codes:", len(codes), "| field-structures:", len(fields),
      "| enum-groups:", len(enums), "| structs:", len(structs))
print("wrote", OUT)
