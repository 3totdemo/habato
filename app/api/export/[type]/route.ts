import { NextRequest, NextResponse } from "next/server"
import ExcelJS from "exceljs"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { logAction } from "@/actions/audit"
import { SHOP } from "@/lib/shop-config"

/**
 * ==========================================================================
 * XUẤT EXCEL — /api/export/[type]
 * ==========================================================================
 *   /api/export/customers  → Danh sách khách hàng
 *   /api/export/orders     → Đơn hàng bán (kèm chi tiết từng máy)
 *   /api/export/inventory  → Kho / IMEI
 *
 * 🔒 CHỈ OWNER. Tệp khách hàng là tài sản giá trị nhất của shop —
 *    nhân viên nghỉ việc mà cầm được nó là mang cả tệp khách sang shop đối thủ.
 *
 * ⚠️ QUYỀN PHẢI CHẶN NGAY TRONG FILE NÀY.
 *    middleware.ts có matcher LOẠI TRỪ /api → route này KHÔNG đi qua middleware.
 *    (Đây đúng là cái bẫy từng làm rate limit trở nên vô nghĩa.)
 *
 * 📝 Mỗi lần xuất đều ghi Nhật ký: ai xuất, lúc nào, bao nhiêu dòng.
 *    Dữ liệu đi ra khỏi shop thì phải có dấu vết.
 */

export const dynamic = "force-dynamic"

/* ---------- Định dạng dùng chung ---------- */
const MONEY = '#,##0" đ"'
const DATE = "dd/mm/yyyy"
const DATETIME = "dd/mm/yyyy hh:mm"

/** Kẻ tiêu đề: nền đậm, chữ trắng, khoá dòng, bật bộ lọc */
function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1)
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 }
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E293B" },
  }
  row.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  row.height = 26

  ws.views = [{ state: "frozen", ySplit: 1 }] // cuộn xuống vẫn thấy tiêu đề
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: ws.columnCount },
  }
}

/** Kẻ viền nhẹ cho toàn bảng */
function styleBody(ws: ExcelJS.Worksheet) {
  ws.eachRow((row, i) => {
    if (i === 1) return
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      }
    })
    if (i % 2 === 0) {
      row.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        }
      })
    }
  })
}

const SEGMENT_VI: Record<string, string> = {
  NEW: "Mới",
  ACTIVE: "Đang hoạt động",
  LOYAL: "Trung thành",
  VIP: "VIP",
  AT_RISK: "Nguy cơ rời bỏ",
  CHURNED: "Đã rời bỏ",
}

const PAY_VI: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Hỗn hợp",
}

const STATUS_VI: Record<string, string> = {
  IN_STOCK: "Còn trong kho",
  SOLD: "Đã bán",
  DAMAGED: "Hỏng",
  RETURNED: "Khách trả",
  RESERVED: "Đang giữ",
}

/* ==========================================================================
 * 1. KHÁCH HÀNG
 * ========================================================================== */
