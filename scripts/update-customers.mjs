/**
 * =============================================================================
 *  CAP NHAT KHACH DA NHAP TU EXCEL  (ban 3 — sua loi connection pool)
 * =============================================================================
 *
 *  Chay THU:   node scripts/update-customers.mjs
 *  Ghi THAT:   node scripts/update-customers.mjs --commit
 *
 *  🔧 SUA SO VOI BAN 2:
 *    • DUNG DIRECT_URL (cong 5432) thay vi DATABASE_URL (cong 6543 pgbouncer).
 *      DATABASE_URL co connection_limit=1 -> ban 2 ban 50 lenh SONG SONG
 *      -> "Timed out fetching a new connection from the connection pool".
 *      Giong het ly do backup.ps1 phai dung DIRECT_URL.
 *    • Ghi theo TRANSACTION tung lo 100 dong -> 1 ket noi, khong vo pool.
 *    • CHAY LAI DUOC nhieu lan — moi lan deu ghi de dung gia tri, khong hong.
 *
 *  SUA 6 TRUONG cho khach source = "excel-cu":
 *    totalSpent · orderCount · lastOrderAt · segment · profileScore
 *    · birthdayRefused  (🔴 sua loi "khach tu choi cho sinh nhat" SAI su that)
 *
 *  ⚠️ CHAY .\scripts\backup.ps1 TRUOC KHI --commit
 * =============================================================================
 */

import { PrismaClient } from "@prisma/client"
import fs from "fs"
import path from "path"

/* ---------- Doc DIRECT_URL tu .env (Node khong tu doc) ---------- */
function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.join(process.cwd(), f)
    if (!fs.existsSync(p)) continue
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, "")
      }
    }
  }
}
loadEnv()

const DB_URL = process.env.DIRECT_URL || process.env.DATABASE_URL
if (!DB_URL) {
  console.error("\n[LOI] Khong tim thay DIRECT_URL hay DATABASE_URL trong .env\n")
  process.exit(1)
}
if (!process.env.DIRECT_URL) {
  console.warn("\n[CANH BAO] Khong thay DIRECT_URL — dung DATABASE_URL.")
  console.warn("           Neu bao loi connection pool, hay them DIRECT_URL vao .env\n")
}

const prisma = new PrismaClient({ datasources: { db: { url: DB_URL } } })

const COMMIT = process.argv.includes("--commit")
const CSV = path.join(process.cwd(), "scripts", "khach-hang-sach.csv")
const BATCH = 100 // moi transaction 100 dong — 1 ket noi duy nhat

const v = (n) => Number(n).toLocaleString("vi-VN")

/* ---------- Cong thuc cham diem — COPY Y HET lib/customer-profile.ts ---------- */
const W = { phone: 30, name: 25, birthday: 20, address: 15, facebook: 6, email: 4 }
const filled = (x) => (typeof x === "string" ? x.trim().length > 0 : Boolean(x))

function calcProfileScore(c) {
  let s = 0
  if (filled(c.phone)) s += W.phone
  if (filled(c.name)) s += W.name
  if (filled(c.birthday) || c.birthdayRefused) s += W.birthday
  if (filled(c.address)) s += W.address
  if (filled(c.facebook)) s += W.facebook
  if (filled(c.email)) s += W.email
  return Math.min(s, 100)
}

/* ---------- Doc CSV ---------- */
function parseCSV(text) {
  const rows = []
  let row = [], field = "", inQ = false
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false }
      else field += c
    } else {
      if (c === '"') inQ = true
      else if (c === ",") { row.push(field); field = "" }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = "" }
      else if (c !== "\r") field += c
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row) }
  const head = rows.shift().map((h) => h.trim())
  return rows.filter((r) => r.some((x) => x.trim() !== ""))
             .map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? "").trim()])))
}

