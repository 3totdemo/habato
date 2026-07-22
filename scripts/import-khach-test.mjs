/**
 * =============================================================================
 *  NHAP DANH SACH KHACH TEST — habato
 * =============================================================================
 *
 *  Chay THU (khong ghi gi — LUON chay cai nay truoc):
 *      node scripts/import-khach-test.mjs
 *
 *  Ghi THAT vao database:
 *      node scripts/import-khach-test.mjs --commit
 *
 *  Xoa toan bo khach test (khi test xong):
 *      node scripts/import-khach-test.mjs --xoa
 *
 *  ---------------------------------------------------------------------------
 *  NGUYEN TAC AN TOAN
 *   1. Moi khach nhap vao deu duoc danh dau  source = "test-csv"
 *      -> xoa sach bang 1 lenh, khong dung nham khach that.
 *   2. SDT da co trong he thong -> BO QUA, khong ghi de.
 *   3. Dung DIRECT_URL (cong 5432), khong di qua pgbouncer.
 *   4. Cong thuc phan khuc & diem ho so COPY DUNG tu lib/customer-segment.ts
 *      va lib/customer-profile.ts — so lieu tren web se khop.
 * =============================================================================
 */

import { PrismaClient } from "@prisma/client"
import fs from "fs"
import path from "path"

const COMMIT = process.argv.includes("--commit")
const XOA = process.argv.includes("--xoa")
const CSV = path.join(process.cwd(), "scripts", "khach-hang-test.csv")
const CHUNK = 200
const NGUON = "test-csv" // dau nhan de xoa sach ve sau

// Bulk script -> dung DIRECT_URL (cong 5432). Cong 6543 co connection_limit=1.
const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } },
})

/* ══════════ Cong thuc COPY tu lib/customer-segment.ts ══════════ */
const R = {
  VIP_SPENT: 40_000_000,
  VIP_ORDERS: 3,
  LOYAL_ORDERS: 2,
  LOYAL_DAYS: 365,
  ACTIVE_DAYS: 180,
  AT_RISK_DAYS: 365,
  NEW_DAYS: 180,
}
const daysSince = (d) => (!d ? Infinity : Math.floor((Date.now() - d.getTime()) / 86_400_000))

function calcSegment({ totalSpent, orderCount, lastOrderAt }) {
  const days = daysSince(lastOrderAt)
  if (orderCount === 0) return "NEW"
  if (days > R.AT_RISK_DAYS) return "CHURNED"
  if (totalSpent >= R.VIP_SPENT || orderCount >= R.VIP_ORDERS) return "VIP"
  if (days > R.ACTIVE_DAYS) return "AT_RISK"
  if (orderCount >= R.LOYAL_ORDERS && days <= R.LOYAL_DAYS) return "LOYAL"
  if (orderCount === 1 && days <= R.NEW_DAYS) return "NEW"
  return "ACTIVE"
}

/* ══════════ Cong thuc COPY tu lib/customer-profile.ts ══════════ */
const W = { phone: 30, name: 25, birthday: 20, address: 15, facebook: 6, email: 4 }
const co = (v) => (typeof v === "string" ? v.trim().length > 0 : Boolean(v))

function calcProfileScore(c) {
  let s = 0
  if (co(c.phone)) s += W.phone
  if (co(c.name)) s += W.name
  if (co(c.birthday) || c.birthdayRefused) s += W.birthday
  if (co(c.address)) s += W.address
  if (co(c.facebook)) s += W.facebook
  if (co(c.email)) s += W.email
  return s
}

/* ══════════ Doc CSV (ho tro dau phay trong dau nhay kep) ══════════ */
function parseCSV(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const rows = []
  let row = [], field = "", inQ = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false
      } else field += c
    } else if (c === '"') inQ = true
    else if (c === ",") { row.push(field); field = "" }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = "" }
    else if (c !== "\r") field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }

  const head = rows.shift().map((h) => h.trim())
  return rows
    .filter((r) => r.some((v) => v.trim() !== ""))
    .map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])))
}

const vn = (n) => n.toLocaleString("vi-VN")
const line = (c = "=") => console.log(c.repeat(64))

