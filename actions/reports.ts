"use server"

import { db } from "@/lib/db"
import { endOfDayVN, addDaysVN, startOfDayVN } from "@/lib/date-range"
import { auth } from "@/auth"
import { getScopedBranchIds } from "@/actions/branch"

/**
 * 🔒 ABAC: mọi báo cáo đều lọc theo chi nhánh user được gán
 *    OWNER / ADMIN  → xem tất cả
 *    MANAGER / khác → chỉ chi nhánh mình (Blueprint §3: MANAGER = "◐ (CN)")
 *
 * Hàm dùng chung: trả về mệnh đề where cho Order (đã lọc CN)
 *   null = user không được xem gì
 */
async function getBranchFilter(branchId?: string) {
  const session = await auth()
  if (!session?.user) return null

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return null

  // User cố tình truyền CN không thuộc phạm vi → chặn
  if (branchId && scoped !== null && !scoped.includes(branchId)) return null

  const filter: any = branchId
    ? { branchId }
    : scoped !== null
    ? { branchId: { in: scoped } }
    : {}

  return filter
}

/**
 * 💰 LÃI SỬA CHỮA trong kỳ — NGUỒN DUY NHẤT (dùng chung mọi nơi).
 *    Tính trên phiếu Care+ đã TRẢ MÁY (returnedAt trong khoảng from–to).
 *    revenue = Σ cost ; parts = Σ partsCost ; profit = revenue − parts.
 */
export async function getRepairSummary(
  from: Date,
  to: Date,
  branchId?: string
) {
  const EMPTY = { revenue: 0, parts: 0, profit: 0, count: 0 }

  const session = await auth()
  if (!session?.user) return EMPTY

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return EMPTY
  if (branchId && scoped !== null && !scoped.includes(branchId)) return EMPTY

  const branchIds: string[] | null = branchId ? [branchId] : scoped
  const whereBranch =
    branchIds !== null
      ? {
          OR: [
            { unit: { branchId: { in: branchIds } } },
            { branchId: { in: branchIds } },
          ],
        }
      : {}

  const rows = await db.warranty.findMany({
    where: { returnedAt: { gte: from, lte: to }, ...whereBranch },
    select: { cost: true, partsCost: true },
  })

  const revenue = rows.reduce((s, r) => s + (r.cost ?? 0), 0)
  const parts = rows.reduce((s, r) => s + (r.partsCost ?? 0), 0)
  return { revenue, parts, profit: revenue - parts, count: rows.length }
}

/**
 * 💰 LỢI NHUẬN GỘP = lãi bán máy + lãi sửa. Dùng ở MỌI KPI/Excel/dashboard.
 */
export async function getProfitSummary(
  from: Date,
  to: Date,
  branchId?: string
) {
  const sales = await getSalesReport(from, to, branchId)
  const repair = await getRepairSummary(from, to, branchId)
  return {
    sales,
    repair,
    salesProfit: sales.grossProfit,
    repairProfit: repair.profit,
    totalProfit: sales.grossProfit + repair.profit,
  }
}

/**
 * Báo cáo bán hàng cho khoảng thời gian
 * ĐIỂM ĐẶC BIỆT: Lãi gộp tính TỪNG MÁY (theo costPrice của ProductUnit)
 * Khác KiotViet (chỉ có doanh thu)
 */