async function main() {
  console.log("\n" + "=".repeat(64))
  console.log(COMMIT ? "  CHE DO: GHI THAT VAO DATABASE" : "  CHE DO: CHAY THU — khong ghi gi")
  console.log(`  Ket noi: ${process.env.DIRECT_URL ? "DIRECT_URL (cong 5432) ✓" : "DATABASE_URL"}`)
  console.log("=".repeat(64))

  if (!fs.existsSync(CSV)) {
    console.error(`\n[LOI] Khong thay ${CSV}\n`)
    process.exit(1)
  }

  const rows = parseCSV(fs.readFileSync(CSV, "utf8"))
  if (!("totalSpent" in (rows[0] || {}))) {
    console.error("\n[LOI] File CSV KHONG CO cot 'totalSpent' -> ban CU. Tai lai ban moi.\n")
    process.exit(1)
  }
  console.log(`\n  Doc ${v(rows.length)} khach tu CSV ✓`)

  const inDb = await prisma.customer.findMany({
    where: { source: "excel-cu" },
    select: {
      id: true, phone: true, name: true, birthday: true,
      birthdayRefused: true, address: true, facebook: true, email: true,
    },
  })
  console.log(`  Khach 'excel-cu' trong DB: ${v(inDb.length)}`)

  if (inDb.length === 0) {
    console.error("\n[LOI] Khong co khach nao source='excel-cu'.\n")
    process.exit(1)
  }

  const map = new Map(rows.map((r) => [r.phone, r]))
  const jobs = []
  let khongKhop = 0, tongTien = 0, suaRefused = 0, good = 0
  const seg = {}
  const dist = { "0-44": 0, "45-64": 0, "65-74": 0, "75-84": 0, "85-100": 0 }

  for (const c of inDb) {
    const r = map.get(c.phone)
    if (!r) { khongKhop++; continue }

    // 🔴 Khong co sinh nhat != khach tu choi. Ta CHUA HOI ho bao gio.
    //    De false -> lan sau khach quay lai, POS EP nhan vien hoi.
    const birthdayRefused = false
    if (c.birthdayRefused && !c.birthday) suaRefused++

    const profileScore = calcProfileScore({
      phone: c.phone, name: c.name, birthday: c.birthday,
      birthdayRefused, address: c.address,
      facebook: c.facebook, email: c.email,
    })

    const totalSpent = parseInt(r.totalSpent) || 0
    tongTien += totalSpent
    seg[r.segment] = (seg[r.segment] || 0) + 1
    if (profileScore >= 75) good++
    if (profileScore < 45) dist["0-44"]++
    else if (profileScore < 65) dist["45-64"]++
    else if (profileScore < 75) dist["65-74"]++
    else if (profileScore < 85) dist["75-84"]++
    else dist["85-100"]++

    jobs.push({
      id: c.id,
      data: {
        totalSpent,
        orderCount: parseInt(r.orderCount) || 0,
        lastOrderAt: r.lastOrderAt ? new Date(r.lastOrderAt + "T00:00:00Z") : null,
        segment: r.segment || "NEW",
        profileScore,
        birthdayRefused,
      },
    })
  }

  console.log("\n  --- SE CAP NHAT ---")
  console.log(`    So khach          : ${v(jobs.length)}`)
  console.log(`    Khong khop CSV    : ${v(khongKhop)}`)
  console.log(`    Tong doanh thu LS : ${v(tongTien)} d`)
  console.log(`    Phan khuc         :`, JSON.stringify(seg))
  console.log(`\n    🔴 Sua "khach tu choi cho sinh nhat" SAI: ${v(suaRefused)} khach`)
  console.log(`       -> lan sau quay lai, POS se EP nhan vien HOI sinh nhat`)
  console.log("\n    DIEM HO SO sau khi tinh lai:")
  for (const [k, n] of Object.entries(dist)) {
    console.log(`      ${k.padEnd(7)}: ${String(v(n)).padStart(8)}`)
  }
  console.log(`\n    HO SO DAY DU (>=75): ${v(good)}/${v(jobs.length)} = ${Math.round(good / jobs.length * 100)}%`)

  if (!COMMIT) {
    console.log("\n" + "=".repeat(64))
    console.log("  CHAY THU — CHUA GHI GI.")
    console.log("  Neu dung, chay: node scripts/update-customers.mjs --commit")
    console.log("=".repeat(64) + "\n")
    return
  }

  /* ---------- GHI: transaction tung lo, KHONG chay song song ---------- */
  console.log("\n  Dang cap nhat (theo lo 100, dung 1 ket noi)...")
  const t0 = Date.now()
  let done = 0

  for (let i = 0; i < jobs.length; i += BATCH) {
    const chunk = jobs.slice(i, i + BATCH)
    await prisma.$transaction(
      chunk.map((j) => prisma.customer.update({ where: { id: j.id }, data: j.data }))
    )
    done += chunk.length
    const pct = Math.round((done / jobs.length) * 100)
    const sec = Math.round((Date.now() - t0) / 1000)
    process.stdout.write(`\r    ${v(done)}/${v(jobs.length)}  (${pct}%)  ${sec}s   `)
  }

  const [tot, agg, g] = await Promise.all([
    prisma.customer.count(),
    prisma.customer.aggregate({ _sum: { totalSpent: true } }),
    prisma.customer.count({ where: { profileScore: { gte: 75 } } }),
  ])

  console.log("\n\n" + "=".repeat(64))
  console.log(`  XONG. Da cap nhat ${v(done)} khach trong ${Math.round((Date.now() - t0) / 1000)}s.`)
  console.log(`  Tong khach          : ${v(tot)}`)
  console.log(`  Doanh thu lich su   : ${v(agg._sum.totalSpent || 0)} d`)
  console.log(`  Ho so day du (>=75) : ${v(g)}  (${Math.round(g / tot * 100)}%)`)
  console.log("=".repeat(64) + "\n")
}

main()
  .catch((e) => {
    console.error("\n\n[LOI]", e.message)
    console.error("\n  Neu van loi connection pool: chay lai lenh nay.")
    console.error("  Script CHAY LAI DUOC — nhung dong da ghi se duoc ghi de dung gia tri.\n")
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
