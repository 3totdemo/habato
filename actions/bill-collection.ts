"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"
import { HOLD_WARN_DAYS, HOLD_ALERT_DAYS } from "@/lib/bill-collection-meta"

/**
 * ============================================================================
 * THU HỘ TIỀN TRẢ GÓP CHO CÔNG TY TÀI CHÍNH
 * ----------------------------------------------------------------------------
 * Khách mua trả góp qua Home Credit / FE Credit… hằng tháng ghé shop đóng tiền
 * nhờ nộp giúp. Shop KHÔNG thu phí — tiền chỉ đi qua két.
 *
 * 🔴 BA ĐIỀU PHẢI NHỚ KHI ĐỌC FILE NÀY
 *
 * ① TIỀN NÀY KHÔNG PHẢI DOANH THU. Nó là tiền của công ty tài chính, shop
 *    cầm hộ. Không bao giờ được lọt vào báo cáo doanh thu hay lãi.
 *
 * ② NHƯNG NÓ NẰM TRONG KÉT. Nên bắt buộc phải có trong đối soát cuối ngày,
 *    không thì đếm két thấy thừa tiền mà không hiểu vì đâu.
 *
 * ③ RỦI RO LỚN NHẤT LÀ "THU RỒI KHÔNG NỘP". Chủ shop chốt nộp khi rảnh, nên
 *    khoảng hở này có thật. Toàn bộ thiết kế xoay quanh việc làm cho con số
 *    "đang giữ chưa nộp" KHÔNG BAO GIỜ VÔ HÌNH — kèm cảnh báo theo tuổi.
 * ============================================================================
 */

/** Vai được THU tiền của khách */
const COLLECT_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"]
/** Vai được xác nhận ĐÃ NỘP — đây là lúc tiền rời két, phải chặt hơn */
const REMIT_ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"]

/* Ngưỡng cảnh báo nằm ở lib/bill-collection-meta.ts.
 * File "use server" CHỈ được export hàm async — export hằng số là gãy build. */

