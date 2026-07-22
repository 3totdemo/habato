"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch, getScopedBranchIds } from "@/actions/branch"
import { upsertCustomer } from "@/actions/customer"
import { formatDate } from "@/lib/utils"

/**
 * ============================================================================
 * THU CŨ — MUA MÁY CỦA KHÁCH
 * ----------------------------------------------------------------------------
 * 🔴 BA NGUYÊN TẮC PHẢI NHỚ KHI ĐỌC FILE NÀY
 *
 * ① MÁY CŨ KHÔNG PHẢI GIẢM GIÁ — ĐÂY LÀ SHOP MUA HÀNG.
 *    Khách mua máy 20tr, đưa máy cũ 5tr, trả thêm 15tr:
 *        Doanh thu = 20 triệu (ĐẦY ĐỦ, không phải 15)
 *        Nhập kho  = máy cũ, giá vốn 5 triệu
 *    Ghi doanh thu 15tr thì thiếu 5tr hôm nay, VÀ máy cũ vào kho giá vốn 0
 *    nên bán lại 5,5tr báo lãi 5,5tr — trong khi thực lãi 500k. Sai gấp 11 lần.
 *
 * ② MÁY CŨ KHÔNG BÁN NGAY.
 *    Chủ shop chốt: máy nào cũng phải qua kỹ thuật kiểm/test, có máy còn phải
 *    sửa. Nên máy vào kho ở trạng thái PENDING_QC — POS chỉ tìm IN_STOCK nên
 *    tự động không bán được, khỏi cần chặn thủ công.
 *
 * ③ CHI PHÍ SỬA CỘNG VÀO GIÁ VỐN.
 *    Thu 5tr, sửa hết 800k thì giá vốn thật là 5,8tr. Không cộng vào thì mỗi
 *    con máy cũ đều báo lãi cao hơn thực tế đúng bằng tiền sửa.
 * ============================================================================
 */

/** Vai được thu máy cũ của khách */
const BUY_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES"]
/** Vai được xác nhận kỹ thuật đã kiểm xong, cho phép bán */
const QC_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

/* ==========================================================================
 * 🔴 VÁ 21/07 — NHÂN VIÊN BÁN HÀNG KHÔNG TẠO ĐƯỢC SẢN PHẨM
 *
 * VẤN ĐỀ THỰC TẾ:
 *   Bắt chọn model lúc thu máy, nhưng model đó chưa có trong danh mục — mà
 *   SALES không có quyền tạo sản phẩm. Nhân viên tắc, không thu được máy.
 *
 * CÁCH GỠ (tốt hơn cấp thêm quyền):
 *   Máy vào "MÁY CŨ CHỜ PHÂN LOẠI" — một mã hệ thống. Đến bước KỸ THUẬT KIỂM
 *   (do Kho/Quản lý làm, họ có quyền) mới xếp vào model thật.
 *
 * VÌ SAO KHÔNG CẤP QUYỀN TẠO SẢN PHẨM CHO SALES:
 *   Shop đang có 24 nhóm sản phẩm trùng tên vì mỗi người gõ một kiểu. Mở
 *   thêm cửa tạo mã là danh mục càng loạn. Hơn nữa lúc đứng trước khách,
 *   nhân viên không có thời gian đặt tên cho chuẩn.
 * ========================================================================== */
const BUCKET_SKU = "MAY-CU-CHO-PHAN-LOAI"

async function getBucketProduct(tx: any): Promise<string> {
  const found = await tx.product.findFirst({
    where: { sku: BUCKET_SKU },
    select: { id: true },
  })
  if (found) return found.id

  const cat = await tx.category.findFirst({ select: { id: true } })
  const p = await tx.product.create({
    data: {
      name: "MÁY CŨ CHỜ PHÂN LOẠI",
      sku: BUCKET_SKU,
      hasImei: true,
      salePrice: 0,
      active: true,
      ...(cat ? { categoryId: cat.id } : {}),
    },
  })
  return p.id
}

