/**
 * =============================================================================
 *  DI DONG 3 TOT — NHAP KHACH HANG CU TU EXCEL
 * =============================================================================
 *
 *  Chay THU (khong ghi gi vao DB — luon chay cai nay truoc):
 *      node scripts/import-customers.mjs
 *
 *  Ghi THAT vao DB:
 *      node scripts/import-customers.mjs --commit
 *
 *  ─────────────────────────────────────────────────────────────────────────
 *  NGUYEN TAC AN TOAN:
 *   1. KHONG BAO GIO ghi de khach da co trong he thong.
 *      SDT trung -> BO QUA. Khach hien tai cua anh khong bi dong toi.
 *   2. KHONG nhap "tong chi tieu" (totalSpent).
 *      Cot GIA trong file co 4 dinh dang lan lon: "7,310,000" / "25.419"
 *      / "4,1" / "650" -> khong the doan dung. Ghi so sai vao ho so khach
 *      con te hon de trong.
 *   3. Ghi Nhat ky sau khi nhap.
 * =============================================================================
 */

import { PrismaClient } from "@prisma/client"
import fs from "fs"
import path from "path"

const prisma = new PrismaClient()

const COMMIT = process.argv.includes("--commit")
const CSV = path.join(process.cwd(), "scripts", "khach-hang-sach.csv")
const CHUNK = 500

/* ---------- Doc CSV (ho tro dau phay trong dau nhay kep) ---------- */
function parseCSV(text) {
  const rows = []
  let row = [], field = "", inQ = false

  // bo BOM
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)

  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ }
        else inQ = false
      } else field += c
    } else {
      if (c === '"') inQ = true
      else if (c === ",") { row.push(field); field = "" }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = "" }
      else if (c === "\r") { /* bo qua */ }
      else field += c
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row) }

  const head = rows.shift()
  return rows
    .filter((r) => r.length >= head.length && r.some((v) => v.trim() !== ""))
    .map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])))
}

/* ---------- Phan khuc theo do tuoi don gan nhat ---------- */
/**
 * ⚙️ NEU HE THONG CUA ANH CO CONG THUC RIENG (trong actions/customer.ts),
 *    hay gui toi de chinh cho khop. Day chi la quy tac an toan tam thoi.
 */
function guessSegment(lastOrderAt, orderCount) {
  if (!lastOrderAt) return "NEW"
  const days = (Date.now() - lastOrderAt.getTime()) / 86_400_000
  if (days > 365) return "CHURNED"      // hon 1 nam khong quay lai
  if (days > 180) return "AT_RISK"      // 6-12 thang
  if (orderCount >= 3) return "LOYAL"    // mua tu 3 lan
  return "ACTIVE"
}