function genCode() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`
  return `TH-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`
}

/* ==========================================================================
 * 1. TRA KHÁCH THEO SĐT
 *
 *    Chủ shop chốt: KHÔNG chọn đơn trả góp cũ, vì shop không lưu số hợp đồng
 *    từ lúc bán. Khách tới nộp thì tự đọc số hợp đồng — nhân viên gõ tay.
 *
 *    Hàm này chỉ để: điền sẵn tên khách, và cho thấy LỊCH SỬ NỘP CÁC THÁNG
 *    TRƯỚC — nhìn lịch sử là biết công ty tài chính nào, số hợp đồng nào,
 *    khỏi hỏi lại khách mỗi tháng.
 * ========================================================================== */
export async function lookupCustomerForBill(phone: string) {
  const session = await auth()
  if (!session?.user) return null

  const p = (phone || "").replace(/\D/g, "")
  if (p.length < 9) return null

  const c = await db.customer.findFirst({
    where: { phone: { contains: p.slice(-9) } },
    select: { id: true, name: true, phone: true },
  })
  if (!c) return { found: false as const }

  // Các lần nộp trước — nguồn để điền sẵn công ty + số hợp đồng
  const past = await db.billCollection.findMany({
    where: { customerId: c.id, status: { not: "CANCELLED" } },
    select: {
      id: true,
      code: true,
      amount: true,
      status: true,
      collectedAt: true,
      financeCompany: true,
      contractNumber: true,
    },
    orderBy: { collectedAt: "desc" },
    take: 6,
  })

  return {
    found: true as const,
    customer: c,
    history: past,
    /** Lần nộp gần nhất — dùng để điền sẵn cho nhanh */
    last: past[0] ?? null,
  }
}

/* ==========================================================================
 * 2. THU TIỀN CỦA KHÁCH — chặng 1
 * ========================================================================== */
export async function collectBill(data: {
  customerId: string
  orderId?: string | null
  financeCompany: string
  contractNumber: string
  amount: number
  method: "CASH" | "TRANSFER"
  branchId: string
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!COLLECT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền thu hộ" }
  }
  const staffId = (session.user as any).id as string

  const amount = Math.round(data.amount)
  if (amount <= 0) return { error: "Số tiền phải lớn hơn 0" }
  if (!data.financeCompany?.trim()) {
    return { error: "Chọn công ty tài chính cần nộp" }
  }
  /* 🔴 SỐ HỢP ĐỒNG LÀ BẮT BUỘC.
   * Shop không lưu số hợp đồng từ lúc bán, nên đây là MẮT XÍCH DUY NHẤT nối
   * tiền của khách với khoản vay bên công ty tài chính. Thiếu nó thì nộp
   * xong không ai biết nộp cho ai — và khách vẫn bị tính trễ hạn. */
  if (!data.contractNumber?.trim()) {
    return {
      error:
        "Bắt buộc nhập số hợp đồng — hỏi khách hoặc xem trên tin nhắn/app của họ. " +
        "Không có số này thì không nộp đúng khoản được.",
    }
  }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền thu ở chi nhánh này" }
  }

  try {
    const c = await db.customer.findUnique({
      where: { id: data.customerId },
      select: { id: true, name: true, phone: true },
    })
    if (!c) return { error: "Không tìm thấy khách hàng" }

    const rec = await db.billCollection.create({
      data: {
        code: genCode(),
        customerId: c.id,
        orderId: data.orderId || null,
        financeCompany: data.financeCompany.trim(),
        contractNumber: data.contractNumber?.trim() || null,
        amount,
        method: data.method,
        branchId: data.branchId,
        staffId,
        note: data.note?.trim() || null,
      },
    })

    await logAction({
      action: "COLLECT_BILL",
      targetType: "BillCollection",
      targetId: rec.id,
      branchId: data.branchId,
      detail:
        `Thu hộ ${rec.code} · ${c.name ?? "khách"} ${c.phone} · ` +
        `${data.financeCompany.trim()} · ${amount.toLocaleString("vi-VN")}đ · ` +
        `${data.method === "CASH" ? "tiền mặt" : "chuyển khoản"} · CHƯA NỘP`,
    })

    revalidatePath("/thu-ho")
    revalidatePath("/reports")
    return { success: true, id: rec.id, code: rec.code }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. XÁC NHẬN ĐÃ NỘP — chặng 2
 *
 *    Nhận NHIỀU phiếu cùng lúc, vì thực tế shop gom rồi nộp một đợt.
 *    Bắt buộc có mã giao dịch — không có bằng chứng thì không gọi là đã nộp.
 * ========================================================================== */
export async function remitBills(data: {
  ids: string[]
  remitMethod: "CASH" | "TRANSFER"
  remitRef: string
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!REMIT_ROLES.includes(role)) {
    return { error: "Chỉ Quản lý / Kế toán trở lên được xác nhận đã nộp" }
  }
  const staffId = (session.user as any).id as string

  if (!data.ids?.length) return { error: "Chưa chọn phiếu nào" }
  if (!data.remitRef?.trim()) {
    return {
      error:
        "Bắt buộc nhập mã giao dịch nộp (mã chuyển khoản / mã trên app đối tác) — " +
        "đây là bằng chứng duy nhất khi cần đối chiếu.",
    }
  }

  try {
    const list = await db.billCollection.findMany({
      where: { id: { in: data.ids }, status: "HOLDING" },
      select: { id: true, code: true, amount: true },
    })
    if (list.length === 0) {
      return { error: "Các phiếu đã chọn không còn ở trạng thái chờ nộp" }
    }

    const now = new Date()
    await db.billCollection.updateMany({
      where: { id: { in: list.map((x: any) => x.id) }, status: "HOLDING" },
      data: {
        status: "REMITTED",
        remittedAt: now,
        remittedById: staffId,
        remitMethod: data.remitMethod,
        remitRef: data.remitRef.trim(),
      },
    })

    const tong = list.reduce((s: number, x: any) => s + x.amount, 0)
    await logAction({
      action: "REMIT_BILLS",
      targetType: "BillCollection",
      detail:
        `Nộp ${list.length} phiếu thu hộ · tổng ${tong.toLocaleString("vi-VN")}đ · ` +
        `mã GD: ${data.remitRef.trim()} · phiếu: ${list.map((x: any) => x.code).join(", ")}`,
    })

    revalidatePath("/thu-ho")
    revalidatePath("/reports")
    return { success: true, count: list.length, total: tong }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. HUỶ PHIẾU (thu nhầm — hoàn lại khách)
 * ========================================================================== */
export async function cancelBill(data: { id: string; reason: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!REMIT_ROLES.includes(role)) {
    return { error: "Chỉ Quản lý / Kế toán trở lên được huỷ phiếu thu hộ" }
  }
  if (!data.reason?.trim()) return { error: "Bắt buộc ghi lý do huỷ" }

  try {
    const r = await db.billCollection.findUnique({
      where: { id: data.id },
      select: { id: true, code: true, status: true, amount: true },
    })
    if (!r) return { error: "Không tìm thấy phiếu" }
    if (r.status === "REMITTED") {
      return {
        error:
          "Phiếu đã nộp cho công ty tài chính, không huỷ được. Liên hệ bên tài chính để xử lý.",
      }
    }

    await db.billCollection.update({
      where: { id: data.id },
      data: { status: "CANCELLED", cancelReason: data.reason.trim() },
    })

    await logAction({
      action: "CANCEL_BILL",
      targetType: "BillCollection",
      targetId: data.id,
      detail: `Huỷ phiếu thu hộ ${r.code} · ${r.amount.toLocaleString("vi-VN")}đ · lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/thu-ho")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 5. DANH SÁCH + CON SỐ CẢNH BÁO
 * ========================================================================== */
