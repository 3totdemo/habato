"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"
import { upsertCustomer } from "@/actions/customer"
import { endOfDayVN } from "@/lib/date-range"

/**
 * ============================================================================
 * ĐƠN ĐẶT TRƯỚC & TIỀN CỌC
 * ----------------------------------------------------------------------------
 * 🔴 NGUYÊN TẮC SỐ MỘT — TIỀN CỌC KHÔNG PHẢI DOANH THU
 *    Khách cọc 2 triệu = shop ĐANG GIỮ HỘ tiền của khách. Chỉ khi giao máy
 *    nó mới thành doanh thu (lúc đó tiền đã nằm trong Order). Nên bảng này
 *    tách hẳn khỏi Order, không bao giờ lọt vào báo cáo doanh thu.
 *    NHƯNG tiền có vào két thật → vẫn phải hiện ở Dòng tiền. Xem
 *    getPaymentMethodReport() trong actions/reports.ts.
 *
 * 🎯 NGUYÊN TẮC SỐ HAI — ÍT THAO TÁC NHẤT CÓ THỂ
 *    Nhân viên đang nhắn tin với khách, không có thời gian điền form dài.
 *    Nên TẠO ĐƠN + NHẬN CỌC gộp làm MỘT bước. Bắt buộc đúng 2 thứ:
 *    số điện thoại và khách muốn mua gì. Còn lại tuỳ chọn.
 * ============================================================================
 */

/** Vai được TẠO đơn và NHẬN cọc */
const TAKE_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"]
/** Vai được DUYỆT HOÀN cọc — tiền mặt đi ra, phải chặt hơn */
const REFUND_ROLES = ["OWNER", "ADMIN", "MANAGER"]

/** Giữ hàng thêm bao nhiêu ngày sau lịch hẹn (chủ shop chốt: 4 ngày) */
const HOLD_DAYS_AFTER_EXPECTED = 4