function genCode() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`
  return `TC-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`
}

/* ==========================================================================
 * 1. GỢI Ý GIÁ THU — từ những lần thu cùng model trước đó
 *
 *    Định giá sai là lỗ ngay từ đầu mà không ai biết cho tới lúc bán lại.
 *    Nhìn được shop từng thu model này bao nhiêu là chốt giá tự tin hơn.
 * ========================================================================== */
export async function suggestTradeInPrice(deviceName: string) {
  const session = await auth()
  if (!session?.user) return null
  const q = (deviceName || "").trim()
  if (q.length < 3) return null

  // So khớp lỏng theo tên máy — nhân viên gõ mỗi lần một kiểu
  const rows = await db.tradeIn.findMany({
    where: {
      deviceName: { contains: q.split(/\s+/)[0], mode: "insensitive" },
      status: { not: "CANCELLED" },
    },
    select: {
      deviceName: true,
      condition: true,
      quotedPrice: true,
      repairCost: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 8,
  })

  if (rows.length === 0) return { found: false as const }

  const gia = rows.map((r: any) => r.quotedPrice)
  return {
    found: true as const,
    count: rows.length,
    min: Math.min(...gia),
    max: Math.max(...gia),
    avg: Math.round(gia.reduce((a: number, b: number) => a + b, 0) / gia.length),
    history: rows.slice(0, 4).map((r: any) => ({
      deviceName: r.deviceName,
      condition: r.condition,
      price: r.quotedPrice,
      repairCost: r.repairCost,
      at: r.createdAt,
    })),
  }
}

/* ==========================================================================
 * 2. THU MÁY CŨ
 *
 *    Tạo 3 thứ trong MỘT giao dịch:
 *      • Phiếu thu cũ (chứng từ, có CCCD khách)
 *      • Phiếu nhập hàng (để giá vốn vào sổ đúng chỗ)
 *      • Máy trong kho, trạng thái CHỜ KIỂM TRA
 * ========================================================================== */
export async function createTradeIn(data: {
  /** SĐT khách — khoá nhận diện */
  phone: string
  customerName?: string
  /** 🔴 BẮT BUỘC — bằng chứng nguồn gốc máy */
  customerIdCard: string
  deviceName: string
  imei: string
  condition?: string
  quotedPrice: number
  payMethod: "CASH" | "TRANSFER"
  branchId: string
  /** Model để bán lại — ĐỂ TRỐNG nếu chưa có, kỹ thuật sẽ xếp lúc kiểm */
  productId?: string
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!BUY_ROLES.includes(role)) {
    return { error: "Bạn không có quyền thu máy cũ" }
  }
  const staffId = (session.user as any).id as string

  const phone = (data.phone || "").replace(/\D/g, "")
  if (phone.length < 9) return { error: "Số điện thoại khách không hợp lệ" }

  const cccd = (data.customerIdCard || "").replace(/\s/g, "")
  if (cccd.length < 9) {
    return {
      error:
        "Bắt buộc nhập số CCCD của khách. Đây là bằng chứng nguồn gốc máy — " +
        "thu phải máy không rõ nguồn gốc là rắc rối pháp lý thật.",
    }
  }

  const imei = (data.imei || "").replace(/\s/g, "").toUpperCase()
  if (imei.length < 6) return { error: "Nhập IMEI / Serial của máy cũ" }

  if (!data.deviceName?.trim()) return { error: "Ghi rõ tên máy thu vào" }
  const price = Math.round(data.quotedPrice)
  if (price <= 0) return { error: "Giá thu phải lớn hơn 0" }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền thu ở chi nhánh này" }
  }

  try {
    // IMEI đã có trong kho chưa? (máy đang bán, đang bảo hành...)
    const trung = await db.productUnit.findUnique({
      where: { imei },
      select: { id: true, status: true },
    })
    if (trung && trung.status !== "RETURNED_TO_SUPPLIER") {
      return {
        error: `IMEI ${imei} đã có trong hệ thống (trạng thái ${trung.status}) — kiểm tra lại.`,
      }
    }

    // Tìm / tạo khách
    const existing = await db.customer.findFirst({
      where: { phone: { contains: phone.slice(-9) } },
      select: { id: true, name: true, cccd: true },
    })
    let customerId: string
    if (existing) {
      customerId = existing.id
      // Lấp chỗ trống, không đè dữ liệu cũ
      const patch: any = {}
      if (data.customerName?.trim() && !existing.name?.trim()) {
        patch.name = data.customerName.trim()
      }
      if (!existing.cccd?.trim()) patch.cccd = cccd
      if (Object.keys(patch).length > 0) {
        await db.customer.update({ where: { id: existing.id }, data: patch })
      }
    } else {
      if (!data.customerName?.trim()) {
        return { error: "Khách mới — vui lòng nhập tên khách" }
      }
      const cus: any = await upsertCustomer({
        phone,
        name: data.customerName.trim(),
        cccd,
      })
      customerId = cus?.customer?.id ?? cus?.id
      if (!customerId) return { error: cus?.error ?? "Không tạo được hồ sơ khách" }
    }

    const result = await db.$transaction(async (tx: any) => {
      /* Chưa chọn model → cho vào kho tạm, kỹ thuật xếp sau */
      const productId = data.productId || (await getBucketProduct(tx))

      /* ① PHIẾU NHẬP — để giá vốn vào đúng sổ mua hàng.
       * Không có nhà cung cấp: người bán chính là khách. Ghi rõ trong ghi chú
       * để sau này đọc lại biết máy này từ đâu ra. */
      const po = await tx.purchaseOrder.create({
        data: {
          code: `NK-TC-${Date.now().toString().slice(-8)}`,
          branchId: data.branchId,
          supplierId: null,
          staffId,
          totalAmount: price,
          paidAmount: price, // trả khách ngay khi thu
          note: `Thu cũ từ khách ${data.customerName ?? ""} ${phone} · CCCD ${cccd}`,
          items: {
            create: [{ productId, qty: 1, costPrice: price }],
          },
        },
      })

      /* ② MÁY VÀO KHO — trạng thái CHỜ KIỂM TRA, chưa bán được */
      const unit = trung
        ? await tx.productUnit.update({
            where: { id: trung.id },
            data: {
              productId,
              branchId: data.branchId,
              costPrice: price,
              salePrice: null,
              condition: data.condition?.trim() || null,
              status: "PENDING_QC",
              purchaseOrderId: po.id,
              soldDate: null,
              note: `Thu cũ ${formatDate(new Date())} · IMEI ${imei}`,
            },
          })
        : await tx.productUnit.create({
            data: {
              imei,
              productId,
              branchId: data.branchId,
              costPrice: price,
              condition: data.condition?.trim() || null,
              status: "PENDING_QC",
              purchaseOrderId: po.id,
              note: `Thu cũ ${formatDate(new Date())}`,
            },
          })

      // Tồn tổng của model
      await tx.product.update({
        where: { id: productId },
        data: { stockQty: { increment: 1 } },
      })

      await tx.stockMovement.create({
        data: {
          type: "IN", // MovementType chỉ có IN/OUT_SALE/OUT_WARRANTY/TRANSFER/ADJUST
          productId,
          unitId: unit.id,
          qty: 1,
          branchId: data.branchId,
          note: `Thu cũ của khách · ${data.deviceName.trim()} · IMEI ${imei}`,
          refId: po.id,
        },
      })

      /* ③ PHIẾU THU CŨ — chứng từ chính, giữ CCCD tại thời điểm thu */
      const t = await tx.tradeIn.create({
        data: {
          code: genCode(),
          type: "BUY_ONLY",
          status: "PENDING_QC",
          customerId,
          branchId: data.branchId,
          staffId,
          deviceName: data.deviceName.trim(),
          imei,
          condition: data.condition?.trim() || null,
          quotedPrice: price,
          customerIdCard: cccd,
          payMethod: data.payMethod,
          unitId: unit.id,
          purchaseOrderId: po.id,
          note: data.note?.trim() || null,
        },
      })

      return { t, unit, po }
    })

    await logAction({
      action: "CREATE_TRADE_IN",
      targetType: "TradeIn",
      targetId: result.t.id,
      branchId: data.branchId,
      detail:
        `Thu cũ ${result.t.code} · ${data.deviceName.trim()} · IMEI ${imei} · ` +
        `${price.toLocaleString("vi-VN")}đ · ` +
        `${data.payMethod === "CASH" ? "tiền mặt" : "chuyển khoản"} · ` +
        `khách ${phone} CCCD ${cccd} · CHỜ KỸ THUẬT KIỂM`,
    })

    revalidatePath("/thu-cu")
    revalidatePath("/inventory")
    revalidatePath("/reports")
    return { success: true, id: result.t.id, code: result.t.code }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. KỸ THUẬT KIỂM XONG — MỞ BÁN
 *
 *    Đây là lúc CỘNG CHI PHÍ SỬA VÀO GIÁ VỐN. Thu 5tr, sửa 800k thì giá vốn
 *    thật 5,8tr. Bỏ qua bước này là mỗi con máy cũ đều báo lãi cao hơn thực
 *    tế đúng bằng tiền đã sửa.
 * ========================================================================== */
export async function approveTradeInQC(data: {
  id: string
  /** 🔴 BẮT BUỘC nếu máy đang nằm trong kho tạm "chờ phân loại".
   *    Đây là lúc người CÓ QUYỀN (Kho/Quản lý) xếp máy vào đúng model. */
  productId?: string
  /** Chi phí đã bỏ ra để máy bán được — cộng vào giá vốn */
  repairCost?: number
  /** Tình trạng sau khi kiểm — ghi đè tình trạng lúc thu */
  condition?: string
  /** Giá bán dự kiến — điền luôn cho khỏi quên */
  salePrice?: number
  qcNote?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!QC_ROLES.includes(role)) {
    return { error: "Chỉ Kho / Quản lý trở lên được xác nhận đã kiểm máy" }
  }

  try {
    const t: any = await db.tradeIn.findUnique({
      where: { id: data.id },
      select: {
        id: true, code: true, status: true, unitId: true,
        quotedPrice: true, deviceName: true, imei: true,
      },
    })
    if (!t) return { error: "Không tìm thấy phiếu thu cũ" }
    if (t.status === "CANCELLED") return { error: "Phiếu đã huỷ" }
    if (t.status === "READY") return { error: "Máy này đã được mở bán rồi" }
    if (!t.unitId) return { error: "Phiếu chưa gắn máy trong kho" }

    const repairCost = Math.max(0, Math.round(data.repairCost ?? 0))
    const giaVonMoi = t.quotedPrice + repairCost

    /* Máy đang ở kho tạm thì BẮT BUỘC xếp model trước khi mở bán —
     * không thì nó nằm mãi trong "MÁY CŨ CHỜ PHÂN LOẠI", tìm không ra. */
    const unit = await db.productUnit.findUnique({
      where: { id: t.unitId },
      select: { id: true, productId: true, product: { select: { sku: true } } },
    })
    const dangOKhoTam = unit?.product?.sku === BUCKET_SKU
    if (dangOKhoTam && !data.productId) {
      return {
        error:
          "Máy này chưa xếp vào model nào. Chọn model để máy hiện đúng chỗ " +
          "khi bán lại. Chưa có model phù hợp thì tạo ở trang Hàng hoá trước.",
      }
    }

    await db.$transaction(async (tx: any) => {
      /* Chuyển máy sang model thật — phải dời tồn giữa hai mã */
      if (data.productId && unit && data.productId !== unit.productId) {
        await tx.product.update({
          where: { id: unit.productId },
          data: { stockQty: { decrement: 1 } },
        })
        await tx.product.update({
          where: { id: data.productId },
          data: { stockQty: { increment: 1 } },
        })
      }

      await tx.productUnit.update({
        where: { id: t.unitId },
        data: {
          status: "IN_STOCK", // 🔓 giờ mới bán được
          costPrice: giaVonMoi, // 🔴 giá thu + chi phí sửa
          ...(data.productId ? { productId: data.productId } : {}),
          ...(data.condition?.trim() ? { condition: data.condition.trim() } : {}),
          ...(data.salePrice && data.salePrice > 0
            ? { salePrice: Math.round(data.salePrice) }
            : {}),
        },
      })

      await tx.tradeIn.update({
        where: { id: t.id },
        data: {
          status: "READY",
          qcAt: new Date(),
          qcById: (session.user as any).id,
          qcNote: data.qcNote?.trim() || null,
          repairCost,
        },
      })
    })

    await logAction({
      action: "APPROVE_TRADE_IN_QC",
      targetType: "TradeIn",
      targetId: t.id,
      detail:
        `Kiểm xong máy thu cũ ${t.code} · ${t.deviceName} · IMEI ${t.imei} · ` +
        `giá thu ${t.quotedPrice.toLocaleString("vi-VN")}đ` +
        (repairCost > 0
          ? ` + sửa ${repairCost.toLocaleString("vi-VN")}đ = giá vốn ${giaVonMoi.toLocaleString("vi-VN")}đ`
          : "") +
        " · ĐÃ MỞ BÁN",
    })

    revalidatePath("/thu-cu")
    revalidatePath("/inventory")
    return { success: true, costPrice: giaVonMoi }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. HUỶ PHIẾU THU CŨ (thu nhầm / khách đổi ý lấy lại máy)
 * ========================================================================== */
export async function cancelTradeIn(data: { id: string; reason: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
    return { error: "Chỉ Quản lý trở lên được huỷ phiếu thu cũ" }
  }
  if (!data.reason?.trim()) return { error: "Bắt buộc ghi lý do huỷ" }

  try {
    const t: any = await db.tradeIn.findUnique({
      where: { id: data.id },
      select: { id: true, code: true, status: true, unitId: true, quotedPrice: true },
    })
    if (!t) return { error: "Không tìm thấy phiếu" }
    if (t.status === "CANCELLED") return { error: "Phiếu đã huỷ rồi" }

    if (t.unitId) {
      const u = await db.productUnit.findUnique({
        where: { id: t.unitId },
        select: { status: true, productId: true, branchId: true, imei: true },
      })
      if (u && !["PENDING_QC", "IN_STOCK"].includes(u.status)) {
        return {
          error: `Máy đã ${u.status} — không huỷ phiếu được. Xử lý giao dịch kia trước.`,
        }
      }

      await db.$transaction(async (tx: any) => {
        if (u) {
          await tx.product.update({
            where: { id: u.productId },
            data: { stockQty: { decrement: 1 } },
          })
          await tx.stockMovement.create({
            data: {
              type: "ADJUST",
              productId: u.productId,
              unitId: null,
              qty: -1,
              branchId: u.branchId,
              note: `Huỷ phiếu thu cũ ${t.code} · trả máy ${u.imei} lại cho khách · ${data.reason.trim()}`,
              refId: t.id,
            },
          })
          await tx.productUnit.delete({ where: { id: t.unitId } })
        }
        await tx.tradeIn.update({
          where: { id: t.id },
          data: { status: "CANCELLED", cancelReason: data.reason.trim(), unitId: null },
        })
      })
    }

    await logAction({
      action: "CANCEL_TRADE_IN",
      targetType: "TradeIn",
      targetId: t.id,
      detail: `Huỷ phiếu thu cũ ${t.code} · hoàn ${t.quotedPrice.toLocaleString("vi-VN")}đ · lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/thu-cu")
    revalidatePath("/inventory")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 5. DANH SÁCH + CON SỐ CẦN NHÌN
 * ========================================================================== */