export async function getBillCollections(params?: {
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

  const list = await db.billCollection.findMany({
    where: {
      ...branchFilter,
      ...(params?.status ? { status: params.status as any } : {}),
      ...(params?.from || params?.to
        ? {
            collectedAt: {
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
      order: { select: { code: true } },
    },
    orderBy: { collectedAt: "desc" },
    take: 300,
  })

  const now = Date.now()
  return list.map((r: any) => {
    const days = Math.floor((now - r.collectedAt.getTime()) / 86_400_000)
    return {
      id: r.id,
      code: r.code,
      status: r.status,
      customerName: r.customer?.name ?? "",
      customerPhone: r.customer?.phone ?? "",
      orderCode: r.order?.code ?? null,
      financeCompany: r.financeCompany,
      contractNumber: r.contractNumber,
      amount: r.amount,
      method: r.method,
      staffName: r.staff?.name ?? "",
      branchName: r.branch?.name ?? "",
      collectedAt: r.collectedAt,
      remittedAt: r.remittedAt,
      remitRef: r.remitRef,
      note: r.note,
      /** Giữ đã bao nhiêu ngày — chỉ tính khi CHƯA nộp */
      holdingDays: r.status === "HOLDING" ? days : 0,
      level:
        r.status !== "HOLDING"
          ? "ok"
          : days >= HOLD_ALERT_DAYS
          ? "alert"
          : days >= HOLD_WARN_DAYS
          ? "warn"
          : "ok",
    }
  })
}

/* ==========================================================================
 * 6. ĐANG GIỮ HỘ BAO NHIÊU — con số phải nhìn mỗi ngày
 * ========================================================================== */
export async function getHoldingSummary() {
  const session = await auth()
  if (!session?.user) return null

  const rows = await db.billCollection.findMany({
    where: { status: "HOLDING" },
    select: { amount: true, method: true, collectedAt: true },
  })

  const now = Date.now()
  let tong = 0,
    tienMat = 0,
    chuyenKhoan = 0,
    quaHan = 0,
    tienQuaHan = 0,
    giuLauNhat = 0

  for (const r of rows) {
    tong += r.amount
    if (r.method === "CASH") tienMat += r.amount
    else chuyenKhoan += r.amount
    const d = Math.floor((now - r.collectedAt.getTime()) / 86_400_000)
    if (d > giuLauNhat) giuLauNhat = d
    if (d >= HOLD_ALERT_DAYS) {
      quaHan++
      tienQuaHan += r.amount
    }
  }

  return {
    soPhieu: rows.length,
    tong,
    tienMat, // phần này phải có trong két khi đếm tiền cuối ngày
    chuyenKhoan,
    quaHan,
    tienQuaHan,
    giuLauNhat,
  }
}