function genCode() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`
  return `DH-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`
}

/* ══════════════════════════════════════════════════════════════════════════
 * TÁCH GIÁ BÁO: SỐ hay CHỮ?
 *
 * Gõ "8500000" / "8.500.000" → giá CHÍNH XÁC, lưu vào số để tính "còn phải thu".
 * Gõ "hơn 8 triệu" / "khoảng 8-9tr" → chưa chốt, lưu nguyên chữ.
 *
 * Không bắt nhân viên chọn kiểu — hệ thống tự hiểu. Đứng trước khách không ai
 * có thời gian nghĩ xem nên điền ô nào.
 * ══════════════════════════════════════════════════════════════════════════ */
function parseQuoted(raw?: string): { quotedPrice: number; quotedNote: string | null } {
  const t = (raw ?? "").trim()
  if (!t) return { quotedPrice: 0, quotedNote: null }
  if (/^[\d.,\s]+$/.test(t)) {
    const n = parseInt(t.replace(/[^\d]/g, "")) || 0
    if (n > 0) return { quotedPrice: n, quotedNote: null }
  }
  return { quotedPrice: 0, quotedNote: t }
}

/** Hạn giữ = lịch hẹn (hoặc hôm nay) + 4 ngày */
function calcHoldUntil(expected?: Date | null): Date {
  const base = expected ? new Date(expected) : new Date()
  // Hết ngày theo GIỜ VIỆT NAM — setHours() sẽ cắt theo giờ máy chủ UTC,
  // thành ra hạn giữ kéo dài thêm 7 tiếng so với ý định.
  return endOfDayVN(new Date(base.getTime() + HOLD_DAYS_AFTER_EXPECTED * 86_400_000))
}

/** Tính lại tổng cọc / tổng hoàn từ SỔ — không bao giờ sửa tay 2 cột này */
async function recalcTotals(reservationId: string, tx?: any) {
  const client: any = tx ?? db
  const rows = await client.reservationPayment.findMany({
    where: { reservationId },
    select: { type: true, amount: true },
  })
  const depositTotal = rows
    .filter((r: any) => r.type === "DEPOSIT")
    .reduce((s: number, r: any) => s + r.amount, 0)
  const refundTotal = rows
    .filter((r: any) => r.type === "REFUND")
    .reduce((s: number, r: any) => s + r.amount, 0)

  await client.reservation.update({
    where: { id: reservationId },
    data: { depositTotal, refundTotal },
  })
  return { depositTotal, refundTotal, net: depositTotal - refundTotal }
}

/* ==========================================================================
 * 1. TẠO ĐƠN ĐẶT — gộp luôn nhận cọc để nhân viên chỉ làm MỘT bước
 * ========================================================================== */
export async function createReservation(data: {
  /** SĐT khách — khoá đồng bộ, bắt buộc */
  phone: string
  customerName?: string
  /** Khách muốn mua gì — bắt buộc, chữ tự do */
  wantNote: string
  branchId: string
  productId?: string | null
  /** Giữ đích danh máy này cho khách */
  unitId?: string | null
  /** Giá báo — nhận CẢ SỐ lẫn CHỮ ("hơn 8 triệu") */
  quotedText?: string
  expectedDate?: string | null
  /** Cọc luôn — bỏ trống nếu khách chưa cọc */
  depositAmount?: number
  depositMethod?: "CASH" | "TRANSFER" | "CARD"
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!TAKE_ROLES.includes(role)) {
    return { error: "Bạn không có quyền tạo đơn đặt" }
  }
  const staffId = (session.user as any).id as string

  const phone = (data.phone || "").replace(/\D/g, "")
  if (phone.length < 9) return { error: "Số điện thoại không hợp lệ" }
  if (!data.wantNote?.trim()) {
    return { error: "Ghi rõ khách muốn mua gì (VD: iPhone 14 Pro Max 256 Tím)" }
  }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền tạo đơn ở chi nhánh này" }
  }

  const deposit = Math.max(0, Math.round(data.depositAmount ?? 0))

  try {
    /* 🔴 SỬA 21/07 — HAI LỖI Ở ĐÂY:
     *
     * ① KHÁCH CŨ KHÔNG PHẢI NHẬP LẠI TÊN.
     *    Bản cũ luôn gọi upsertCustomer, mà hàm đó BẮT BUỘC có tên. Nhân viên
     *    gõ SĐT khách quen rồi bỏ trống ô tên → lỗi "Không tạo được hồ sơ
     *    khách", chẳng hiểu vì sao. Giờ tìm khách trước, có rồi thì dùng luôn.
     *
     * ② KHÔNG GHI ĐÈ TÊN KHÁCH CŨ.
     *    upsertCustomer làm `name: name || existing.name` — nghĩa là gõ tên
     *    khác là ĐÈ MẤT tên cũ. Cùng một SĐT mà mỗi lần một kiểu ("A Thịnh" /
     *    "Anh Thịnh" / "Thịnh") thì hồ sơ nhảy loạn, đúng cái chồng chéo cần
     *    tránh. Giờ chỉ điền tên khi khách CHƯA có tên.
     */
    const existing = await db.customer.findFirst({
      where: { phone: { contains: phone.slice(-9) } },
      select: { id: true, name: true },
    })

    let customerId: string
    if (existing) {
      customerId = existing.id
      // Chỉ lấp chỗ trống, TUYỆT ĐỐI không đè tên đã có
      const newName = data.customerName?.trim()
      if (newName && !existing.name?.trim()) {
        await db.customer.update({
          where: { id: existing.id },
          data: { name: newName },
        })
      }
    } else {
      // Khách MỚI thì bắt buộc có tên — không thì hồ sơ vô danh
      const newName = data.customerName?.trim()
      if (!newName) {
        return { error: "Khách mới — vui lòng nhập tên khách" }
      }
      const cus: any = await upsertCustomer({ phone, name: newName })
      customerId = cus?.customer?.id ?? cus?.id
      if (!customerId) {
        return { error: cus?.error ?? "Không tạo được hồ sơ khách" }
      }
    }

    const expected = data.expectedDate ? new Date(data.expectedDate) : null

    const result = await db.$transaction(async (tx: any) => {
      // Máy đã bị đơn khác giữ chưa?
      if (data.unitId) {
        const held = await tx.reservation.findFirst({
          where: {
            unitId: data.unitId,
            status: { in: ["CONSULTING", "DEPOSITED", "READY"] },
          },
          select: { code: true },
        })
        if (held) {
          throw new Error(`Máy này đang được giữ cho đơn ${held.code}`)
        }
      }

      const r = await tx.reservation.create({
        data: {
          code: genCode(),
          customerId,
          branchId: data.branchId,
          staffId,
          status: deposit > 0 ? "DEPOSITED" : "CONSULTING",
          productId: data.productId || null,
          unitId: data.unitId || null,
          wantNote: data.wantNote.trim(),
          ...parseQuoted(data.quotedText),
          expectedDate: expected,
          holdUntil: calcHoldUntil(expected),
          note: data.note?.trim() || null,
        },
      })

      if (deposit > 0) {
        await tx.reservationPayment.create({
          data: {
            reservationId: r.id,
            type: "DEPOSIT",
            amount: deposit,
            method: data.depositMethod ?? "CASH",
            staffId,
            note: "Cọc lần đầu khi tạo đơn",
          },
        })
        await tx.reservation.update({
          where: { id: r.id },
          data: { depositTotal: deposit },
        })
      }

      return r
    })

    await logAction({
      action: "CREATE_RESERVATION",
      targetType: "Reservation",
      targetId: result.id,
      branchId: data.branchId,
      detail:
        `Đơn đặt ${result.code} · ${data.wantNote.trim()} · SĐT ${phone}` +
        (deposit > 0 ? ` · cọc ${deposit.toLocaleString("vi-VN")}đ` : " · chưa cọc"),
    })

    revalidatePath("/reservations")
    revalidatePath("/pos")
    return { success: true, id: result.id, code: result.code }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 2. NHẬN THÊM CỌC — khách cọc làm nhiều lần
 * ========================================================================== */
export async function addDeposit(data: {
  reservationId: string
  amount: number
  method?: "CASH" | "TRANSFER" | "CARD"
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!TAKE_ROLES.includes(role)) return { error: "Bạn không có quyền nhận cọc" }
  const staffId = (session.user as any).id as string

  const amount = Math.round(data.amount)
  if (amount <= 0) return { error: "Số tiền cọc phải lớn hơn 0" }

  try {
    const r: any = await db.reservation.findUnique({
      where: { id: data.reservationId },
      select: { id: true, code: true, status: true },
    })
    if (!r) return { error: "Không tìm thấy đơn đặt" }
    if (["COMPLETED", "CANCELLED"].includes(r.status)) {
      return { error: "Đơn đã đóng, không nhận thêm cọc được" }
    }

    await db.reservationPayment.create({
      data: {
        reservationId: r.id,
        type: "DEPOSIT",
        amount,
        method: data.method ?? "CASH",
        staffId,
        note: data.note?.trim() || null,
      },
    })
    const t = await recalcTotals(r.id)

    // Chưa cọc → giờ đã cọc
    if (r.status === "CONSULTING") {
      await db.reservation.update({
        where: { id: r.id },
        data: { status: "DEPOSITED" },
      })
    }

    await logAction({
      action: "ADD_DEPOSIT",
      targetType: "Reservation",
      targetId: r.id,
      detail: `Đơn ${r.code} · nhận cọc ${amount.toLocaleString("vi-VN")}đ · tổng cọc ${t.depositTotal.toLocaleString("vi-VN")}đ`,
    })

    revalidatePath("/reservations")
    revalidatePath(`/reservations/${r.id}`)
    return { success: true, ...t }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. HOÀN CỌC — tiền mặt đi ra, chỉ MANAGER trở lên
 *    Chủ shop chốt: HOÀN ĐỦ, KHÔNG giữ phí.
 * ========================================================================== */
export async function refundDeposit(data: {
  reservationId: string
  /** Bỏ trống = hoàn hết phần còn lại */
  amount?: number
  method?: "CASH" | "TRANSFER" | "CARD"
  reason: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!REFUND_ROLES.includes(role)) {
    return { error: "Chỉ Quản lý trở lên được duyệt hoàn cọc" }
  }
  if (!data.reason?.trim()) return { error: "Bắt buộc ghi lý do hoàn cọc" }
  const staffId = (session.user as any).id as string

  try {
    const r: any = await db.reservation.findUnique({
      where: { id: data.reservationId },
      select: {
        id: true,
        code: true,
        status: true,
        depositTotal: true,
        refundTotal: true,
        unitId: true,
      },
    })
    if (!r) return { error: "Không tìm thấy đơn đặt" }

    const conLai = r.depositTotal - r.refundTotal
    if (conLai <= 0) return { error: "Đơn này không còn tiền cọc để hoàn" }

    const amount = data.amount ? Math.round(data.amount) : conLai
    if (amount <= 0) return { error: "Số tiền hoàn phải lớn hơn 0" }
    if (amount > conLai) {
      return {
        error: `Chỉ còn ${conLai.toLocaleString("vi-VN")}đ cọc, không hoàn được ${amount.toLocaleString("vi-VN")}đ`,
      }
    }

    await db.$transaction(async (tx: any) => {
      await tx.reservationPayment.create({
        data: {
          reservationId: r.id,
          type: "REFUND",
          amount,
          method: data.method ?? "CASH",
          staffId,
          note: data.reason.trim(),
        },
      })
      await recalcTotals(r.id, tx)

      // Hoàn hết → đóng đơn và NHẢ MÁY ra để bán được ngay
      if (amount >= conLai) {
        await tx.reservation.update({
          where: { id: r.id },
          data: {
            status: "CANCELLED",
            cancelReason: data.reason.trim(),
            unitId: null,
          },
        })
      }
    })

    await logAction({
      action: "REFUND_DEPOSIT",
      targetType: "Reservation",
      targetId: r.id,
      detail:
        `Đơn ${r.code} · HOÀN ${amount.toLocaleString("vi-VN")}đ · ` +
        `lý do: ${data.reason.trim()}` +
        (amount >= conLai ? " · đơn đã huỷ, nhả máy" : ""),
    })

    revalidatePath("/reservations")
    revalidatePath(`/reservations/${r.id}`)
    revalidatePath("/reports")
    return { success: true, refunded: amount }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. ĐỔI TRẠNG THÁI / GIA HẠN GIỮ HÀNG
 * ========================================================================== */
export async function updateReservation(data: {
  id: string
  status?: "CONSULTING" | "DEPOSITED" | "READY" | "CANCELLED" | "EXPIRED"
  unitId?: string | null
  expectedDate?: string | null
  /** Gia hạn giữ thêm N ngày kể từ hôm nay */
  extendDays?: number
  wantNote?: string
  /** Giá báo — nhận CẢ SỐ lẫn CHỮ ("hơn 8 triệu") */
  quotedText?: string
  note?: string
  cancelReason?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!TAKE_ROLES.includes(role)) return { error: "Bạn không có quyền sửa đơn đặt" }

  try {
    const old: any = await db.reservation.findUnique({
      where: { id: data.id },
      select: { code: true, status: true, unitId: true, depositTotal: true, refundTotal: true },
    })
    if (!old) return { error: "Không tìm thấy đơn đặt" }

    // Huỷ đơn còn tiền cọc → phải hoàn trước, không cho huỷ trắng
    if (data.status === "CANCELLED" && old.depositTotal - old.refundTotal > 0) {
      return {
        error:
          "Đơn còn tiền cọc chưa hoàn. Hãy bấm HOÀN CỌC trước — hoàn xong đơn tự huỷ.",
      }
    }

    // Giữ máy: kiểm máy có đang bị đơn khác giữ không
    if (data.unitId) {
      const held = await db.reservation.findFirst({
        where: {
          unitId: data.unitId,
          id: { not: data.id },
          status: { in: ["CONSULTING", "DEPOSITED", "READY"] },
        },
        select: { code: true },
      })
      if (held) return { error: `Máy này đang được giữ cho đơn ${held.code}` }
    }

    const patch: any = {}
    if (data.status) patch.status = data.status
    if (data.unitId !== undefined) patch.unitId = data.unitId || null
    if (data.wantNote?.trim()) patch.wantNote = data.wantNote.trim()
    if (data.quotedText !== undefined) {
      Object.assign(patch, parseQuoted(data.quotedText))
    }
    if (data.note !== undefined) patch.note = data.note?.trim() || null
    if (data.cancelReason) patch.cancelReason = data.cancelReason.trim()

    if (data.expectedDate !== undefined) {
      const ex = data.expectedDate ? new Date(data.expectedDate) : null
      patch.expectedDate = ex
      patch.holdUntil = calcHoldUntil(ex)
    }
    if (data.extendDays && data.extendDays > 0) {
      patch.holdUntil = endOfDayVN(
        new Date(Date.now() + data.extendDays * 86_400_000)
      )
    }

    await db.reservation.update({ where: { id: data.id }, data: patch })

    const changes: string[] = []
    if (data.status && data.status !== old.status) {
      changes.push(`trạng thái ${old.status} → ${data.status}`)
    }
    if (data.extendDays) changes.push(`gia hạn giữ thêm ${data.extendDays} ngày`)
    if (data.unitId !== undefined) {
      changes.push(data.unitId ? "gắn máy giữ chỗ" : "nhả máy")
    }

    if (changes.length > 0) {
      await logAction({
        action: "UPDATE_RESERVATION",
        targetType: "Reservation",
        targetId: data.id,
        detail: `Đơn ${old.code} · ${changes.join(" · ")}`,
      })
    }

    revalidatePath("/reservations")
    revalidatePath(`/reservations/${data.id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 5. TRA ĐƠN ĐANG MỞ CỦA MỘT KHÁCH — POS gọi khi gõ SĐT
 *
 *    ⚠️ CỐ Ý KHÔNG tự động áp dụng. Một khách có thể có 2–3 đơn (đặt cho
 *    mình, cho người nhà). Máy tự chọn nhầm là trừ nhầm tiền, phát hiện ra
 *    thì khách đã về. Trả danh sách về, để nhân viên bấm chọn.
 * ========================================================================== */
export async function getOpenReservationsByPhone(phone: string) {
  const session = await auth()
  if (!session?.user) return []
  const p = (phone || "").replace(/\D/g, "")
  if (p.length < 9) return []

  const list = await db.reservation.findMany({
    where: {
      customer: { phone: { contains: p.slice(-9) } },
      status: { in: ["CONSULTING", "DEPOSITED", "READY", "EXPIRED"] },
    },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  })

  return list.map((r: any) => ({
    id: r.id,
    code: r.code,
    status: r.status,
    wantNote: r.wantNote,
    quotedPrice: r.quotedPrice,
    quotedNote: r.quotedNote,
    depositLeft: r.depositTotal - r.refundTotal,
    unitId: r.unitId,
    holdUntil: r.holdUntil,
    createdAt: r.createdAt,
    customerName: r.customer?.name ?? "",
    staffName: r.staff?.name ?? "",
  }))
}

/* ==========================================================================
 * 6. MÁY NÀY CÓ ĐANG GIỮ CHO AI KHÔNG — POS cảnh báo trước khi bán
 * ========================================================================== */
export async function checkUnitHeld(unitId: string) {
  const session = await auth()
  if (!session?.user) return null

  const r: any = await db.reservation.findFirst({
    where: {
      unitId,
      status: { in: ["CONSULTING", "DEPOSITED", "READY"] },
    },
    include: { customer: { select: { name: true, phone: true } } },
  })
  if (!r) return null

  return {
    code: r.code,
    customerName: r.customer?.name ?? "khách",
    customerPhone: r.customer?.phone ?? "",
    depositLeft: r.depositTotal - r.refundTotal,
    holdUntil: r.holdUntil,
  }
}

/* ==========================================================================
 * 7. DANH SÁCH ĐƠN ĐẶT
 * ========================================================================== */
export async function getReservations(params?: {
  status?: string
  branchId?: string
  q?: string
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

  const list = await db.reservation.findMany({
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
      product: { select: { name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 300,
  })

  const now = Date.now()
  return list.map((r: any) => ({
    id: r.id,
    code: r.code,
    status: r.status,
    wantNote: r.wantNote,
    quotedPrice: r.quotedPrice,
    quotedNote: r.quotedNote,
    depositTotal: r.depositTotal,
    refundTotal: r.refundTotal,
    depositLeft: r.depositTotal - r.refundTotal,
    expectedDate: r.expectedDate,
    holdUntil: r.holdUntil,
    isOverdue:
      r.holdUntil &&
      new Date(r.holdUntil).getTime() < now &&
      ["CONSULTING", "DEPOSITED", "READY"].includes(r.status),
    createdAt: r.createdAt,
    customerName: r.customer?.name ?? "",
    customerPhone: r.customer?.phone ?? "",
    staffName: r.staff?.name ?? "",
    branchName: r.branch?.name ?? "",
    productName: r.product?.name ?? "",
    unitId: r.unitId,
    orderId: r.orderId,
  }))
}

/* ==========================================================================
 * 8. TIỀN CỌC ĐANG GIỮ — khoản shop đang NỢ khách
 * ========================================================================== */
export async function getDepositLiability() {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"].includes(role)) return null

  const rows: any[] = await db.reservation.findMany({
    where: { status: { in: ["CONSULTING", "DEPOSITED", "READY", "EXPIRED"] } },
    select: { depositTotal: true, refundTotal: true },
  })

  const dangGiu = rows.reduce(
    (s, r) => s + Math.max(0, r.depositTotal - r.refundTotal),
    0
  )
  return { dangGiu, soDon: rows.filter((r) => r.depositTotal > r.refundTotal).length }
}

/* ==========================================================================
 * 🆕 TRA KHÁCH THEO SỐ ĐIỆN THOẠI
 *
 *    Gọi khi nhân viên đang gõ SĐT ở form tạo đơn đặt. Trả về hồ sơ khách
 *    nếu đã có, kèm lịch sử ngắn và các đơn đặt đang mở.
 *
 *    Vì sao cần: cùng một SĐT mà mỗi lần nhân viên gõ một kiểu tên
 *    ("A Thịnh" / "Anh Thịnh" / "Thịnh") thì hồ sơ khách bị ghi đè liên tục,
 *    lịch sử mua hàng vẫn chung một người nhưng tên nhảy loạn. Hiện tên có
 *    sẵn ra là hết chồng chéo.
 * ========================================================================== */
export async function lookupCustomerByPhone(phone: string) {
  const session = await auth()
  if (!session?.user) return null

  const p = (phone || "").replace(/\D/g, "")
  if (p.length < 9) return null

  const c = await db.customer.findFirst({
    where: { phone: { contains: p.slice(-9) } },
    select: {
      id: true,
      name: true,
      phone: true,
      segment: true,
      orderCount: true,
      totalSpent: true,
      points: true,
      lastOrderAt: true,
      totalDebt: true,
    },
  })
  if (!c) return { found: false as const }

  // Đơn đặt đang mở — để không tạo trùng đơn cho cùng một người
  const openRes = await db.reservation.findMany({
    where: {
      customerId: c.id,
      status: { in: ["CONSULTING", "DEPOSITED", "READY", "EXPIRED"] },
    },
    select: {
      id: true,
      code: true,
      status: true,
      wantNote: true,
      depositTotal: true,
      refundTotal: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  })

  return {
    found: true as const,
    id: c.id,
    name: c.name ?? "",
    phone: c.phone,
    segment: c.segment,
    orderCount: c.orderCount,
    points: c.points,
    totalDebt: c.totalDebt,
    lastOrderAt: c.lastOrderAt,
    openReservations: openRes.map((r: any) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      wantNote: r.wantNote,
      depositLeft: r.depositTotal - r.refundTotal,
      createdAt: r.createdAt,
    })),
  }
}
