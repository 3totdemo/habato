#!/usr/bin/env python3
"""
BỘ KIỂM TRA TRUY VẤN PRISMA — hiểu cấu trúc lồng nhau

Vì sao cần: TypeScript chỉ bắt được lỗi Prisma khi client đã sinh đúng.
Chỗ nào lỡ dùng `as any` là lá chắn tắt, lỗi trôi thẳng ra production
(đúng như sự cố trang Đơn đặt).

Công cụ này đọc schema.prisma thành cấu trúc thật, rồi duyệt từng câu
db.<model>.<method>({...}) — bám theo NGỮ CẢNH MODEL khi đi vào include/select
lồng nhau, nên không báo giả như cách quét bằng biểu thức thường.
"""
import io, os, re, sys, json

ROOT = sys.argv[1] if len(sys.argv) > 1 else "."

# ══════════════════ 1. ĐỌC SCHEMA ══════════════════
schema = io.open(os.path.join(ROOT, "prisma/schema.prisma"), encoding="utf-8").read()
schema = re.sub(r'^\s*//.*$', '', schema, flags=re.M)   # bỏ chú thích
schema = re.sub(r'^\s*///.*$', '', schema, flags=re.M)

ENUMS = set(re.findall(r'^enum (\w+) \{', schema, re.M))
MODELS = {}          # model -> { field -> ("scalar"|target_model, is_list) }

for m in re.finditer(r'^model (\w+) \{([\s\S]*?)^\}', schema, re.M):
    name, body = m.group(1), m.group(2)
    fields = {}
    for line in body.split("\n"):
        line = line.strip()
        if not line or line.startswith("@@") or line.startswith("//"):
            continue
        mm = re.match(r'(\w+)\s+(\w+)(\[\])?(\?)?', line)
        if not mm:
            continue
        fname, ftype, is_list = mm.group(1), mm.group(2), bool(mm.group(3))
        if ftype in ENUMS or ftype[0].islower() or ftype in (
            "String", "Int", "Float", "Boolean", "DateTime", "Json", "Decimal", "BigInt", "Bytes"
        ):
            fields[fname] = ("scalar", is_list)
        else:
            fields[fname] = (ftype, is_list)   # quan hệ
    MODELS[name] = fields

# tên delegate ở code: db.productUnit -> ProductUnit
DELEGATE = {n[0].lower() + n[1:]: n for n in MODELS}

# ══════════════════ 2. TÁCH KHỐI NGOẶC CÂN BẰNG ══════════════════
def grab_block(s, i):
    """i trỏ vào '{'. Trả về (nội_dung, chỉ_số_sau_dấu_đóng)."""
    assert s[i] == "{"
    depth, j, in_str, esc, tick = 0, i, None, False, 0
    while j < len(s):
        c = s[j]
        if in_str:
            if esc: esc = False
            elif c == "\\": esc = True
            elif c == in_str: in_str = None
        else:
            if c in "\"'`": in_str = c
            elif c == "{": depth += 1
            elif c == "}":
                depth -= 1
                if depth == 0:
                    return s[i+1:j], j+1
        j += 1
    return s[i+1:], len(s)

def top_keys(block):
    """Các khoá ở cấp NGOÀI CÙNG của một khối object, kèm vị trí giá trị."""
    out, i, depth, in_str, esc = [], 0, 0, None, False
    while i < len(block):
        c = block[i]
        if in_str:
            if esc: esc = False
            elif c == "\\": esc = True
            elif c == in_str: in_str = None
            i += 1; continue
        if c in "\"'`": in_str = c; i += 1; continue
        if c in "{[(": depth += 1; i += 1; continue
        if c in "}])": depth -= 1; i += 1; continue
        if depth == 0:
            mm = re.match(r'\s*(\w+)\s*:', block[i:])
            if mm:
                out.append((mm.group(1), i + mm.end()))
                i += mm.end(); continue
        i += 1
    return out

# ══════════════════ 3. DUYỆT include/select THEO NGỮ CẢNH ══════════════════
PSEUDO = {"select","include","where","orderBy","take","skip","distinct","cursor",
          "_count","_sum","_avg","_min","_max","by","having","data","create","update",
          "connect","connectOrCreate","some","every","none","is","isNot","AND","OR","NOT",
          "equals","in","notIn","lt","lte","gt","gte","contains","startsWith","endsWith",
          "mode","not","set","increment","decrement","createMany","updateMany","deleteMany",
          "upsert","delete","disconnect","push","omit","relationLoadStrategy"}

problems = []

def walk(block, model, path, file):
    """Kiểm mọi khoá trong include/select của `model`."""
    if model not in MODELS:
        return
    for key, vpos in top_keys(block):
        if key in ("select", "include"):
            j = block.find("{", vpos)
            if j == -1: continue
            inner, _ = grab_block(block, j)
            walk(inner, model, path, file)     # cùng model
            continue
        if key in PSEUDO:
            continue
        f = MODELS[model].get(key)
        if f is None:
            problems.append((file, f"{path}.{key}", model, key))
            continue
        target = f[0]
        if target != "scalar":
            j = block.find("{", vpos)
            if j != -1 and block[vpos:j].strip() in ("", "{"):
                inner, _ = grab_block(block, j)
                walk(inner, target, f"{path}.{key}", file)   # ĐỔI ngữ cảnh

CALL = re.compile(r'\b(?:db|tx|client|prisma)\.(\w+)\.(findMany|findUnique|findFirst|'
                  r'findUniqueOrThrow|findFirstOrThrow|create|update|upsert|aggregate|groupBy)\s*\(')

scanned = 0
for base in ["actions", "app", "lib"]:
    d = os.path.join(ROOT, base)
    if not os.path.isdir(d): continue
    for dp, _, fns in os.walk(d):
        for fn in fns:
            if not fn.endswith((".ts", ".tsx")): continue
            path = os.path.join(dp, fn)
            s = io.open(path, encoding="utf-8", newline="").read()
            # Bỏ chú thích — nếu không, chữ trong "// ... TÙY CHỌN:" bị đọc
            # nhầm thành tên trường (đúng cảnh báo giả vừa gặp)
            s = re.sub(r'//[^\n]*', '', s)
            s = re.sub(r'/\*[\s\S]*?\*/', '', s)
            rel = os.path.relpath(path, ROOT)
            for m in CALL.finditer(s):
                delegate, method = m.group(1), m.group(2)
                model = DELEGATE.get(delegate)
                if not model: continue
                j = s.find("{", m.end() - 1)
                if j == -1: continue
                blk, _ = grab_block(s, j)
                scanned += 1
                for key, vpos in top_keys(blk):
                    if key in ("include", "select"):
                        k = blk.find("{", vpos)
                        if k == -1: continue
                        inner, _ = grab_block(blk, k)
                        walk(inner, model, f"{model}.{key}", rel)

print(f"Đã soi {scanned} câu truy vấn Prisma trên {len(MODELS)} model.\n")
if not problems:
    print("✅ KHÔNG có include/select nào trỏ vào trường không tồn tại.")
else:
    print(f"🔴 {len(problems)} chỗ SAI THẬT:\n")
    seen = set()
    for f, p, model, key in problems:
        k = (f, p)
        if k in seen: continue
        seen.add(k)
        print(f"  ✗ {f}")
        print(f"      {p}   →  model {model} KHÔNG có trường '{key}'")