export async function getTradeIns(params?: {
  status?: string
  branchId?: string
  from?: string
  to?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  let branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}
  if (params?.branchId && (scoped === null || scoped.includes(params.branchId))) {
    branchFilter = { branchId: params.branchId }
  }

  const list = await db.tradeIn.findMany({
    where: {
      ...branchFilter,
      ...(params?.status ? { status: params.status as any } : {}),
      ...(params?.from || params?.to
        ? {
            createdAt: {
              ...(params.from ? { gte: new Date(params.from + "T00:00:00") } : {}),
              ...(params.to ? { lte: new Date(params.to + "T23:59:59") } : {}),
            },
          }
        : {}),
    },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  })

  /* Máy nào đang nằm ở kho tạm "chờ phân loại" — để giao diện bắt xếp model */
  const unitIds = list.map((r: any) => r.unitId).filter(Boolean) as string[]
  const units = unitIds.length
    ? await db.productUnit.findMany({
        where: { id: { in: unitIds } },
        select: { id: true, product: { select: { sku: true } } },
      })
    : []
  const bucketUnits = new Set(
    units.filter((u: any) => u.product?.sku === BUCKET_SKU).map((u: any) => u.id)
  )

  const now = Date.now()
  return list.map((r: any) => ({
    id: r.id,
    code: r.code,
    status: r.status,
    deviceName: r.deviceName,
    imei: r.imei,
    condition: r.condition,
    quotedPrice: r.quotedPrice,
    repairCost: r.repairCost,
    costPrice: r.quotedPrice + r.repairCost,
    payMethod: r.payMethod,
    customerName: r.customer?.name ?? "",
    customerPhone: r.customer?.phone ?? "",
    customerIdCard: r.customerIdCard,
    staffName: r.staff?.name ?? "",
    branchName: r.branch?.name ?? "",
    createdAt: r.createdAt,
    qcAt: r.qcAt,
    unitId: r.unitId,
    /** 🆕 Đang ở kho tạm, phải xếp model trước khi mở bán */
    needProduct: r.unitId ? bucketUnits.has(r.unitId) : false,
    /** Chờ kiểm bao nhiêu ngày — để nhắc kỹ thuật */
    waitingDays:
      r.status === "PENDING_QC"
        ? Math.floor((now - r.createdAt.getTime()) / 86_400_000)
        : 0,
  }))
}

