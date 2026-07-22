"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { CLOSED_WARRANTY_STATUSES } from "@/lib/warranty-status"
import { recalcCustomerStats } from "@/lib/crm-stats"
import { earnPointsForOrder } from "@/actions/points"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"

/**
 * ⚠️ ENUM CHUẨN THEO schema.prisma — KHÔNG tự bịa giá trị khác
 *
 * WarrantyStatus : ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 * WarrantyKind   : REPAIR (sửa chữa) · WARRANTY (bảo hành)          🆕
 * UnitStatus     : IN_STOCK · SOLD · WARRANTY · RETURNED · DAMAGED
 *
 * Quy trình:
 *   ACTIVE     = đã nhận máy, chờ chẩn đoán      → Unit: WARRANTY (nếu là máy shop)
 *   IN_REPAIR  = đang sửa                        → Unit: WARRANTY
 *   DONE       = sửa xong, đã trả máy cho khách  → Unit: SOLD
 *   REJECTED   = từ chối, trả máy nguyên trạng   → Unit: SOLD
 *   EXPIRED    = hết hạn bảo hành                → Unit: SOLD
 *
 * 🆕 MÁY LẠ (khách mua nơi khác): chỉ nhận SỬA CHỮA (REPAIR), unitId = null,
 *    lưu externalImei + deviceName. KHÔNG đụng tới ProductUnit (vì không có).
 *
 * 💰 LÃI SỬA (áp cho MỌI phiếu):
 *    cost      = tiền sửa THU KHÁCH (doanh thu lần sửa)
 *    partsCost = tiền LINH KIỆN bỏ ra                          🆕
 *    Lãi sửa   = cost − partsCost  → cộng thẳng vào lợi nhuận tháng.
 */
export type WarrantyStatusValue =
  | "TRANSFERRED" // 🆕 chuyển đi sửa (thợ ngoài) — máy còn thuộc trách nhiệm shop
  | "CALLED" // 🆕 đã gọi báo khách, chờ tới lấy
  | "RETURNED" // 🆕 đã trả máy — ĐÓNG phiếu
  | "DECLINED" // 🆕 khách không sửa — trả nguyên trạng
  | "EXCHANGED" // 🆕 khách đổi máy
  | "ACTIVE"
  | "IN_REPAIR"
  | "DONE"
  | "REJECTED"
  | "EXPIRED"

export type WarrantyKindValue = "REPAIR" | "WARRANTY"

/** Trạng thái coi như đã trả máy cho khách */
/* 🔑 "ĐÃ XONG" KHÔNG CÒN LÀ ĐÓNG PHIẾU.
 *    Sửa xong mà khách chưa tới lấy thì MÁY VẪN Ở SHOP — phải đếm được.
 *    Phiếu chỉ đóng khi máy thật sự ra khỏi shop.
 *    Danh sách lấy từ lib/warranty-status.ts để không lệch với giao diện. */
const CLOSED_STATUSES = CLOSED_WARRANTY_STATUSES as string[]

/* ==========================================================================
 * 1. TRA IMEI ĐỂ TẠO PHIẾU
 * ========================================================================== */
