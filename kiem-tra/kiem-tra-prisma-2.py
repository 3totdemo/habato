#!/usr/bin/env python3
"""KIỂM TRA MỞ RỘNG: where / data / orderBy / giá trị enum"""
import io, os, re, sys
ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
sch = io.open(os.path.join(ROOT, "prisma/schema.prisma"), encoding="utf-8").read()
sch = re.sub(r'^\s*///?.*$', '', sch, flags=re.M)

ENUMS = {}
for m in re.finditer(r'^enum (\w+) \{([\s\S]*?)^\}', sch, re.M):
    ENUMS[m.group(1)] = set(re.findall(r'^\s*(\w+)', m.group(2), re.M))

SCALARS = {"String","Int","Float","Boolean","DateTime","Json","Decimal","BigInt","Bytes"}
MODELS, FIELD_ENUM = {}, {}
for m in re.finditer(r'^model (\w+) \{([\s\S]*?)^\}', sch, re.M):
    name, body = m.group(1), m.group(2)
    f = {}
    for line in body.split("\n"):
        line = line.strip()
        if not line or line.startswith("@@"): continue
        mm = re.match(r'(\w+)\s+(\w+)(\[\])?(\?)?', line)
        if not mm: continue
        fn, ft = mm.group(1), mm.group(2)
        if ft in ENUMS:
            f[fn] = "scalar"; FIELD_ENUM[(name, fn)] = ft
        elif ft in SCALARS: f[fn] = "scalar"
        else: f[fn] = ft
    # Prisma sinh khoá ghép cho @@unique([a,b]) với tên "a_b" — hợp lệ
    for u in re.findall(r'@@unique\(\[([^\]]+)\]', body):
        cols = [c.strip() for c in u.split(",")]
        f["_".join(cols)] = "scalar"
    for u in re.findall(r'@@id\(\[([^\]]+)\]', body):
        cols = [c.strip() for c in u.split(",")]
        f["_".join(cols)] = "scalar"
    MODELS[name] = f
DELEG = {n[0].lower()+n[1:]: n for n in MODELS}

def grab(s, i):
    d, j, q, e = 0, i, None, False
    while j < len(s):
        c = s[j]
        if q:
            if e: e = False
            elif c == "\\": e = True
            elif c == q: q = None
        else:
            if c in "\"'`": q = c
            elif c == "{": d += 1
            elif c == "}":
                d -= 1
                if d == 0: return s[i+1:j], j+1
        j += 1
    return s[i+1:], len(s)

def keys(b):
    out, i, d, q, e = [], 0, 0, None, False
    while i < len(b):
        c = b[i]
        if q:
            if e: e = False
            elif c == "\\": e = True
            elif c == q: q = None
            i += 1; continue
        if c in "\"'`": q = c; i += 1; continue
        if c in "{[(": d += 1; i += 1; continue
        if c in "}])": d -= 1; i += 1; continue
        if d == 0:
            mm = re.match(r'\s*(\w+)\s*:', b[i:])
            if mm: out.append((mm.group(1), i+mm.end(), i+mm.start(1))); i += mm.end(); continue
        i += 1
    return out

OPS = {"equals","in","notIn","not","lt","lte","gt","gte","contains","startsWith",
       "endsWith","mode","some","every","none","is","isNot","AND","OR","NOT","set",
       "increment","decrement","multiply","divide","push","connect","disconnect",
       "create","createMany","connectOrCreate","update","upsert","delete","deleteMany",
       "updateMany","select","include","where","data","_count","_sum","_avg","_min","_max",
       "sort","nulls","_relevance","search","every","hasSome","has","hasEvery","isEmpty","omit"}

bad_field, bad_enum = [], []

def walk(b, model, path, file, clause):
    if model not in MODELS: return
    for k, vp, _ks in keys(b):
        if k in OPS:
            j = b.find("{", vp)
            if j != -1 and b[vp:j].strip() in ("", "["):
                inner, _ = grab(b, j); walk(inner, model, path, file, clause)
            continue
        if k in ("null", "undefined", "true", "false") or k[0].isdigit():
            continue
        t = MODELS[model].get(k)
        if t is None:
            bad_field.append((file, f"{path}.{k}", model, k, clause)); continue
        # giá trị enum
        en = FIELD_ENUM.get((model, k))
        if en:
            # Cắt đúng tới khoá kế tiếp cùng cấp — lấy dư là bắt nhầm
            starts = [ks for _, _, ks in keys(b) if ks > vp]
            seg = b[vp:(min(starts) if starts else len(b))]
            for lit in re.findall(r'"([A-Z_][A-Z0-9_]*)"', seg):
                if lit not in ENUMS[en]:
                    bad_enum.append((file, f"{model}.{k}", en, lit))
        if t != "scalar":
            j = b.find("{", vp)
            if j != -1 and b[vp:j].strip() in ("", "["):
                inner, _ = grab(b, j); walk(inner, t, f"{path}.{k}", file, clause)

CALL = re.compile(r'\b(?:db|tx|client|prisma)\.(\w+)\.(\w+)\s*\(')
n = 0
for base in ["actions", "app", "lib"]:
    d0 = os.path.join(ROOT, base)
    if not os.path.isdir(d0): continue
    for dp, _, fns in os.walk(d0):
        for fn in fns:
            if not fn.endswith((".ts", ".tsx")): continue
            p = os.path.join(dp, fn)
            s = io.open(p, encoding="utf-8", newline="").read()
            s = re.sub(r'//[^\n]*', '', s); s = re.sub(r'/\*[\s\S]*?\*/', '', s)
            rel = os.path.relpath(p, ROOT)
            for m in CALL.finditer(s):
                model = DELEG.get(m.group(1))
                if not model: continue
                j = s.find("{", m.end()-1)
                if j == -1: continue
                blk, _ = grab(s, j); n += 1
                for k, vp, _ks in keys(blk):
                    if k in ("where", "data", "orderBy", "create", "update"):
                        jj = blk.find("{", vp)
                        if jj == -1: continue
                        inner, _ = grab(blk, jj)
                        walk(inner, model, f"{model}.{k}", rel, k)

print(f"Đã soi {n} câu truy vấn — mệnh đề where / data / orderBy\n")
if bad_field:
    print(f"🔴 {len(bad_field)} trường KHÔNG TỒN TẠI:\n")
    seen = set()
    for f, p, mo, k, cl in bad_field:
        if (f, p) in seen: continue
        seen.add((f, p)); print(f"  ✗ {f}\n      {p}  →  {mo} không có '{k}'")
else:
    print("✅ Mọi trường trong where/data/orderBy đều tồn tại.")
print()
if bad_enum:
    print(f"🔴 {len(bad_enum)} giá trị ENUM SAI:\n")
    seen = set()
    for f, fld, en, lit in bad_enum:
        if (f, fld, lit) in seen: continue
        seen.add((f, fld, lit)); print(f"  ✗ {f}\n      {fld} = \"{lit}\"  →  enum {en} không có giá trị này")
else:
    print("✅ Mọi giá trị enum đều hợp lệ.")