/** Đang có bao nhiêu máy cũ chờ kiểm — tiền đang nằm im */
export async function getTradeInSummary() {
  const session = await auth()
  if (!session?.user) return null

  const rows = await db.tradeIn.findMany({
    where: { status: "PENDING_QC" },
    select: { quotedPrice: true, createdAt: true },
  })

  const now = Date.now()
  let lauNhat = 0
  for (const r of rows) {
    const d = Math.floor((now - r.createdAt.getTime()) / 86_400_000)
    if (d > lauNhat) lauNhat = d
  }

  return {
    soMay: rows.length,
    tongTien: rows.reduce((s: number, r: any) => s + r.quotedPrice, 0),
    choLauNhat: lauNhat,
  }
}

/* ==========================================================================
 * 6. THU CŨ NGAY TRONG ĐƠN BÁN — dùng cho luồng ĐỔI MÁY MỚI ở POS
 *
 *    Gọi từ createOrder(), BÊN TRONG cùng giao dịch bán hàng. Nếu tách ra
 *    thì có lúc bán được máy mới mà máy cũ không vào kho — hoặc ngược lại.
 * ========================================================================== */
export async function createTradeInInOrder(
  tx: any,
  data: {
    customerId: string
    branchId: string
    staffId: string
    orderId: string
    deviceName: string
    imei: string
    condition?: string
    quotedPrice: number
    customerIdCard: string
    /** Để trống nếu chưa có model — kỹ thuật xếp lúc kiểm */
    productId?: string
    /** 🆕 Tiền shop trả lại khách khi máy cũ đắt hơn đơn hàng */
    cashBack?: number
    cashBackMethod?: "CASH" | "TRANSFER"
  }
) {
  /* 🔒 VÁ 22/07 — hàm này export trong file "use server" nên gọi được thẳng
   * từ trình duyệt. Tham số đầu là Prisma transaction client (không truyền
   * qua mạng được) nên rủi ro thấp, nhưng vẫn chốt cho kín. */
  const _s = await auth()
  if (!_s?.user) throw new Error("Không có quyền thực hiện thao tác này")

  const imei = data.imei.replace(/\s/g, "").toUpperCase()
  // Chưa chọn model → vào kho tạm, kỹ thuật xếp sau
  const productId = data.productId || (await getBucketProduct(tx))

  const trung = await tx.productUnit.findUnique({
    where: { imei },
    select: { id: true, status: true },
  })
  if (trung && trung.status !== "RETURNED_TO_SUPPLIER") {
    throw new Error(`IMEI máy cũ ${imei} đã có trong hệ thống — kiểm tra lại`)
  }

  const po = await tx.purchaseOrder.create({
    data: {
      code: `NK-TC-${Date.now().toString().slice(-8)}`,
      branchId: data.branchId,
      supplierId: null,
      staffId: data.staffId,
      totalAmount: data.quotedPrice,
      // Trả bằng cách TRỪ VÀO ĐƠN, không phải tiền mặt
      paidAmount: data.quotedPrice,
      note: `Thu cũ đổi mới · trừ vào đơn bán · CCCD ${data.customerIdCard}`,
      items: {
        create: [
          { productId, qty: 1, costPrice: data.quotedPrice },
        ],
      },
    },
  })

  const unit = trung
    ? await tx.productUnit.update({
        where: { id: trung.id },
        data: {
          productId,
          branchId: data.branchId,
          costPrice: data.quotedPrice,
          salePrice: null,
          condition: data.condition?.trim() || null,
          status: "PENDING_QC",
          purchaseOrderId: po.id,
          soldDate: null,
        },
      })
    : await tx.productUnit.create({
        data: {
          imei,
          productId,
          branchId: data.branchId,
          costPrice: data.quotedPrice,
          condition: data.condition?.trim() || null,
          status: "PENDING_QC",
          purchaseOrderId: po.id,
          note: `Thu cũ đổi mới ${formatDate(new Date())}`,
        },
      })

  await tx.product.update({
    where: { id: productId },
    data: { stockQty: { increment: 1 } },
  })

  await tx.stockMovement.create({
    data: {
      type: "IN",
      productId,
      unitId: unit.id,
      qty: 1,
      branchId: data.branchId,
      note: `Thu cũ đổi mới · ${data.deviceName} · IMEI ${imei}`,
      refId: po.id,
    },
  })

  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`
  const t = await tx.tradeIn.create({
    data: {
      code: `TC-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`,
      type: "TRADE_IN",
      status: "PENDING_QC",
      customerId: data.customerId,
      branchId: data.branchId,
      staffId: data.staffId,
      deviceName: data.deviceName.trim(),
      imei,
      condition: data.condition?.trim() || null,
      quotedPrice: data.quotedPrice,
      customerIdCard: data.customerIdCard,
      payMethod: "CASH", // phần trừ vào đơn không có hình thức thanh toán
      // 🆕 Phần dư trả lại khách bằng tiền mặt / chuyển khoản
      cashBack: Math.max(0, Math.round(data.cashBack ?? 0)),
      ...(data.cashBack && data.cashBack > 0
        ? { cashBackMethod: data.cashBackMethod ?? "CASH" }
        : {}),
      unitId: unit.id,
      purchaseOrderId: po.id,
      orderId: data.orderId,
      note:
        data.cashBack && data.cashBack > 0
          ? `Đổi máy mới · máy cũ đắt hơn đơn · SHOP TRẢ LẠI KHÁCH ${data.cashBack.toLocaleString("vi-VN")}đ`
          : "Đổi máy mới — tiền máy cũ trừ vào hoá đơn",
    },
  })

  return { tradeIn: t, unit, po }
}