async function buildCustomers(wb: ExcelJS.Workbook) {
  const rows = await db.customer.findMany({
    orderBy: { totalSpent: "desc" },
  })

  const ws = wb.addWorksheet("Khách hàng")
  ws.columns = [
    { header: "Số điện thoại", key: "phone", width: 15 },
    { header: "Tên khách", key: "name", width: 24 },
    { header: "Sinh nhật", key: "birthday", width: 12, style: { numFmt: DATE } },
    { header: "Phân khúc", key: "segment", width: 16 },
    { header: "Số đơn", key: "orderCount", width: 9 },
    { header: "Tổng chi tiêu", key: "totalSpent", width: 16, style: { numFmt: MONEY } },
    { header: "Đang nợ shop", key: "totalDebt", width: 15, style: { numFmt: MONEY } },
    { header: "Nợ quá hạn", key: "overdueDebt", width: 15, style: { numFmt: MONEY } },
    { header: "Mua gần nhất", key: "lastOrderAt", width: 13, style: { numFmt: DATE } },
    { header: "Hồ sơ (%)", key: "profileScore", width: 10 },
    { header: "Địa chỉ", key: "address", width: 30 },
    { header: "Zalo / Facebook", key: "facebook", width: 20 },
    { header: "Email", key: "email", width: 22 },
    { header: "CCCD", key: "cccd", width: 15 },
    { header: "Nguồn khách", key: "source", width: 14 },
    { header: "Ghi chú", key: "note", width: 30 },
    { header: "Ngày tạo", key: "createdAt", width: 13, style: { numFmt: DATE } },
  ]

  for (const c of rows) {
    ws.addRow({
      phone: c.phone,
      name: c.name ?? "",
      birthday: c.birthday ?? null,
      segment: SEGMENT_VI[c.segment] ?? c.segment,
      orderCount: c.orderCount,
      totalSpent: c.totalSpent,
      totalDebt: c.totalDebt,
      overdueDebt: c.overdueDebt,
      lastOrderAt: c.lastOrderAt ?? null,
      profileScore: c.profileScore,
      address: c.address ?? "",
      facebook: c.facebook ?? "",
      email: c.email ?? "",
      cccd: c.cccd ?? "",
      source: c.source ?? "",
      note: c.note ?? "",
      createdAt: c.createdAt,
    })
  }

  styleHeader(ws)
  styleBody(ws)
  return rows.length
}

/* ==========================================================================
 * 2. ĐƠN HÀNG BÁN  (2 sheet: tổng hợp + chi tiết từng máy)
 * ========================================================================== */