export async function findUnitForWarranty(imei: string) {
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ tồn kho và IMEI.
  const _s = await auth()
  if (!_s?.user) return null as any

  // Nhận cả IMEI (điện thoại) lẫn SERIAL (iPad Wi-Fi/MacBook/Watch).
  const raw = String(imei || "").trim()
  const compact = raw.replace(/[\s-]/g, "")
  const isImeiShape = /^\d{15}$/.test(compact)
  const ident = isImeiShape ? compact : raw.toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (!ident) return { error: "Chưa nhập mã máy" }

  const unit = await db.productUnit.findUnique({
    where: { imei: ident },
    include: {
      product: { select: { name: true, sku: true } },
      orderItems: {
        include: { order: { include: { customer: true } } },
        orderBy: { order: { createdAt: "desc" } },
      },
      warranties: {
        orderBy: { receivedAt: "desc" },
        select: { id: true, code: true, status: true, issue: true, receivedAt: true },
      },
    },
  })

  // 🆕 KHÔNG thấy máy trong kho → KHÔNG báo lỗi nữa.
  //    Đây là MÁY LẠ (khách mua nơi khác). Trả "foreign" để giao diện cho
  //    nhập tay TÊN MÁY + KHÁCH và tạo phiếu SỬA CHỮA.
  if (!unit) {
    return { foreign: true as const, imei: ident }
  }

  if (unit.status === "IN_STOCK") {
    return { error: "Máy chưa bán — không thể tạo phiếu bảo hành" }
  }
  if (unit.status === "WARRANTY") {
    return { error: "Máy đang trong quá trình bảo hành — hãy mở phiếu cũ" }
  }

  const lastItem = unit.orderItems[0]
  const customer = lastItem?.order?.customer ?? null

  const soldDate = lastItem?.order?.createdAt ?? unit.soldDate ?? null
  const warrantyMonths = lastItem?.warrantyMonths ?? 12
  let expiryDate: Date | null = null
  let isExpired = false
  if (soldDate) {
    expiryDate = new Date(soldDate)
    expiryDate.setMonth(expiryDate.getMonth() + warrantyMonths)
    isExpired = expiryDate.getTime() < Date.now()
  }

  return {
    success: true,
    unit: {
      id: unit.id,
      imei: unit.imei,
      productName: unit.product.name,
      sku: unit.product.sku,
      status: unit.status,
      customer,
      orderId: lastItem?.order?.id ?? null,
      soldDate,
      warrantyMonths,
      expiryDate,
      isExpired,
      history: unit.warranties,
    },
  }
}

/* ==========================================================================
 * 2. TẠO PHIẾU  (máy shop bán  HOẶC  🆕 máy lạ)
 * ========================================================================== */

/* ==========================================================================
 * 🆕 DANH SÁCH NƠI SỬA ĐÃ TỪNG DÙNG
 *
 *  Không bắt chủ shop vào Cài đặt khai báo danh sách thợ. Cứ gõ tên một lần
 *  là lần sau nó tự nằm trong gợi ý. Danh sách tự lớn theo cách shop vận hành.
 * ========================================================================== */
export async function getRepairPlaces() {
  const session = await auth()
  if (!session?.user) return []

  const rows = await db.warranty.findMany({
    where: { repairPlace: { not: null } },
    select: { repairPlace: true },
    distinct: ["repairPlace"],
    orderBy: { receivedAt: "desc" },
    take: 30,
  })

  return rows
    .map((r: any) => String(r.repairPlace ?? "").trim())
    .filter(Boolean)
}