async function main() {
  console.log("=".repeat(62))
  console.log(COMMIT ? "  CHE DO: GHI THAT VAO DATABASE" : "  CHE DO: CHAY THU (khong ghi gi)")
  console.log("=".repeat(62))

  if (!fs.existsSync(CSV)) {
    console.error(`\n[LOI] Khong thay file: ${CSV}`)
    console.error("      Hay dat khach-hang-sach.csv vao thu muc scripts/\n")
    process.exit(1)
  }

  const rows = parseCSV(fs.readFileSync(CSV, "utf8"))
  console.log(`\n  Doc duoc ${rows.length.toLocaleString("vi-VN")} khach tu file CSV`)

  /* ---------- Doi chieu voi khach DA CO trong DB ---------- */
  const phones = rows.map((r) => r.phone).filter(Boolean)
  const existing = await prisma.customer.findMany({
    where: { phone: { in: phones } },
    select: { phone: true, name: true },
  })
  const existSet = new Set(existing.map((e) => e.phone))

  const moi = rows.filter((r) => !existSet.has(r.phone))
  const trung = rows.filter((r) => existSet.has(r.phone))

  console.log(`  Da co trong he thong (SE BO QUA): ${trung.length}`)
  console.log(`  KHACH MOI SE NHAP               : ${moi.length.toLocaleString("vi-VN")}`)

  if (trung.length > 0) {
    console.log("\n  Cac SDT trung (giu nguyen ban trong he thong, khong ghi de):")
    trung.slice(0, 10).forEach((r) => {
      const cu = existing.find((e) => e.phone === r.phone)
      console.log(`    ${r.phone}  he thong: "${cu?.name ?? ""}"  |  file: "${r.name}"`)
    })
    if (trung.length > 10) console.log(`    ... va ${trung.length - 10} SDT nua`)
  }

  /* ---------- Chuan bi du lieu ---------- */
  let coSinhNhat = 0, coDiaChi = 0, coEmail = 0
  const seg = {}

  const data = moi.map((r) => {
    const birthday = r.birthday ? new Date(r.birthday + "T00:00:00Z") : null
    const lastOrderAt = r.lastOrderAt ? new Date(r.lastOrderAt + "T00:00:00Z") : null
    const orderCount = parseInt(r.orderCount) || 0
    const segment = guessSegment(lastOrderAt, orderCount)

    if (birthday) coSinhNhat++
    if (r.address) coDiaChi++
    if (r.email) coEmail++
    seg[segment] = (seg[segment] || 0) + 1

    return {
      phone: r.phone,
      name: r.name || null,
      birthday,
      // 🔑 Da co sinh nhat -> KHONG bat nhan vien hoi lai o POS
      birthdayRefused: !birthday,
      address: r.address || null,
      email: r.email || null,
      note: r.note || null,
      source: "excel-cu",
      orderCount,
      lastOrderAt,
      segment,
      // ⚠️ totalSpent GIU = 0. Cot gia trong file khong the doc dung.
      //    He thong se tu cong don khi khach mua don TIEP THEO.
    }
  })

  console.log("\n  --- Du lieu se nhap ---")
  console.log(`    Co sinh nhat : ${coSinhNhat.toLocaleString("vi-VN")}`)
  console.log(`    Co dia chi   : ${coDiaChi.toLocaleString("vi-VN")}`)
  console.log(`    Co email     : ${coEmail.toLocaleString("vi-VN")}`)
  console.log("    Phan khuc    :", JSON.stringify(seg))

  console.log("\n  --- 3 dong mau ---")
  data.slice(0, 3).forEach((d) => {
    console.log(`    ${d.phone} | ${d.name} | SN: ${d.birthday?.toISOString().slice(0, 10) ?? "—"} | ${d.segment} | ${d.orderCount} don`)
  })

  if (!COMMIT) {
    console.log("\n" + "=".repeat(62))
    console.log("  CHAY THU — KHONG GHI GI VAO DATABASE.")
    console.log("  Xem ky so lieu tren. Neu dung, chay lai voi --commit:")
    console.log("      node scripts/import-customers.mjs --commit")
    console.log("=".repeat(62) + "\n")
    return
  }

  /* ---------- GHI THAT ---------- */
  console.log("\n  Dang ghi vao database...")
  let done = 0
  for (let i = 0; i < data.length; i += CHUNK) {
    const batch = data.slice(i, i + CHUNK)
    const res = await prisma.customer.createMany({
      data: batch,
      skipDuplicates: true, // 🔒 lop chan cuoi: SDT trung -> bo qua, khong ghi de
    })
    done += res.count
    process.stdout.write(`\r    Da ghi ${done.toLocaleString("vi-VN")} / ${data.length.toLocaleString("vi-VN")}`)
  }
  console.log("\n")

  const tong = await prisma.customer.count()
  console.log("=".repeat(62))
  console.log(`  XONG. Da them ${done.toLocaleString("vi-VN")} khach hang.`)
  console.log(`  Tong khach trong he thong: ${tong.toLocaleString("vi-VN")}`)
  console.log("=".repeat(62) + "\n")
}

main()
  .catch((e) => { console.error("\n[LOI]", e.message); process.exit(1) })
  .finally(() => prisma.$disconnect())
