#!/usr/bin/env python3
"""
KIỂM TRA LUẬT "use server" CỦA NEXT.JS

⚠️ Vì sao cần công cụ RIÊNG: `npx tsc --noEmit` KHÔNG bắt được lỗi này.
   Đây là luật của trình đóng gói Next.js, không phải luật TypeScript.
   Lỗi chỉ lộ ra lúc `npm run build` — tức là muộn.

LUẬT: file có "use server" chỉ được export HÀM ASYNC.
      Hằng số, biến, class, hàm thường → phải để ở lib/.
      (export type / interface thì được, vì kiểu bị xoá lúc biên dịch.)
"""
import io, os, re, sys

ROOT = sys.argv[1] if len(sys.argv) > 1 else "."
bad = []
checked = 0

for base in ["actions", "app", "lib"]:
    d = os.path.join(ROOT, base)
    if not os.path.isdir(d):
        continue
    for dp, _, fns in os.walk(d):
        for fn in fns:
            if not fn.endswith((".ts", ".tsx")):
                continue
            p = os.path.join(dp, fn)
            s = io.open(p, encoding="utf-8", newline="").read()
            if not re.match(r'^\s*["\']use server["\']', s):
                continue
            checked += 1
            rel = os.path.relpath(p, ROOT)
            for m in re.finditer(r'^export\s+(?!async\s+function)([\w]+)([^\n]*)', s, re.M):
                kind = m.group(1)
                if kind in ("type", "interface"):
                    continue          # kiểu bị xoá lúc biên dịch — hợp lệ
                if kind == "default":
                    bad.append((rel, m.group(0).strip()[:70]))
                    continue
                bad.append((rel, m.group(0).strip()[:70]))

print(f'Đã soi {checked} file có "use server".\n')
if not bad:
    print("✅ Không file nào export sai luật.")
else:
    print(f"🔴 {len(bad)} chỗ LÀM GÃY BUILD:\n")
    for p, txt in bad:
        print(f"  ✗ {p}")
        print(f"      {txt}")
    print("\n  → Chuyển những thứ này sang lib/ rồi import vào.")
    sys.exit(1)