/* ══════════════════════════ CHAY ══════════════════════════ */
async function main() {
  /* ---------- Che do XOA ---------- */
  if (XOA) {
    const n = await prisma.customer.count({ where: { source: NGUON } })
    if (n === 0) { console.log("\n  Khong co khach test nao trong he thong.\n"); return }
    const r = await prisma.customer.deleteMany({ where: { source: NGUON } })
    console.log(`\n  Da xoa ${vn(r.count)} khach test (source="${NGUON}").\n`)
    return
  }

  line()
  console.log(COMMIT ? "  CHE DO: GHI THAT VAO DATABASE" : "  CHE DO: CHAY THU (khong ghi gi)")
  line()

  if (!fs.existsSync(CSV)) {
    console.error(`\n[LOI] Khong thay file: ${CSV}`)
    console.error("      Dat khach-hang-test.csv vao thu muc scripts/\n")
    process.exit(1)
  }

  const rows = parseCSV(fs.readFileSync(CSV, "utf8"))
  console.log(`\n  Doc duoc ${vn(rows.length)} khach tu CSV`)

  /* ---------- Doi chieu voi khach DA CO ---------- */
  const phones = rows.map((r) => r.phone).filter(Boolean)
  const existing = await prisma.customer.findMany({
    where: { phone: { in: phones } },
    select: { phone: true, name: true },
  })
  const daCo = new Set(existing.map((e) => e.phone))
  const moi = rows.filter((r) => !daCo.has(r.phone))

  console.log(`  Da co trong he thong (BO QUA) : ${vn(rows.length - moi.length)}`)
  console.log(`  KHACH MOI SE NHAP             : ${vn(moi.length)}`)

  /* ---------- Chuan bi ---------- */
  const seg = {}
  let tongTien = 0, coSN = 0, coDC = 0, khong0d = 0

  const data = moi.map((r) => {
    const birthday = r.birthday ? new Date(r.birthday + "T00:00:00Z") : null
    const lastOrderAt = r.lastOrderAt ? new Date(r.lastOrderAt + "T00:00:00Z") : null
    const orderCount = parseInt(r.orderCount) || 0
    const totalSpent = parseInt(r.totalSpent) || 0

    const segment = calcSegment({ totalSpent, orderCount, lastOrderAt })
    // Da co sinh nhat -> khong bat NV hoi lai o POS.
    // Khong co -> danh dau "da hoi, khach tu choi" de khong tru diem oan.
    const birthdayRefused = !birthday
    const profileScore = calcProfileScore({
      phone: r.phone, name: r.name, birthday, birthdayRefused,
      address: r.address, facebook: null, email: r.email,
    })

    seg[segment] = (seg[segment] || 0) + 1
    tongTien += totalSpent
    if (birthday) coSN++
    if (r.address) coDC++
    if (totalSpent > 0) khong0d++

    return {
      phone: r.phone,
      name: r.name || null,
      birthday,
      birthdayRefused,
      address: r.address || null,
      email: r.email || null,
      note: r.note || null,
      source: NGUON,          // 🔑 dau nhan de xoa sach
      orderCount,
      totalSpent,
      lastOrderAt,
      segment,
      profileScore,
    }
  })

  console.log("\n  --- DU LIEU SE NHAP ---")
  console.log(`    Co sinh nhat        : ${vn(coSN)} / ${vn(data.length)}`)
  console.log(`    Co dia chi          : ${vn(coDC)} / ${vn(data.length)}`)
  console.log(`    Co so tien (>0d)    : ${vn(khong0d)} / ${vn(data.length)}`)
  console.log(`    Tong doanh thu      : ${vn(tongTien)} d`)
  console.log(`    Diem ho so trung binh: ${Math.round(data.reduce((s, d) => s + d.profileScore, 0) / (data.length || 1))}/100`)
  console.log("\n  --- PHAN KHUC ---")
  Object.entries(seg).sort((a, b) => b[1] - a[1])
    .forEach(([k, v]) => console.log(`    ${k.padEnd(9)} ${vn(v)}`))

  console.log("\n  --- 3 DONG MAU ---")
  data.slice(0, 3).forEach((d) =>
    console.log(`    ${d.phone} | ${d.name} | ${d.segment} | ${vn(d.totalSpent)}d | ho so ${d.profileScore}/100`)
  )

  if (!COMMIT) {
    console.log("\n" + "=".repeat(64))
    console.log("  CHAY THU — CHUA GHI GI VAO DATABASE.")
    console.log("  Xem ky so lieu tren. Neu dung, chay lai voi --commit:")
    console.log("      node scripts/import-khach-test.mjs --commit")
    line()
    console.log()
    return
  }

  /* ---------- GHI THAT ---------- */
  console.log("\n  Dang ghi...")
  let done = 0
  for (let i = 0; i < data.length; i += CHUNK) {
    const res = await prisma.customer.createMany({
      data: data.slice(i, i + CHUNK),
      skipDuplicates: true,   // lop chan cuoi
    })
    done += res.count
    process.stdout.write(`\r    Da ghi ${vn(done)} / ${vn(data.length)}`)
  }
  console.log("\n")

  const tong = await prisma.customer.count()
  line()
  console.log(`  XONG. Da them ${vn(done)} khach test.`)
  console.log(`  Tong khach trong he thong: ${vn(tong)}`)
  console.log(`  Xoa het khi test xong: node scripts/import-khach-test.mjs --xoa`)
  line()
  console.log()
}

main()
  .catch((e) => { console.error("\n[LOI]", e.message); process.exit(1) })
  .finally(() => prisma.$disconnect())
