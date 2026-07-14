"use server"

import { db } from "@/lib/db"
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
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  const start = new Date(end)
  start.setDate(start.getDate() - (days - 1))
  start.setHours(0, 0, 0, 0)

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

  const netRevenue = revenue - refunded
  const cashIn = paidAtCounter + debtCollected - refunded

  return {
    revenue: netRevenue,
    cashIn, // 💰 CON SỐ QUAN TRỌNG NHẤT
    paidAtCounter,
    debtCollected,
    refunded,
    creditGiven,
    financePending,
    // % doanh thu thật sự thành tiền mặt. Dưới 80% là bán chịu quá tay.
    cashRate:
      netRevenue > 0 ? Math.round((cashIn / netRevenue) * 100) : 0,
  }
}