export async function getSalesReport(from: Date, to: Date, branchId?: string) {
  const EMPTY = {
    orderCount: 0,
    itemCount: 0,
    totalRevenue: 0,
    totalCost: 0,
    grossProfit: 0,
    grossMargin: 0,
    grossRevenue: 0,
    totalRefund: 0,
    returnCount: 0,
  }

  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return EMPTY

  // ===== 1. ĐƠN BÁN =====
  const orders = await db.order.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      type: "SALE",
      cancelledAt: null,
      ...branchFilter,
    },
    include: {
      items: {
        include: {
          unit: { select: { costPrice: true } },
          product: { select: { name: true } },
        },
      },
    },
  })

  let grossRevenue = 0
  let totalCost = 0
  let itemCount = 0

  for (const order of orders) {
    grossRevenue += order.total
    for (const item of order.items) {
      const cost = item.unit?.costPrice || 0
      totalCost += cost * item.qty
      itemCount += item.qty
    }
  }

  // ===== 2. ĐƠN TRẢ HÀNG (GĐ 2) =====
  // Doanh thu thuần = Bán − Hoàn. Giá vốn máy trả về kho cũng phải trừ ra.
  const returns = await db.order.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      type: "RETURN",
      ...branchFilter,
    },
    include: {
      items: {
        include: { unit: { select: { costPrice: true } } },
      },
    },
  })

  let totalRefund = 0
  let refundCost = 0
  let refundItemCount = 0

  for (const r of returns) {
    totalRefund += r.total
    for (const item of r.items) {
      const cost = item.unit?.costPrice || 0
      refundCost += cost * item.qty
      refundItemCount += item.qty
    }
  }

  // ===== 3. SỐ THUẦN =====
  const totalRevenue = grossRevenue - totalRefund
  const netCost = totalCost - refundCost
  const netItemCount = itemCount - refundItemCount

  const grossProfit = totalRevenue - netCost
  const grossMargin =
    totalRevenue > 0
      ? Number(((grossProfit / totalRevenue) * 100).toFixed(1))
      : 0

  return {
    orderCount: orders.length,
    itemCount: netItemCount,
    totalRevenue, // 💰 doanh thu THUẦN (đã trừ hoàn)
    totalCost: netCost,
    grossProfit,
    grossMargin,
    grossRevenue, // doanh thu gộp (chưa trừ hoàn)
    totalRefund, // tổng tiền đã hoàn khách
    returnCount: returns.length,
  }
}

/**
 * Top model bán chạy trong khoảng thời gian
 */
export async function getTopProducts(
  from: Date,
  to: Date,
  limit = 10,
  branchId?: string
) {
  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return []

  const items = await db.orderItem.groupBy({
    by: ["productId"],
    where: {
      order: {
        createdAt: { gte: from, lte: to },
        type: "SALE",
        cancelledAt: null,
        ...branchFilter,
      },
    },
    _sum: { qty: true, price: true },
    orderBy: { _sum: { qty: "desc" } },
    take: limit,
  })

  const productIds = items.map((i) => i.productId)
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, name: true, sku: true },
  })
  const nameMap = Object.fromEntries(
    products.map((p) => [p.id, { name: p.name, sku: p.sku }])
  )

  return items.map((i) => ({
    productId: i.productId,
    name: nameMap[i.productId]?.name || "—",
    sku: nameMap[i.productId]?.sku || "—",
    qty: i._sum.qty || 0,
    revenue: i._sum.price || 0,
  }))
}

/**
 * Hiệu quả nhân viên: mỗi user bán bao nhiêu đơn, tổng doanh thu
 */
export async function getStaffPerformance(
  from: Date,
  to: Date,
  branchId?: string
) {
  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return []

  const orders = await db.order.groupBy({
    by: ["staffId"],
    where: {
      createdAt: { gte: from, lte: to },
      type: "SALE",
      cancelledAt: null,
      ...branchFilter,
    },
    _count: true,
    _sum: { total: true },
  })

  const staffIds = orders.map((o) => o.staffId).filter(Boolean) as string[]
  const staff = await db.user.findMany({
    where: { id: { in: staffIds } },
    select: { id: true, name: true, role: true },
  })
  const staffMap = Object.fromEntries(
    staff.map((s) => [s.id, { name: s.name, role: s.role }])
  )

  return orders
    .map((o) => ({
      staffId: o.staffId,
      name: staffMap[o.staffId!]?.name || "—",
      role: staffMap[o.staffId!]?.role || "—",
      orderCount: o._count,
      revenue: o._sum.total || 0,
    }))
    .sort((a, b) => b.revenue - a.revenue)
}

/**
 * Lấy chi tiết từng máy đã bán trong khoảng — dùng để xuất CSV
 */
