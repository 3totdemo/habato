"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch, getScopedBranchIds } from "@/actions/branch"

/**
 * ============================================================================
 * KIỂM KHO QUÉT IMEI
 * ----------------------------------------------------------------------------
 * 🔴 NGUYÊN TẮC SỐ MỘT — PHIẾU KIỂM CHỈ BÁO CÁO, KHÔNG TỰ SỬA KHO.
 *
 *    Mọi tính năng khác trong app đều GHI LẠI việc đã xảy ra. Kiểm kho là thứ
 *    duy nhất PHÁT HIỆN RA THỨ ĐÃ MẤT — nên nó phải trung thực tuyệt đối.
 *
 *    Nếu phiếu tự trừ máy thiếu khỏi kho, thì một lần quét sót là mất máy thật
 *    khỏi dữ liệu, và sau đó không ai phân biệt được "sót" với "mất". Nên
 *    phiếu chỉ liệt kê chênh lệch; chủ shop xem rồi quyết từng máy.
 *
 * 🔴 NGUYÊN TẮC SỐ HAI — CHỤP LẠI DANH SÁCH LÚC MỞ PHIẾU.
 *    Kiểm kho mất cả tiếng, trong lúc đó shop vẫn bán. Nếu so với kho ở thời
 *    điểm CHỐT thì máy vừa bán sẽ bị tính là "thiếu" — báo động giả. Nên phải
 *    chốt danh sách ngay lúc MỞ phiếu.
 * ============================================================================
 */

/** Vai được kiểm kho */
const COUNT_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