async function buildOrders(wb: ExcelJS.Workbook) {
  const orders = await db.order.findMany({
    where: { type: "SALE" },
    orderBy: { createdAt: "desc" },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true } },
      items: {
        include: {
          product: { select: { name: true, sku: true } },
          unit: { select: { imei: true, costPrice: true, condition: true } },
        },
      },
    },
  })

  /* ---------- Sheet 1: Tổng hợp đơn ---------- */
  const ws = wb.addWorksheet("Đơn hàng")
  ws.columns = [
    { header: "Mã đơn", key: "code", width: 15 },
    { header: "Ngày bán", key: "createdAt", width: 17, style: { numFmt: DATETIME } },
    { header: "Khách hàng", key: "cusName", width: 22 },
    { header: "SĐT", key: "cusPhone", width: 14 },
    { header: "Số món", key: "itemCount", width: 9 },
    { header: "Tổng tiền", key: "total", width: 16, style: { numFmt: MONEY } },
    { header: "Đã trả", key: "paid", width: 16, style: { numFmt: MONEY } },
    { header: "Còn nợ", key: "debt", width: 16, style: { numFmt: MONEY } },
    { header: "Hình thức", key: "pay", width: 15 },
    { header: "Hạn trả nợ", key: "dueDate", width: 13, style: { numFmt: DATE } },
    { header: "Nhân viên bán", key: "staff", width: 18 },
    { header: "Chi nhánh", key: "branch", width: 20 },
    { header: "Ghi chú", key: "note", width: 34 },
  ]

  for (const o of orders) {
    // ⚠️ Đọc phòng thủ: nếu schema chưa có paidAmount/dueDate thì coi như trả đủ.
    //    Không để build đỏ chỉ vì tên trường lệch.
    const anyO = o as any
    const paid = typeof anyO.paidAmount === "number" ? anyO.paidAmount : o.total

    ws.addRow({
      code: o.code,
      createdAt: o.createdAt,
      cusName: o.customer?.name ?? "Khách lẻ",
      cusPhone: o.customer?.phone ?? "",
      itemCount: o.items.reduce((s, i) => s + i.qty, 0),
      total: o.total,
      paid,
      debt: o.total - paid,
      pay: PAY_VI[o.paymentMethod] ?? o.paymentMethod,
      dueDate: anyO.dueDate ?? null,
      staff: o.staff?.name ?? "",
      branch: o.branch?.name ?? "",
      note: o.note ?? "",
    })
  }

  // Tô đỏ những đơn còn nợ — nhìn phát thấy ngay
  ws.eachRow((row, i) => {
    if (i === 1) return
    const debt = Number(row.getCell("debt").value) || 0
    if (debt > 0) {
      row.getCell("debt").font = { bold: true, color: { argb: "FFB91C1C" } }
    }
  })

  styleHeader(ws)
  styleBody(ws)

  /* ---------- Sheet 2: Chi tiết từng máy ---------- */
  const ws2 = wb.addWorksheet("Chi tiết máy bán ra")
  ws2.columns = [
    { header: "Mã đơn", key: "code", width: 15 },
    { header: "Ngày bán", key: "date", width: 13, style: { numFmt: DATE } },
    { header: "Khách hàng", key: "cus", width: 22 },
    { header: "SĐT", key: "phone", width: 14 },
    { header: "Sản phẩm", key: "product", width: 30 },
    { header: "Mã hàng", key: "sku", width: 16 },
    { header: "IMEI/Serial", key: "imei", width: 20 },
    { header: "Tình trạng lúc bán", key: "condition", width: 40 },
    { header: "SL", key: "qty", width: 6 },
    { header: "Giá bán", key: "price", width: 15, style: { numFmt: MONEY } },
    { header: "Giá vốn", key: "cost", width: 15, style: { numFmt: MONEY } },
    { header: "Lãi gộp", key: "profit", width: 15, style: { numFmt: MONEY } },
    { header: "Bảo hành (tháng)", key: "warranty", width: 15 },
  ]

  for (const o of orders) {
    for (const it of o.items) {
      const cost = it.unit?.costPrice ?? 0
      ws2.addRow({
        code: o.code,
        date: o.createdAt,
        cus: o.customer?.name ?? "Khách lẻ",
        phone: o.customer?.phone ?? "",
        product: it.product?.name ?? "",
        sku: it.product?.sku ?? "",
        imei: it.unit?.imei ?? "",
        condition: it.unit?.condition ?? "",
        qty: it.qty,
        price: it.price,
        cost: cost || null,
        profit: cost ? it.price * it.qty - cost : null,
        warranty: (it as any).warrantyMonths ?? "",
      })
    }
  }

  ws2.getColumn("imei").alignment = { horizontal: "left" }
  styleHeader(ws2)
  styleBody(ws2)

  return orders.length
}

/* ==========================================================================
 * 3. KHO / IMEI
 * ========================================================================== */