export async function getSalesDetail(from: Date, to: Date, branchId?: string) {
  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return []

  const orders = await db.order.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      type: "SALE",
      cancelledAt: null,
      ...branchFilter,
    },
    include: {
      items: {
        include: {
          product: { select: { name: true, sku: true } },
          unit: { select: { imei: true, costPrice: true } },
        },
      },
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
  })

  const rows: any[] = []

  for (const o of orders) {
    for (const item of o.items) {
      const cost = item.unit?.costPrice || 0
      rows.push({
        orderCode: o.code,
        createdAt: o.createdAt.toISOString(),
        branchName: o.branch.name,
        staffName: o.staff?.name || "—",
        customerName: o.customer?.name || "Khách lẻ",
        customerPhone: o.customer?.phone || "",
        productSku: item.product.sku,
        productName: item.product.name,
        imei: item.unit?.imei || "",
        qty: item.qty,
        price: item.price,
        costPrice: cost,
        profit: item.price - cost,
      })
    }
  }

  return rows
}

/**
 * Doanh thu + lãi gộp theo NGÀY trong 30 ngày qua
 * Dùng cho line chart dashboard
 */
export async function getDailyRevenue(days = 30, branchId?: string) {
  // 🔴 SỬA 21/07 — cắt theo NGÀY VIỆT NAM, không phải giờ máy chủ UTC.
  //    Sai mốc thì biểu đồ doanh thu 30 ngày bị dồn nhầm cột.
  const end = endOfDayVN()
  const start = addDaysVN(end, -(days - 1))

  // Khởi tạo khung 30 ngày (mặc định 0) — luôn trả đủ ngày để chart không vỡ
  const dayMap = new Map()
  for (let i = 0; i < days; i++) {
    const d = new Date(start)
    d.setDate(d.getDate() + i)
    const key = d.toISOString().slice(0, 10) // YYYY-MM-DD
    dayMap.set(key, { revenue: 0, cost: 0, orderCount: 0, refund: 0 })
  }

  const branchFilter = await getBranchFilter(branchId)

  if (branchFilter !== null) {
    const orders = await db.order.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        type: "SALE",
        cancelledAt: null,
        ...branchFilter,
      },
      include: {
        items: {
          include: { unit: { select: { costPrice: true } } },
        },
      },
    })

    for (const order of orders) {
      const key = order.createdAt.toISOString().slice(0, 10)
      const bucket = dayMap.get(key)
      if (!bucket) continue

      bucket.revenue += order.total
      bucket.orderCount += 1

      for (const item of order.items) {
        const cost = item.unit?.costPrice || 0
        bucket.cost += cost * item.qty
      }
    }

    // Trừ đơn TRẢ HÀNG khỏi doanh thu từng ngày
    const returns = await db.order.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        type: "RETURN",
        ...branchFilter,
      },
      include: {
        items: { include: { unit: { select: { costPrice: true } } } },
      },
    })

    for (const r of returns) {
      const key = r.createdAt.toISOString().slice(0, 10)
      const bucket = dayMap.get(key)
      if (!bucket) continue

      bucket.revenue -= r.total
      bucket.refund += r.total

      for (const item of r.items) {
        const cost = item.unit?.costPrice || 0
        bucket.cost -= cost * item.qty
      }
    }
  }

  return Array.from(dayMap.entries()).map((entry) => {
    const date = entry[0] as string
    const val = entry[1] as any
    const d = new Date(date)
    return {
      date,
      label: `${d.getDate()}/${d.getMonth() + 1}`,
      revenue: val.revenue, // đã trừ tiền hoàn
      profit: val.revenue - val.cost,
      orderCount: val.orderCount,
      refund: val.refund,
    }
  })
}

/**
 * Doanh thu theo GIỜ trong 30 ngày qua
 * Dùng cho bar chart peak hours — biết giờ nào bán chạy nhất
 */