function genCode() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate()
  ).padStart(2, "0")}`
  return `KK-${ymd}-${Math.floor(1000 + Math.random() * 9000)}`
}

/* ==========================================================================
 * 1. MỞ PHIẾU KIỂM — chụp lại danh sách máy đang có
 * ========================================================================== */
export async function createStocktake(data: { branchId: string; note?: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!COUNT_ROLES.includes(role)) return { error: "Bạn không có quyền kiểm kho" }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền kiểm kho ở chi nhánh này" }
  }

  try {
    // Chi nhánh này đang có phiếu mở dở chưa?
    const dangMo = await db.stocktake.findFirst({
      where: { branchId: data.branchId, status: "OPEN" },
      select: { code: true },
    })
    if (dangMo) {
      return {
        error: `Chi nhánh đang có phiếu kiểm ${dangMo.code} chưa chốt — hoàn tất phiếu đó trước.`,
      }
    }

    /* 🔴 CHỤP LẠI DANH SÁCH NGAY LÚC NÀY.
     * Chỉ lấy máy IN_STOCK — máy chờ kiểm kỹ thuật (PENDING_QC) chưa phải
     * hàng bán được nên không tính vào kiểm kho bán hàng. */
    const units = await db.productUnit.findMany({
      where: { branchId: data.branchId, status: "IN_STOCK" },
      select: {
        id: true,
        imei: true,
        costPrice: true,
        product: { select: { name: true } },
      },
    })

    const result = await db.$transaction(async (tx: any) => {
      const st = await tx.stocktake.create({
        data: {
          code: genCode(),
          branchId: data.branchId,
          staffId: (session.user as any).id,
          status: "OPEN",
          expectedCount: units.length,
          note: data.note?.trim() || null,
        },
      })

      if (units.length > 0) {
        await tx.stocktakeItem.createMany({
          data: units.map((u) => ({
            stocktakeId: st.id,
            unitId: u.id,
            imei: u.imei,
            // Mặc định là THIẾU — quét được máy nào thì đổi thành KHỚP
            result: "MISSING" as const,
            deviceName: u.product?.name ?? null,
            costPrice: u.costPrice,
          })),
        })
      }
      return st
    })

    await logAction({
      action: "CREATE_STOCKTAKE",
      targetType: "Stocktake",
      targetId: result.id,
      branchId: data.branchId,
      detail: `Mở phiếu kiểm kho ${result.code} · hệ thống ghi nhận ${units.length} máy`,
    })

    revalidatePath("/kiem-kho")
    return { success: true, id: result.id, code: result.code, expected: units.length }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 2. QUÉT MỘT MÁY
 *
 *    Gọi mỗi lần nhân viên quét/gõ một IMEI. Trả về kết quả NGAY để màn hình
 *    kêu tiếng và đổi màu — người đang cầm máy quét cần phản hồi tức thì.
 * ========================================================================== */
export async function scanStocktakeItem(data: { stocktakeId: string; imei: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!COUNT_ROLES.includes(role)) return { error: "Bạn không có quyền kiểm kho" }

  const imei = (data.imei || "").replace(/\s/g, "").toUpperCase()
  if (imei.length < 6) return { error: "IMEI quá ngắn" }

  try {
    const st = await db.stocktake.findUnique({
      where: { id: data.stocktakeId },
      select: { id: true, status: true, branchId: true },
    })
    if (!st) return { error: "Không tìm thấy phiếu kiểm" }
    if (st.status !== "OPEN") return { error: "Phiếu đã chốt, không quét thêm được" }

    // Máy này có trong danh sách chụp lúc mở phiếu không?
    const item = await db.stocktakeItem.findFirst({
      where: { stocktakeId: st.id, imei },
      select: { id: true, result: true, deviceName: true },
    })

    if (item) {
      if (item.result === "FOUND") {
        return {
          ok: true,
          kind: "DUPLICATE" as const,
          deviceName: item.deviceName,
          message: "Máy này đã quét rồi",
        }
      }
      await db.stocktakeItem.update({
        where: { id: item.id },
        data: { result: "FOUND", scannedAt: new Date() },
      })
      return {
        ok: true,
        kind: "FOUND" as const,
        deviceName: item.deviceName,
        message: "Khớp",
      }
    }

    /* Không có trong danh sách → máy THỪA.
     * Tra xem nó là máy gì để báo cho đúng: có thể là máy ở chi nhánh khác,
     * máy đã bán, hoặc máy chưa nhập vào hệ thống. */
    const unit = await db.productUnit.findUnique({
      where: { imei },
      select: {
        id: true,
        status: true,
        costPrice: true,
        branch: { select: { name: true } },
        product: { select: { name: true } },
      },
    })

    await db.stocktakeItem.create({
      data: {
        stocktakeId: st.id,
        unitId: unit?.id ?? null,
        imei,
        result: "EXTRA",
        deviceName: unit?.product?.name ?? null,
        costPrice: unit?.costPrice ?? 0,
        scannedAt: new Date(),
        note: unit
          ? `Máy có trong hệ thống nhưng ở trạng thái ${unit.status}` +
            (unit.branch?.name ? ` · chi nhánh ${unit.branch.name}` : "")
          : "Máy KHÔNG có trong hệ thống — chưa nhập?",
      },
    })

    return {
      ok: true,
      kind: "EXTRA" as const,
      deviceName: unit?.product?.name ?? null,
      message: unit
        ? `Máy ở ${unit.branch?.name ?? "chi nhánh khác"} · trạng thái ${unit.status}`
        : "Máy KHÔNG có trong hệ thống",
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/** Bỏ một máy đã quét nhầm khỏi phiếu */
export async function undoScan(data: { stocktakeId: string; imei: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const imei = (data.imei || "").replace(/\s/g, "").toUpperCase()
  try {
    const item = await db.stocktakeItem.findFirst({
      where: { stocktakeId: data.stocktakeId, imei },
      select: { id: true, unitId: true, result: true },
    })
    if (!item) return { error: "Không thấy máy này trong phiếu" }

    if (item.result === "EXTRA") {
      // Máy thừa → xoá hẳn khỏi phiếu
      await db.stocktakeItem.delete({ where: { id: item.id } })
    } else {
      // Máy trong danh sách → trả về chưa quét
      await db.stocktakeItem.update({
        where: { id: item.id },
        data: { result: "MISSING", scannedAt: null },
      })
    }
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. CHỐT PHIẾU
 *
 *    ⚠️ CHỈ ĐÓNG PHIẾU — KHÔNG ĐỘNG VÀO KHO.
 *    Chênh lệch được ghi lại để chủ shop xem và quyết từng máy.
 * ========================================================================== */
export async function completeStocktake(data: { id: string; note?: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!COUNT_ROLES.includes(role)) return { error: "Bạn không có quyền kiểm kho" }

  try {
    const st = await db.stocktake.findUnique({
      where: { id: data.id },
      select: { id: true, code: true, status: true, branchId: true, expectedCount: true },
    })
    if (!st) return { error: "Không tìm thấy phiếu" }
    if (st.status !== "OPEN") return { error: "Phiếu đã chốt rồi" }

    const items = await db.stocktakeItem.findMany({
      where: { stocktakeId: st.id },
      select: { result: true, costPrice: true },
    })
    const found = items.filter((i: any) => i.result === "FOUND").length
    const missing = items.filter((i: any) => i.result === "MISSING")
    const extra = items.filter((i: any) => i.result === "EXTRA").length
    const tienThieu = missing.reduce((s: number, i: any) => s + i.costPrice, 0)

    await db.stocktake.update({
      where: { id: st.id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        ...(data.note?.trim() ? { note: data.note.trim() } : {}),
      },
    })

    await logAction({
      action: "COMPLETE_STOCKTAKE",
      targetType: "Stocktake",
      targetId: st.id,
      branchId: st.branchId,
      detail:
        `Chốt phiếu kiểm ${st.code} · hệ thống ${st.expectedCount} máy · ` +
        `khớp ${found} · THIẾU ${missing.length} (${tienThieu.toLocaleString("vi-VN")}đ) · ` +
        `thừa ${extra} · ⚠️ KHO KHÔNG BỊ SỬA — chờ chủ shop quyết`,
    })

    revalidatePath("/kiem-kho")
    revalidatePath(`/kiem-kho/${st.id}`)
    return { success: true, found, missing: missing.length, extra, tienThieu }
  } catch (e: any) {
    return { error: e.message }
  }
}

/** Huỷ phiếu kiểm (mở nhầm) */
export async function cancelStocktake(data: { id: string; reason: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
    return { error: "Chỉ Quản lý trở lên được huỷ phiếu kiểm" }
  }
  if (!data.reason?.trim()) return { error: "Bắt buộc ghi lý do huỷ" }

  try {
    const st = await db.stocktake.findUnique({
      where: { id: data.id },
      select: { code: true, status: true },
    })
    if (!st) return { error: "Không tìm thấy phiếu" }
    if (st.status === "COMPLETED") {
      return { error: "Phiếu đã chốt — không huỷ được. Đây là bằng chứng kiểm kho." }
    }
    await db.stocktake.update({
      where: { id: data.id },
      data: { status: "CANCELLED", note: `Huỷ: ${data.reason.trim()}` },
    })
    await logAction({
      action: "CANCEL_STOCKTAKE",
      targetType: "Stocktake",
      targetId: data.id,
      detail: `Huỷ phiếu kiểm ${st.code} · ${data.reason.trim()}`,
    })
    revalidatePath("/kiem-kho")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. ĐỌC PHIẾU
 * ========================================================================== */
export async function getStocktakeDetail(id: string) {
  const session = await auth()
  if (!session?.user) return null

  const st = await db.stocktake.findUnique({
    where: { id },
    include: {
      branch: { select: { name: true } },
      staff: { select: { name: true } },
      items: { orderBy: [{ result: "asc" }, { deviceName: "asc" }] },
    },
  })
  if (!st) return null

  const found = st.items.filter((i: any) => i.result === "FOUND")
  const missing = st.items.filter((i: any) => i.result === "MISSING")
  const extra = st.items.filter((i: any) => i.result === "EXTRA")

  return {
    id: st.id,
    code: st.code,
    status: st.status,
    branchName: st.branch?.name ?? "",
    staffName: st.staff?.name ?? "",
    expectedCount: st.expectedCount,
    startedAt: st.startedAt,
    completedAt: st.completedAt,
    note: st.note,
    found: found.map(fmt),
    missing: missing.map(fmt),
    extra: extra.map(fmt),
    tienThieu: missing.reduce((s: number, i: any) => s + i.costPrice, 0),
  }
}

function fmt(i: any) {
  return {
    id: i.id,
    imei: i.imei,
    deviceName: i.deviceName,
    costPrice: i.costPrice,
    scannedAt: i.scannedAt,
    note: i.note,
    unitId: i.unitId,
  }
}

export async function getStocktakes() {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []

  const list = await db.stocktake.findMany({
    where: scoped !== null ? { branchId: { in: scoped } } : {},
    include: {
      branch: { select: { name: true } },
      staff: { select: { name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { startedAt: "desc" },
    take: 100,
  })

  // Đếm nhanh kết quả từng phiếu
  const ids = list.map((s: any) => s.id)
  const counts = ids.length
    ? await db.stocktakeItem.groupBy({
        by: ["stocktakeId", "result"],
        where: { stocktakeId: { in: ids } },
        _count: { _all: true },
        _sum: { costPrice: true },
      })
    : []

  return list.map((s: any) => {
    const mine = counts.filter((c: any) => c.stocktakeId === s.id)
    const get = (r: string) => mine.find((c: any) => c.result === r)
    const miss = get("MISSING")
    return {
      id: s.id,
      code: s.code,
      status: s.status,
      branchName: s.branch?.name ?? "",
      staffName: s.staff?.name ?? "",
      expectedCount: s.expectedCount,
      found: get("FOUND")?._count._all ?? 0,
      missing: miss?._count._all ?? 0,
      extra: get("EXTRA")?._count._all ?? 0,
      tienThieu: miss?._sum.costPrice ?? 0,
      startedAt: s.startedAt,
      completedAt: s.completedAt,
    }
  })
}