async function buildInventory(wb: ExcelJS.Workbook) {
  const units = await db.productUnit.findMany({
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: {
      product: { select: { name: true, sku: true, salePrice: true } },
      branch: { select: { name: true } },
    },
  })

  const ws = wb.addWorksheet("Kho - IMEI")
  ws.columns = [
    { header: "IMEI/Serial", key: "imei", width: 20 },
    { header: "Sản phẩm", key: "product", width: 30 },
    { header: "Mã hàng", key: "sku", width: 16 },
    { header: "Tình trạng máy", key: "condition", width: 45 },
    { header: "Trạng thái", key: "status", width: 15 },
    { header: "Giá vốn", key: "cost", width: 15, style: { numFmt: MONEY } },
    { header: "Giá bán niêm yết", key: "sale", width: 16, style: { numFmt: MONEY } },
    { header: "Lãi dự kiến", key: "margin", width: 15, style: { numFmt: MONEY } },
    { header: "Chi nhánh", key: "branch", width: 20 },
    { header: "Ngày nhập", key: "createdAt", width: 13, style: { numFmt: DATE } },
    { header: "Số ngày tồn", key: "days", width: 12 },
    { header: "Ngày bán", key: "soldDate", width: 13, style: { numFmt: DATE } },
    { header: "Ghi chú nội bộ", key: "note", width: 30 },
  ]

  const now = Date.now()

  for (const u of units) {
    const days = Math.floor((now - u.createdAt.getTime()) / 86_400_000)
    const sale = u.product?.salePrice ?? 0

    ws.addRow({
      imei: u.imei,
      product: u.product?.name ?? "",
      sku: u.product?.sku ?? "",
      // Máy cũ chưa có condition → lùi về nhãn A/B/C như mọi nơi khác
      condition: u.condition?.trim() || "Chưa ghi tình trạng",
      status: STATUS_VI[u.status] ?? u.status,
      cost: u.costPrice,
      sale: sale || null,
      margin: sale ? sale - u.costPrice : null,
      branch: u.branch?.name ?? "",
      createdAt: u.createdAt,
      days: u.status === "IN_STOCK" ? days : "",
      soldDate: u.soldDate ?? null,
      note: u.note ?? "",
    })
  }

  // Máy tồn quá 90 ngày → tô vàng cảnh báo
  ws.eachRow((row, i) => {
    if (i === 1) return
    const d = Number(row.getCell("days").value) || 0
    if (d > 90) {
      row.getCell("days").font = { bold: true, color: { argb: "FF92400E" } }
      row.getCell("days").fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFEF3C7" },
      }
    }
  })

  ws.getColumn("imei").alignment = { horizontal: "left" }
  styleHeader(ws)
  styleBody(ws)

  return units.length
}

async function buildWarranties(wb: ExcelJS.Workbook) {
  const rows = await db.warranty.findMany({
    orderBy: { receivedAt: "desc" },
    include: { customer: { select: { name: true, phone: true } } },
  })
  const ws = wb.addWorksheet("Bảo hành - Sửa chữa")
  ws.columns = [
    { header: "Mã phiếu", key: "code", width: 16 },
    { header: "Loại", key: "kind", width: 12 },
    { header: "Máy", key: "device", width: 28 },
    { header: "Khách", key: "customer", width: 24 },
    { header: "SĐT", key: "phone", width: 14 },
    { header: "Lỗi / Yêu cầu", key: "issue", width: 40 },
    { header: "Tiền thu", key: "cost", width: 14, style: { numFmt: MONEY } },
    { header: "Giá vốn LK", key: "parts", width: 14, style: { numFmt: MONEY } },
    { header: "Trạng thái", key: "status", width: 14 },
    { header: "Ngày nhận", key: "receivedAt", width: 17, style: { numFmt: DATETIME } },
    { header: "Ngày trả", key: "returnedAt", width: 17, style: { numFmt: DATETIME } },
  ]
  styleHeader(ws)
  rows.forEach((w) => {
    ws.addRow({
      code: w.code,
      kind: w.kind === "WARRANTY" ? "Bảo hành" : "Sửa chữa",
      device: w.deviceName || "—",
      customer: w.customer?.name || "—",
      phone: w.customer?.phone || "",
      issue: w.issue,
      cost: w.cost,
      parts: w.partsCost,
      status: w.status,
      receivedAt: w.receivedAt,
      returnedAt: w.returnedAt || null,
    })
  })
  styleBody(ws)
  return rows.length
}

async function buildPurchases(wb: ExcelJS.Workbook) {
  const rows = await db.purchaseOrder.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      supplier: { select: { name: true } },
      branch: { select: { name: true } },
    },
  })
  const ws = wb.addWorksheet("Nhập hàng")
  ws.columns = [
    { header: "Mã phiếu", key: "code", width: 16 },
    { header: "Nhà cung cấp", key: "supplier", width: 26 },
    { header: "Chi nhánh", key: "branch", width: 20 },
    { header: "Tổng tiền", key: "total", width: 15, style: { numFmt: MONEY } },
    { header: "Đã trả", key: "paid", width: 15, style: { numFmt: MONEY } },
    { header: "Còn nợ", key: "debt", width: 15, style: { numFmt: MONEY } },
    { header: "Hạn trả", key: "due", width: 13, style: { numFmt: DATE } },
    { header: "Ngày nhập", key: "createdAt", width: 17, style: { numFmt: DATETIME } },
    { header: "Ghi chú", key: "note", width: 30 },
  ]
  styleHeader(ws)
  rows.forEach((po) => {
    ws.addRow({
      code: po.code,
      supplier: po.supplier?.name || "(hàng lẻ)",
      branch: po.branch?.name || "—",
      total: po.totalAmount,
      paid: po.paidAmount,
      debt: po.totalAmount - po.paidAmount,
      due: po.dueDate || null,
      createdAt: po.createdAt,
      note: po.note || "",
    })
  })
  styleBody(ws)
  return rows.length
}