export async function getHourlyRevenue(days = 30, branchId?: string) {
  const end = new Date()
  const start = new Date(end)
  start.setDate(start.getDate() - days)

  // 24 giờ trong ngày
  const hourMap = new Map()
  for (let h = 0; h < 24; h++) {
    hourMap.set(h, { revenue: 0, orderCount: 0 })
  }

  const branchFilter = await getBranchFilter(branchId)

  if (branchFilter !== null) {
    const orders = await db.order.findMany({
      where: {
        createdAt: { gte: start, lte: end },
        type: "SALE",
        cancelledAt: null,
        ...branchFilter,
      },
      select: { createdAt: true, total: true },
    })

    for (const order of orders) {
      const hour = order.createdAt.getHours()
      const bucket = hourMap.get(hour)
      if (!bucket) continue
      bucket.revenue += order.total
      bucket.orderCount += 1
    }
  }

  return Array.from(hourMap.entries()).map((entry) => {
    const hour = entry[0] as number
    const val = entry[1] as any
    return {
      hour,
      label: `${hour.toString().padStart(2, "0")}h`,
      revenue: val.revenue,
      orderCount: val.orderCount,
    }
  })
}
/* ==========================================================================
 * 💰 DÒNG TIỀN — TIỀN VÀO KÉT, KHÔNG PHẢI DOANH THU
 *
 * Doanh thu ≠ tiền trong két.
 *   Bán 100tr, trong đó 40tr bán chịu → két chỉ có 60tr.
 *   Chủ shop nhìn "doanh thu 100tr" rồi đi nhập hàng → đến hạn trả NCC mới
 *   phát hiện thiếu tiền. Đây là cách một shop có lãi trên giấy vẫn chết vì hết tiền mặt.
 *
 * Hàm này trả về 4 con số:
 *   revenue       — đã bán (doanh thu thuần)
 *   cashIn        — TIỀN THẬT VÀO KÉT = khách trả tại quầy + thu nợ − hoàn tiền
 *   creditGiven   — khách ôm nợ đi hôm nay (CREDIT + INSTALLMENT)
 *   financePending— cty tài chính chưa giải ngân (FINANCE)
 *
 * ⚠️ FINANCE tách riêng: shop CHƯA nhận tiền, nhưng KHÁCH KHÔNG NỢ.
 *    Nó không phải nợ xấu, chỉ là tiền đang trên đường về.
 * ========================================================================== */
export async function getCashFlow(from: Date, to: Date, branchId?: string) {
  const EMPTY = {
    revenue: 0,
    cashIn: 0,
    paidAtCounter: 0,
    debtCollected: 0,
    repairCollected: 0,
    refunded: 0,
    creditGiven: 0,
    financePending: 0,
    cashRate: 0,
  }

  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return EMPTY

  // ===== 1. Đơn bán trong kỳ =====
  const orders = await db.order.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      type: "SALE",
      cancelledAt: null,
      ...branchFilter,
    },
    select: { total: true, paidAmount: true, debtType: true },
  })

  let revenue = 0 // đã bán
  let paidAtCounter = 0 // khách trả ngay tại quầy
  let creditGiven = 0 // khách ôm nợ đi
  let financePending = 0 // cty tài chính chưa giải ngân

  for (const o of orders) {
    revenue += o.total
    paidAtCounter += o.paidAmount

    const debt = o.total - o.paidAmount
    if (debt > 0) {
      if (o.debtType === "FINANCE") financePending += debt
      else creditGiven += debt // CREDIT | INSTALLMENT
    }
  }

  // ===== 2. Phiếu thu nợ trong kỳ — tiền của đơn CŨ nay mới về =====
  const payments = await db.customerPayment.findMany({
    where: {
      paidAt: { gte: from, lte: to },
      order: { ...branchFilter },
    },
    select: { amount: true },
  })
  const debtCollected = payments.reduce((s, p) => s + p.amount, 0)

  // ===== 3. Hoàn tiền trả hàng — tiền RA khỏi két =====
  const returns = await db.order.findMany({
    where: {
      createdAt: { gte: from, lte: to },
      type: "RETURN",
      ...branchFilter,
    },
    select: { total: true },
  })
  const refunded = returns.reduce((s, r) => s + r.total, 0)

  // ===== 4. TIỀN SỬA CHỮA — dùng hàm chung getRepairSummary =====
  //    ⚠️ ĐỪNG vừa lên phiếu sửa vừa lên hoá đơn POS cho CÙNG ca → đếm 2 lần.
  const { revenue: repairCollected } = await getRepairSummary(from, to, branchId)

  const netRevenue = revenue - refunded + repairCollected
  const cashIn = paidAtCounter + debtCollected + repairCollected - refunded

  return {
    revenue: netRevenue,
    cashIn, // 💰 CON SỐ QUAN TRỌNG NHẤT
    paidAtCounter,
    debtCollected,
    repairCollected,
    refunded,
    creditGiven,
    financePending,
    // % doanh thu thật sự thành tiền mặt. Dưới 80% là bán chịu quá tay.
    cashRate:
      netRevenue > 0 ? Math.round((cashIn / netRevenue) * 100) : 0,
  }
}
/* ==========================================================================
 * 🆕 TIỀN VÀO / TIỀN RA THEO HÌNH THỨC THANH TOÁN
 * ==========================================================================
 *
 * VÌ SAO CẦN:
 *   Cuối ngày chủ shop phải đối soát: két có bao nhiêu tiền mặt, ngân hàng về
 *   bao nhiêu, máy POS quẹt thẻ bao nhiêu. Trước đây app lưu đủ paymentMethod
 *   trên từng đơn nhưng KHÔNG có chỗ nào cộng lại — muốn biết phải mở từng đơn.
 *
 * 3 NGUỒN TIỀN VÀO:
 *   1. Khách trả tại quầy khi mua/sửa   (Order.paidAmount)
 *   2. Khách trả nợ cũ                  (CustomerPayment.amount)
 *   3. Trừ đi hoàn tiền trả hàng        (Order type=RETURN)
 *
 * ⚠️ ĐƠN MIXED: tách theo cashAmount / transferAmount đã ghi trên đơn.
 *    Thiếu số liệu tách (đơn cũ) thì dồn hết vào Tiền mặt và ĐÁNH DẤU để
 *    chủ shop biết con số đó chưa chắc chắn — thà nói thật còn hơn báo đẹp.
 * ========================================================================== */