export async function createWarranty(data: {
  unitId?: string           // máy shop bán (có trong kho)
  externalImei?: string     // 🆕 IMEI máy lạ (nhập tay)
  deviceName?: string       // 🆕 tên máy lạ, VD "iPhone 11 khách mang tới"
  kind?: WarrantyKindValue  // REPAIR mặc định
  customerId: string
  issue: string
  orderId?: string
  devicePassword?: string
  accessories?: string
  estimatedReturn?: string
  estimatedCost?: number
  /** 🆕 Nhóm việc — khoá trong lib/repair-meta.ts */
  repairType?: string
  /** 🆕 Thợ / nơi nhận sửa */
  repairPlace?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string

  if (!data.customerId) return { error: "Phải chọn khách hàng" }
  if (!data.issue?.trim()) return { error: "Phải mô tả lỗi của máy" }

  const isForeign = !data.unitId
  // Máy lạ chỉ SỬA CHỮA được — không bảo hành máy mình không bán.
  const kind: WarrantyKindValue = isForeign ? "REPAIR" : (data.kind ?? "REPAIR")

  try {
    /* ===== 🆕 MÁY LẠ — không có trong kho ===== */
    if (isForeign) {
      const dev = (data.deviceName || "").trim()
      const eImei = (data.externalImei || "").trim()
      if (!dev) return { error: "Phải nhập TÊN MÁY (máy khách mua nơi khác)" }

      // Lấy chi nhánh của nhân viên đang đăng nhập để lọc danh sách theo CN
      const scoped = await getScopedBranchIds()
      const branchId = scoped && scoped.length > 0 ? scoped[0] : null

      const w = await db.warranty.create({
        data: {
          code: generateOrderCode("BH"),
          kind: "REPAIR",
          unitId: null,
          externalImei: eImei || null,
          deviceName: dev,
          branchId,
          customerId: data.customerId,
          orderId: data.orderId || null,
          issue: data.issue.trim(),
          devicePassword: data.devicePassword?.trim() || null,
          accessories: data.accessories?.trim() || null,
          estimatedReturn: data.estimatedReturn?.trim() || null,
          estimatedCost: data.estimatedCost ?? null,
          repairType: data.repairType?.trim() || null, // 🆕 nhóm việc
          repairPlace: data.repairPlace?.trim() || null, // 🆕 thợ nhận máy
          status: "ACTIVE",
          staffId,
        },
      })

      await logAction({
        action: "CREATE_WARRANTY",
        targetType: "Warranty",
        targetId: w.id,
        branchId: branchId ?? undefined,
        detail: `Tiếp nhận SỬA CHỮA (máy lạ) ${w.code} · ${dev}${
          eImei ? ` (${eImei})` : ""
        } · Lỗi: ${data.issue}`,
      })

      revalidatePath("/warranty")
      return { success: true, warrantyCode: w.code, warrantyId: w.id }
    }

    /* ===== MÁY SHOP BÁN — như cũ, thêm kind + branchId ===== */
    const warranty = await db.$transaction(async (tx) => {
      const unit = await tx.productUnit.findUnique({
        where: { id: data.unitId! },
        include: { product: { select: { name: true } } },
      })
      if (!unit) throw new Error("Không tìm thấy máy")

      if (!(await canAccessBranch(unit.branchId))) {
        throw new Error("Máy này không thuộc chi nhánh của bạn")
      }
      if (unit.status === "WARRANTY") throw new Error("Máy đang có phiếu bảo hành mở")
      if (unit.status === "IN_STOCK") throw new Error("Máy chưa bán, không thể bảo hành")

      const w = await tx.warranty.create({
        data: {
          code: generateOrderCode("BH"),
          kind,
          unitId: data.unitId!,
          branchId: unit.branchId, // 🆕 lưu để lọc nhanh
          customerId: data.customerId,
          orderId: data.orderId || null,
          issue: data.issue.trim(),
          devicePassword: data.devicePassword?.trim() || null,
          accessories: data.accessories?.trim() || null,
          estimatedReturn: data.estimatedReturn?.trim() || null,
          estimatedCost: data.estimatedCost ?? null,
          repairType: data.repairType?.trim() || null, // 🆕 nhóm việc
          repairPlace: data.repairPlace?.trim() || null, // 🆕 thợ nhận máy
          status: "ACTIVE",
          staffId,
        },
      })

      await tx.productUnit.update({
        where: { id: data.unitId! },
        data: { status: "WARRANTY" },
      })

      return { w, unit }
    })

    await logAction({
      action: "CREATE_WARRANTY",
      targetType: "Warranty",
      targetId: warranty.w.id,
      branchId: warranty.unit.branchId,
      detail: `Tiếp nhận ${
        kind === "WARRANTY" ? "BẢO HÀNH" : "SỬA CHỮA"
      } ${warranty.w.code} · ${warranty.unit.product.name} (${
        warranty.unit.imei
      }) · Lỗi: ${data.issue}`,
    })

    revalidatePath("/warranty")
    return {
      success: true,
      warrantyCode: warranty.w.code,
      warrantyId: warranty.w.id,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. CẬP NHẬT TRẠNG THÁI
 *    💰 Thêm partsCost (tiền linh kiện). Lãi sửa = cost − partsCost.
 * ========================================================================== */
export async function updateWarrantyStatus(
  id: string,
  status: WarrantyStatusValue,
  extra?: {
    diagnosis?: string
    solution?: string
    cost?: number
    partsCost?: number // 🆕 tiền linh kiện
  }
) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  try {
    const result = await db.$transaction(async (tx) => {
      const current = await tx.warranty.findUnique({
        where: { id },
        include: { unit: { include: { product: { select: { name: true } } } } },
      })
      if (!current) throw new Error("Không tìm thấy phiếu bảo hành")

      const isClosing = CLOSED_STATUSES.includes(status)

      const warranty = await tx.warranty.update({
        where: { id },
        data: {
          status,
          ...(extra?.diagnosis !== undefined ? { diagnosis: extra.diagnosis } : {}),
          ...(extra?.solution !== undefined ? { solution: extra.solution } : {}),
          ...(extra?.cost !== undefined ? { cost: extra.cost } : {}),
          ...(extra?.partsCost !== undefined ? { partsCost: extra.partsCost } : {}), // 🆕
          returnedAt: isClosing ? new Date() : null,
        },
      })

      // 🆕 Chỉ đổi trạng thái MÁY khi là máy shop bán (có unitId).
      //    Máy lạ (unitId = null) không có ProductUnit để cập nhật → bỏ qua.
      if (warranty.unitId) {
        await tx.productUnit.update({
          where: { id: warranty.unitId },
          data: { status: isClosing ? "SOLD" : "WARRANTY" },
        })
      }

      return { warranty, unit: current.unit }
    })

    await logAction({
      action: "UPDATE_WARRANTY",
      targetType: "Warranty",
      targetId: id,
      branchId: result.unit?.branchId ?? result.warranty.branchId ?? undefined,
      detail: `Phiếu ${result.warranty.code} → ${status}${
        extra?.cost ? ` · Tiền sửa ${extra.cost.toLocaleString("vi-VN")}đ` : ""
      }${
        extra?.partsCost ? ` · Linh kiện ${extra.partsCost.toLocaleString("vi-VN")}đ` : ""
      }${extra?.diagnosis ? ` · ${extra.diagnosis}` : ""}`,
    })

    revalidatePath("/warranty")
    revalidatePath(`/warranty/${id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. DANH SÁCH + CHI TIẾT
 * ========================================================================== */
export async function getWarrantyList(params?: {
  status?: WarrantyStatusValue
  query?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []

  // 🆕 Lọc chi nhánh: máy shop bán lọc qua unit.branchId; máy lạ lọc qua
  //    branchId của chính phiếu (vì không có unit).
  const branchFilter: any =
    scoped !== null
      ? {
          OR: [
            { unit: { branchId: { in: scoped } } },
            { branchId: { in: scoped } },
          ],
        }
      : {}

  const q = params?.query?.trim()

  const list = await db.warranty.findMany({
    where: {
      ...branchFilter,
      ...(params?.status ? { status: params.status } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" as const } },
              { unit: { imei: { contains: q.toUpperCase().replace(/[^A-Z0-9]/g, "") } } },
              { externalImei: { contains: q.toUpperCase().replace(/[^A-Z0-9]/g, "") } }, // 🆕 tìm cả IMEI máy lạ
              { AND: q.split(/\s+/).filter(Boolean).map((w: string) => ({ deviceName: { contains: w, mode: "insensitive" as const } })) },              // 🆕 tìm cả tên máy lạ
              { AND: q.split(/\s+/).filter(Boolean).map((w: string) => ({ customer: { name: { contains: w, mode: "insensitive" as const } } })) },
              { customer: { phone: { contains: q.replace(/\D/g, "") } } },
            ],
          }
        : {}),
    },
    include: {
      unit: {
        select: {
          imei: true,
          branchId: true,
          product: { select: { name: true } },
        },
      },
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
    },
    orderBy: { receivedAt: "desc" },
    take: 200,
  })

  return list.map((w) => ({
    id: w.id,
    code: w.code,
    kind: w.kind, // 🆕 REPAIR / WARRANTY
    status: w.status,
    issue: w.issue,
    diagnosis: w.diagnosis,
    cost: w.cost,
    partsCost: w.partsCost,                       // 🆕
    profit: (w.cost ?? 0) - (w.partsCost ?? 0),   // 🆕 Lãi sửa
    receivedAt: w.receivedAt,
    returnedAt: w.returnedAt,
    // 🆕 máy lạ không có unit → dùng externalImei / deviceName
    imei: w.unit?.imei ?? w.externalImei ?? "—",
    productName: w.unit?.product.name ?? w.deviceName ?? "Máy khách mang tới",
    isExternal: !w.unitId, // 🆕 để UI gắn nhãn "máy lạ"
    branchId: w.unit?.branchId ?? w.branchId ?? null,
    customerName: w.customer.name,
    customerPhone: w.customer.phone,
    staffName: w.staff?.name ?? "—",
  }))
}

export async function getWarrantyDetail(id: string) {
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ hồ sơ khách, IMEI, nội dung sửa.
  const _s = await auth()
  if (!_s?.user) return null as any

  // Lưu ý: máy lạ → unit = null. Trang chi tiết nhớ dùng
  //        (unit?.imei ?? externalImei) và (unit?.product.name ?? deviceName).
  return await db.warranty.findUnique({
    where: { id },
    include: {
      unit: {
        include: {
          product: { select: { name: true, sku: true } },
          branch: { select: { name: true } },
        },
      },
      customer: true,
      order: { select: { code: true, createdAt: true } },
      staff: { select: { name: true } },
      // 🆕 Cần số linh kiện để cảnh báo trước khi huỷ phiếu (sẽ hoàn về kho)
      parts: { select: { id: true } },
    },
  })
}
/* ==========================================================================
 * 🆕 THU TIỀN KHI TRẢ MÁY  —  collectRepairPayment()
 * ==========================================================================
 *
 * VÌ SAO CÓ HÀM NÀY:
 *   Trước đây tiền sửa chỉ nằm trong warranty.cost. Khách không có hoá đơn,
 *   tiền sửa KHÔNG vào bảng orders nên biến mất khỏi Dòng tiền, và khách sửa
 *   10 lần vẫn hiện "0 đơn" trong hồ sơ. Muốn xuất hoá đơn thì nhân viên phải
 *   sang POS nhập lại từ đầu — mà POS lại chặn máy lạ và chặn máy đang có
 *   phiếu Care+ mở. Không có đường nào đi.
 *
 * VÌ SAO KHÔNG GỌI createOrder():
 *   createOrder() TRỪ TỒN KHO phụ kiện. Nhưng linh kiện sửa chữa ĐÃ TRỪ KHO
 *   rồi lúc thêm vào phiếu (addWarrantyPart). Đi qua đó là trừ hai lần.
 *   Nên hàm này tự dựng hoá đơn, không đụng tồn kho.
 *
 * DÒNG TIỀN:
 *   Thu đủ  → paidAmount = total, phiếu đóng.
 *   Thu thiếu → phần còn lại thành CÔNG NỢ KHÁCH (debtType = CREDIT),
 *               dùng chung sổ nợ sẵn có, hiện ở /debts như mọi khoản khác.
 * ========================================================================== */

/** SKU cố định của dòng "dịch vụ sửa chữa" trên hoá đơn.
 *  active = false nên KHÔNG lọt vào POS, kho hay danh sách bán. */
const REPAIR_SERVICE_SKU = "DV-SUA-CHUA"

async function getOrCreateServiceProduct(tx: any): Promise<string> {
  const found = await tx.product.findUnique({
    where: { sku: REPAIR_SERVICE_SKU },
    select: { id: true },
  })
  if (found) return found.id

  let cat = await tx.category.findFirst({ where: { name: "Sửa chữa" } })
  if (!cat) cat = await tx.category.create({ data: { name: "Sửa chữa" } })

  const p = await tx.product.create({
    data: {
      sku: REPAIR_SERVICE_SKU,
      name: "Dịch vụ sửa chữa",
      categoryId: cat.id,
      hasImei: false,
      salePrice: 0,
      active: false, // ẩn khỏi POS / kho — chỉ dùng để dựng dòng hoá đơn
    },
    select: { id: true },
  })
  return p.id
}

export async function collectRepairPayment(data: {
  warrantyId: string
  /** Tiền sửa thu khách. Bỏ trống = lấy theo warranty.cost đang có */
  amount?: number
  method: "CASH" | "TRANSFER" | "CARD" | "MIXED"
  cashAmount?: number
  transferAmount?: number
  /** Khách trả bao nhiêu. Bỏ trống = trả đủ */
  paidAmount?: number
  /** Bảo hành sau sửa — TỰ NHẬP: "3 tháng màn", "1 tháng pin", "không BH"... */
  postWarranty?: string
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string

  try {
    const result = await db.$transaction(async (tx) => {
      const w = await tx.warranty.findUnique({
        where: { id: data.warrantyId },
        include: {
          unit: { select: { id: true, imei: true, branchId: true } },
          customer: { select: { id: true, name: true, phone: true } },
        },
      })
      if (!w) throw new Error("Không tìm thấy phiếu")
      if ((w as any).paidOrderId) {
        throw new Error(
          "Phiếu này đã thu tiền và xuất hoá đơn rồi. Mở hoá đơn cũ để in lại."
        )
      }

      const total = Math.max(0, Math.round(data.amount ?? w.cost ?? 0))
      const paid = Math.max(0, Math.round(data.paidAmount ?? total))
      if (paid > total) throw new Error("Số tiền khách trả lớn hơn tổng tiền")

      // Chi nhánh: máy shop lấy theo máy; máy lạ lấy theo phiếu; cùng đường
      // dự phòng là chi nhánh đầu tiên nhân viên được gán.
      let branchId = w.unit?.branchId ?? w.branchId ?? null
      if (!branchId) {
        const scoped = await getScopedBranchIds()
        branchId = scoped && scoped.length > 0 ? scoped[0] : null
      }
      if (!branchId) throw new Error("Không xác định được chi nhánh xuất hoá đơn")

      const productId = await getOrCreateServiceProduct(tx)

      const order = await tx.order.create({
        data: {
          code: generateOrderCode("HD"),
          branchId,
          customerId: w.customerId,
          staffId,
          type: "SALE",
          invoiceKind: w.kind === "WARRANTY" ? "WARRANTY" : "REPAIR",
          subtotal: total,
          discount: 0,
          total,
          paymentMethod: data.method,
          cashAmount: data.cashAmount ?? null,
          transferAmount: data.transferAmount ?? null,
          paidAmount: paid,
          // Thu thiếu → ghi nợ, dùng chung sổ nợ khách sẵn có
          ...(paid < total
            ? {
                debtType: "CREDIT" as const,
                debtNote: `Còn nợ tiền sửa phiếu ${w.code}`,
              }
            : {}),
          note:
            data.note?.trim() ||
            `Thu tiền sửa chữa · phiếu ${w.code}${
              w.unit ? ` · IMEI ${w.unit.imei}` : ""
            }`,
          items: {
            create: [
              {
                productId,
                unitId: null,
                qty: 1,
                price: total,
                warrantyMonths: 0, // BH sau sửa ghi bằng chữ ở phiếu Care+
              },
            ],
          },
        },
      })

      // Đóng phiếu: đã trả máy + gắn hoá đơn + ghi BH sau sửa
      await tx.warranty.update({
        where: { id: w.id },
        data: {
          status: "RETURNED",
          returnedAt: new Date(),
          cost: total,
          paidOrderId: order.id,
          ...(data.postWarranty?.trim()
            ? { postWarranty: data.postWarranty.trim() }
            : {}),
        } ,
      })

      // Máy shop bán: trả về SOLD (máy đã ra khỏi shop)
      if (w.unitId) {
        await tx.productUnit.update({
          where: { id: w.unitId },
          data: { status: "SOLD" },
        })
      }

      return { order, w }
    })

    // Cộng tiền sửa vào tổng chi tiêu + số đơn của khách
    await recalcCustomerStats(result.w.customerId)

    /* 🆕 TÍCH ĐIỂM cho tiền sửa — hưởng mức PHỤ KIỆN/SỬA CHỮA (100k = 1 điểm),
     * gấp 3 lần mua máy. Đây chính là thứ kéo khách quay lại shop. */
    try {
      await earnPointsForOrder(result.order.id)
    } catch (e) {
      console.error("Tích điểm tiền sửa lỗi (hoá đơn vẫn hợp lệ):", e)
    }

    await logAction({
      action: "COLLECT_REPAIR_PAYMENT",
      targetType: "Warranty",
      targetId: data.warrantyId,
      detail: `Thu tiền sửa phiếu ${result.w.code} · hoá đơn ${
        result.order.code
      } · ${result.order.total.toLocaleString("vi-VN")}đ${
        result.order.paidAmount < result.order.total
          ? ` · CÒN NỢ ${(
              result.order.total - result.order.paidAmount
            ).toLocaleString("vi-VN")}đ`
          : ""
      }`,
    })

    revalidatePath("/warranty")
    revalidatePath(`/warranty/${data.warrantyId}`)
    revalidatePath("/orders")
    revalidatePath("/debts")
    return { success: true, orderId: result.order.id, orderCode: result.order.code }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 🆕 SỬA PHÂN LOẠI / NƠI SỬA CỦA PHIẾU ĐANG MỞ
 *
 *    Thực tế: máy giao A Vương nhưng cuối cùng A Tiến làm. Hoặc lúc nhận
 *    ghi "Sửa khách lẻ", chẩn đoán xong mới biết là máy shop bán còn hạn
 *    bảo hành. Không sửa lại được thì cuối tháng lọc ra số liệu sai hết.
 * ========================================================================== */
export async function updateRepairMeta(data: {
  id: string
  repairType?: string | null
  repairPlace?: string | null
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  // Ai tiếp nhận được máy thì sửa được phân loại
  if (!["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "WAREHOUSE"].includes(role)) {
    return { error: "Bạn không có quyền sửa phiếu" }
  }

  try {
    const old: any = await db.warranty.findUnique({
      where: { id: data.id },
      select: { code: true, repairType: true, repairPlace: true } ,
    })
    if (!old) return { error: "Không tìm thấy phiếu" }

    const w: any = await db.warranty.update({
      where: { id: data.id },
      data: {
        repairType: data.repairType?.trim() || null,
        repairPlace: data.repairPlace?.trim() || null,
      } ,
    })

    const changes: string[] = []
    if (old.repairType !== w.repairType) {
      changes.push(`phân loại: ${old.repairType ?? "—"} → ${w.repairType ?? "—"}`)
    }
    if (old.repairPlace !== w.repairPlace) {
      changes.push(`nơi sửa: ${old.repairPlace ?? "—"} → ${w.repairPlace ?? "—"}`)
    }

    if (changes.length > 0) {
      await logAction({
        action: "UPDATE_REPAIR_META",
        targetType: "Warranty",
        targetId: data.id,
        detail: `Phiếu ${old.code} · ${changes.join(" · ")}`,
      })
    }

    revalidatePath("/warranty")
    revalidatePath(`/warranty/${data.id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 🆕 HUỶ PHIẾU CARE+ NHẬP NHẦM  —  21/07/2026
 * ==========================================================================
 *
 * VÌ SAO CẦN:
 *   Nhân viên tạo nhầm phiếu (gõ sai khách, bấm nhầm nút, tạo trùng hai lần).
 *   Trước đây không có cách gỡ — phiếu rác nằm mãi trong danh sách, làm sai
 *   con số "đang giữ N máy của khách" và sai cả báo cáo lãi sửa.
 *
 * KHÁC VỚI "TỪ CHỐI BẢO HÀNH":
 *   Từ chối BH là một KẾT QUẢ NGHIỆP VỤ — khách có mang máy tới thật, shop
 *   xem xong không nhận. Phải giữ lại để còn biết đã từ chối ai, vì sao.
 *   Huỷ phiếu là SỬA LỖI GÕ — phiếu đó lẽ ra không nên tồn tại.
 *
 * XOÁ HẲN, VÀ HOÀN LẠI MỌI THỨ ĐÃ ĐỘNG:
 *   • Linh kiện đã dùng  →  TRẢ LẠI KHO (nếu không sẽ mất hàng)
 *   • Máy của shop        →  đưa status về như cũ
 *   • Việc CSKH liên quan →  gỡ bỏ
 *
 * CHẶN KHI: đã thu tiền của khách. Lúc đó phải xử lý hoàn tiền trước, không
 * được xoá dấu vết một giao dịch đã có tiền chạy qua.
 * ========================================================================== */
export async function voidWarranty(data: { id: string; reason: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  // Xoá hẳn dữ liệu → chặt hơn tiếp nhận máy một bậc
  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
    return { error: "Chỉ Quản lý trở lên được huỷ phiếu" }
  }
  if (!data.reason?.trim()) {
    return { error: "Bắt buộc ghi lý do huỷ (VD: tạo nhầm, trùng phiếu)" }
  }

  try {
    const w: any = await db.warranty.findUnique({
      where: { id: data.id },
      include: {
        parts: true,
        unit: { select: { id: true, imei: true, status: true } },
        customer: { select: { name: true, phone: true } },
      },
    })
    if (!w) return { error: "Không tìm thấy phiếu" }

    // 🔒 Đã thu tiền thì tuyệt đối không xoá
    if (w.paidOrderId) {
      return {
        error:
          "Phiếu này đã thu tiền và xuất hoá đơn — không huỷ được. " +
          "Muốn gỡ thì phải huỷ hoá đơn bên Đơn hàng trước.",
      }
    }

    const tenMay = w.unit?.product?.name ?? w.deviceName ?? "máy khách"

    await db.$transaction(async (tx: any) => {
      /* ① TRẢ LINH KIỆN VỀ KHO.
       * Thêm linh kiện vào phiếu là đã TRỪ KHO ngay. Xoá phiếu mà không trả
       * lại thì hàng bốc hơi — tồn kho thiếu mà không ai biết vì đâu. */
      for (const p of w.parts) {
        if (!p.productId || p.qty <= 0) continue
        await tx.branchStock.updateMany({
          where: { productId: p.productId, branchId: w.branchId },
          data: { qty: { increment: p.qty } },
        })
        await tx.product.update({
          where: { id: p.productId },
          data: { stockQty: { increment: p.qty } },
        })
        await tx.stockMovement.create({
          data: {
            type: "ADJUST",
            productId: p.productId,
            unitId: null,
            qty: p.qty,
            branchId: w.branchId,
            note: `Hoàn linh kiện do huỷ phiếu ${w.code} · ${data.reason.trim()}`,
            refId: w.id,
          },
        })
      }

      /* ② MÁY CỦA SHOP về lại trạng thái cũ.
       * Lúc tiếp nhận, máy shop bán bị đổi sang WARRANTY. Huỷ phiếu thì phải
       * đưa về SOLD — máy vẫn thuộc về khách, chỉ là không còn phiếu sửa. */
      if (w.unitId && w.unit?.status === "WARRANTY") {
        await tx.productUnit.update({
          where: { id: w.unitId },
          data: { status: "SOLD" },
        })
      }

      /* ③ Gỡ việc CSKH sinh ra từ phiếu này — khỏi gọi khách về việc không có.
       *
       * ⚠️ CareTask KHÔNG có cột warrantyId (bộ kiểm tra Prisma đã bắt lỗi này
       *    lúc em viết). Việc hỏi thăm sau sửa được nối qua MÁY + LOẠI VIỆC,
       *    nên phải gỡ theo cặp đó. Chỉ gỡ việc CHƯA GỌI — việc đã gọi rồi là
       *    lịch sử thật, không được xoá. */
      if (w.unitId) {
        await tx.careTask.deleteMany({
          where: {
            unitId: w.unitId,
            customerId: w.customerId,
            status: "OPEN",
            type: { in: ["FOLLOW_UP_3D", "FOLLOW_UP_3M", "FOLLOW_UP_9M"] },
          },
        })
      }

      /* ④ XOÁ PHIẾU. WarrantyPart tự xoá theo (onDelete: Cascade). */
      await tx.warranty.delete({ where: { id: w.id } })
    })

    await logAction({
      action: "VOID_WARRANTY",
      targetType: "Warranty",
      targetId: data.id,
      branchId: w.branchId,
      detail:
        `Huỷ phiếu Care+ ${w.code} · ${tenMay} · ` +
        `khách ${w.customer?.name ?? "—"} ${w.customer?.phone ?? ""} · ` +
        (w.parts.length > 0
          ? `hoàn ${w.parts.length} linh kiện về kho · `
          : "") +
        `lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/warranty")
    revalidatePath("/inventory")
    revalidatePath("/care")
    return { success: true, code: w.code }
  } catch (e: any) {
    return { error: e.message }
  }
}