async function buildSuppliers(wb: ExcelJS.Workbook) {
  const rows = await db.supplier.findMany({ orderBy: { name: "asc" } })
  const ws = wb.addWorksheet("Nhà cung cấp")
  ws.columns = [
    { header: "Tên NCC", key: "name", width: 26 },
    { header: "SĐT", key: "phone", width: 14 },
    { header: "Địa chỉ", key: "address", width: 34 },
    { header: "Ghi chú", key: "note", width: 30 },
    { header: "Đang dùng", key: "active", width: 12 },
  ]
  styleHeader(ws)
  rows.forEach((s) => {
    ws.addRow({
      name: s.name,
      phone: s.phone || "",
      address: s.address || "",
      note: s.note || "",
      active: s.active ? "Có" : "Ngừng",
    })
  })
  styleBody(ws)
  return rows.length
}

/* ==========================================================================
 * ROUTE
 * ========================================================================== */
export async function GET(
  _req: NextRequest,
  { params }: { params: { type: string } }
) {
  /* ---- 🔒 CHẶN QUYỀN NGAY TẠI ĐÂY (middleware KHÔNG chạy cho /api) ---- */
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: "Chưa đăng nhập" }, { status: 401 })
  }

  const role = (session.user as any).role as string
  if (role !== "OWNER") {
    return NextResponse.json(
      { error: "Chỉ Chủ shop được xuất dữ liệu ra Excel" },
      { status: 403 }
    )
  }

  const type = params.type
  const wb = new ExcelJS.Workbook()
  wb.creator = SHOP.name
  wb.created = new Date()

  let count = 0
  let label = ""

  try {
    if (type === "customers") {
      count = await buildCustomers(wb)
      label = "Khách hàng"
    } else if (type === "orders") {
      count = await buildOrders(wb)
      label = "Đơn hàng bán"
    } else if (type === "inventory") {
      count = await buildInventory(wb)
      label = "Kho / IMEI"
    } else if (type === "backup") {
      const c1 = await buildCustomers(wb)
      const c2 = await buildOrders(wb)
      const c3 = await buildInventory(wb)
      const c4 = await buildWarranties(wb)
      const c5 = await buildPurchases(wb)
      const c6 = await buildSuppliers(wb)
      count = c1 + c2 + c3 + c4 + c5 + c6
      label = "SAO LƯU TOÀN BỘ"
    } else {
      return NextResponse.json(
        { error: "Loại dữ liệu không hợp lệ" },
        { status: 400 }
      )
    }

    /* ---- 📝 Ghi Nhật ký: dữ liệu đi ra khỏi shop phải có dấu vết ---- */
    await logAction({
      action: "EXPORT_EXCEL",
      targetType: "Export",
      detail: `Xuất Excel "${label}" · ${count} dòng`,
    })

    const buffer = await wb.xlsx.writeBuffer()
    const stamp = new Date().toISOString().slice(0, 10)
    const fileName = `${SHOP.filePrefix}_${type}_${stamp}.xlsx`

    return new NextResponse(buffer as any, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (e: any) {
    return NextResponse.json(
      { error: "Lỗi khi xuất file: " + e.message },
      { status: 500 }
    )
  }
}