export async function getPaymentMethodReport(
  from: Date,
  to: Date,
  branchId?: string
) {
  const branchFilter = await getBranchFilter(branchId)
  if (branchFilter === null) return null

  const [sales, returns, debtPays, supplierPays, resPays, bills, tradeIns] =
    await Promise.all([
    db.order.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        type: "SALE",
        cancelledAt: null,
        ...branchFilter,
      },
      select: {
        paidAmount: true,
        paymentMethod: true,
        cashAmount: true,
        transferAmount: true,
        invoiceKind: true,
        depositApplied: true, // 🆕 phần đã thu từ hôm khách cọc
        tradeInValue: true, // 🆕 phần khách trả bằng máy cũ
      } ,
    }),
    db.order.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        type: "RETURN",
        ...branchFilter,
      },
      select: { total: true, paymentMethod: true },
    }),
    db.customerPayment.findMany({
      where: { paidAt: { gte: from, lte: to }, order: { ...branchFilter } },
      select: { amount: true, method: true },
    }),
    db.supplierPayment.findMany({
      where: { paidAt: { gte: from, lte: to } },
      select: { amount: true, method: true },
    }),
    /* 🆕 TIỀN CỌC — vào và ra.
     * Cọc KHÔNG phải doanh thu, nên nó không nằm trong bảng orders. Nhưng
     * tiền có vào két thật, nên BẮT BUỘC phải có ở đây thì cuối ngày đếm
     * két mới khớp. Thiếu khoản này là mỗi ngày lệch đúng bằng số cọc. */
    db.reservationPayment.findMany({
      where: { paidAt: { gte: from, lte: to } },
      select: { amount: true, method: true, type: true },
    }),
    /* 🆕 THU HỘ TRẢ GÓP — tiền của công ty tài chính đi qua két shop.
     * KHÔNG phải doanh thu, nhưng CÓ trong két nên phải đối soát. Thiếu khoản
     * này là đếm két thấy thừa tiền mà không hiểu vì đâu. */
    db.billCollection.findMany({
      where: {
        OR: [
          { collectedAt: { gte: from, lte: to } },
          { remittedAt: { gte: from, lte: to } },
        ],
        status: { not: "CANCELLED" },
      },
      select: {
        amount: true, method: true, collectedAt: true,
        remittedAt: true, remitMethod: true, status: true,
      },
    }),
    /* 🆕 THU MÁY CŨ — TIỀN RA KHỎI KÉT.
     *
     * 🔴 Shop trả tiền cho khách để mua máy cũ, nhưng khoản đó không nằm
     *    trong báo cáo nào — đếm két cuối ngày thấy THIẾU mà không hiểu vì đâu.
     *
     * Hai trường hợp có tiền ra:
     *   • BUY_ONLY  — mua thuần, trả toàn bộ giá thu
     *   • TRADE_IN  — đổi mới mà máy cũ ĐẮT HƠN đơn → trả lại phần dư
     */
    db.tradeIn.findMany({
      where: {
        createdAt: { gte: from, lte: to },
        status: { not: "CANCELLED" },
      },
      select: {
        quotedPrice: true,
        payMethod: true,
        type: true,
        cashBack: true,
        cashBackMethod: true,
      },
    }),
  ])

  const zero = () => ({ CASH: 0, TRANSFER: 0, CARD: 0 })
  const banHang = zero() // khách trả khi mua / sửa
  const thuNo = zero() // khách trả nợ cũ
  const hoanTien = zero() // tiền trả lại khách
  const traNCC = zero() // tiền trả nhà cung cấp
  const nhanCoc = zero() // 🆕 khách đưa cọc — TIỀN VÀO, KHÔNG phải doanh thu
  const hoanCoc = zero() // 🆕 shop trả cọc lại — TIỀN RA
  const thuHo = zero() // 🆕 thu hộ trả góp — TIỀN VÀO, của cty tài chính
  const nopCTTC = zero() // 🆕 nộp cho cty tài chính — TIỀN RA
  const muaMayCu = zero() // 🆕 trả khách để mua máy cũ — TIỀN RA

  /** Đơn MIXED thiếu số liệu tách — con số Tiền mặt chưa chắc chắn */
  let mixedThieuSoLieu = 0

  for (const o of sales as any[]) {
    /* 🆕 TRỪ PHẦN TRẢ BẰNG TIỀN CỌC.
     * Khách mua 21,5tr, đã cọc 2tr từ tuần trước, hôm nay đưa thêm 19,5tr.
     * Tiền vào két HÔM NAY chỉ là 19,5tr. Hai triệu kia đã được ghi "Nhận cọc"
     * từ tuần trước rồi — tính lại lần nữa là NHÂN ĐÔI, đếm két không khớp. */
    /* Trừ cả phần trả bằng MÁY CŨ — khách đưa hiện vật, không có đồng nào
     * vào két cho phần đó. */
    const tienMoi = Math.max(
      0,
      o.paidAmount - (o.depositApplied ?? 0) - (o.tradeInValue ?? 0)
    )
    if (tienMoi <= 0) continue
    if (o.paymentMethod === "MIXED") {
      const cash = o.cashAmount ?? 0
      const tr = o.transferAmount ?? 0
      if (cash + tr <= 0) {
        // Đơn cũ không ghi tách → dồn vào tiền mặt, nhưng phải báo cho biết
        banHang.CASH += tienMoi
        mixedThieuSoLieu += tienMoi
      } else {
        banHang.CASH += cash
        banHang.TRANSFER += tr
      }
    } else {
      const k = o.paymentMethod as "CASH" | "TRANSFER" | "CARD"
      if (k in banHang) banHang[k] += tienMoi
    }
  }

  for (const p of debtPays) {
    const k = (p.method === "MIXED" ? "CASH" : p.method) as keyof ReturnType<typeof zero>
    if (k in thuNo) thuNo[k] += p.amount
  }
  for (const r of returns) {
    const k = (r.paymentMethod === "MIXED" ? "CASH" : r.paymentMethod) as keyof ReturnType<typeof zero>
    if (k in hoanTien) hoanTien[k] += r.total
  }
  for (const s of supplierPays) {
    const k = (s.method === "MIXED" ? "CASH" : s.method) as keyof ReturnType<typeof zero>
    if (k in traNCC) traNCC[k] += s.amount
  }
  for (const t of tradeIns as any[]) {
    if (t.type === "BUY_ONLY") {
      const k = (t.payMethod === "MIXED" ? "CASH" : t.payMethod) as keyof ReturnType<typeof zero>
      if (k in muaMayCu) muaMayCu[k] += t.quotedPrice
    } else if (t.cashBack > 0) {
      /* Đổi mới mà máy cũ ĐẮT HƠN đơn → shop trả lại phần dư.
       * Phần trừ vào đơn không có tiền ra, nhưng phần dư này thì CÓ. */
      const k = ((t.cashBackMethod ?? "CASH") === "MIXED"
        ? "CASH"
        : (t.cashBackMethod ?? "CASH")) as keyof ReturnType<typeof zero>
      if (k in muaMayCu) muaMayCu[k] += t.cashBack
    }
  }
  for (const b of bills as any[]) {
    // Thu trong kỳ → tiền vào
    if (b.collectedAt >= from && b.collectedAt <= to) {
      const k = (b.method === "MIXED" ? "CASH" : b.method) as keyof ReturnType<typeof zero>
      if (k in thuHo) thuHo[k] += b.amount
    }
    // Nộp trong kỳ → tiền ra
    if (b.remittedAt && b.remittedAt >= from && b.remittedAt <= to) {
      const k = ((b.remitMethod ?? b.method) === "MIXED"
        ? "CASH"
        : (b.remitMethod ?? b.method)) as keyof ReturnType<typeof zero>
      if (k in nopCTTC) nopCTTC[k] += b.amount
    }
  }
  for (const p of resPays as any[]) {
    const k = (p.method === "MIXED" ? "CASH" : p.method) as keyof ReturnType<typeof zero>
    if (!(k in nhanCoc)) continue
    if (p.type === "DEPOSIT") nhanCoc[k] += p.amount
    else hoanCoc[k] += p.amount
  }

  const METHODS = ["CASH", "TRANSFER", "CARD"] as const
  const LABEL: Record<string, string> = {
    CASH: "Tiền mặt",
    TRANSFER: "Chuyển khoản",
    CARD: "Quẹt thẻ",
  }

  const rows = METHODS.map((m) => {
    // 🆕 Cọc tính vào TIỀN VÀO / TIỀN RA để cuối ngày khớp két,
    //    nhưng KHÔNG tính vào doanh thu (doanh thu nằm ở cột banHang).
    const vao = banHang[m] + thuNo[m] + nhanCoc[m] + thuHo[m]
    const ra = hoanTien[m] + traNCC[m] + hoanCoc[m] + nopCTTC[m] + muaMayCu[m]
    return {
      method: m,
      label: LABEL[m],
      banHang: banHang[m],
      thuNo: thuNo[m],
      nhanCoc: nhanCoc[m], // 🆕
      hoanCoc: hoanCoc[m], // 🆕
      thuHo: thuHo[m], // 🆕
      nopCTTC: nopCTTC[m], // 🆕
      muaMayCu: muaMayCu[m], // 🆕
      hoanTien: hoanTien[m],
      traNCC: traNCC[m],
      vao,
      ra,
      thuc: vao - ra,
    }
  })

  const tong = rows.reduce(
    (a, r) => ({
      banHang: a.banHang + r.banHang,
      thuNo: a.thuNo + r.thuNo,
      nhanCoc: a.nhanCoc + r.nhanCoc,
      hoanCoc: a.hoanCoc + r.hoanCoc,
      thuHo: a.thuHo + r.thuHo,
      nopCTTC: a.nopCTTC + r.nopCTTC,
      muaMayCu: a.muaMayCu + r.muaMayCu,
      hoanTien: a.hoanTien + r.hoanTien,
      traNCC: a.traNCC + r.traNCC,
      vao: a.vao + r.vao,
      ra: a.ra + r.ra,
      thuc: a.thuc + r.thuc,
    }),
    {
      banHang: 0, thuNo: 0, nhanCoc: 0, hoanCoc: 0, thuHo: 0, nopCTTC: 0,
      muaMayCu: 0,
      hoanTien: 0, traNCC: 0, vao: 0, ra: 0, thuc: 0,
    }
  )

  return {
    rows: rows.map((r) => ({
      ...r,
      // % trên tổng tiền vào — biết cơ cấu thanh toán của shop
      tyLe: tong.vao > 0 ? Math.round((r.vao / tong.vao) * 100) : 0,
    })),
    tong,
    mixedThieuSoLieu,
  }
}
