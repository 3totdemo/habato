"use server"

import { db } from "@/lib/db"
import { formatDate } from "@/lib/utils"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds } from "@/actions/branch"

/**
 * ==========================================================================
 * TRẢ HÀNG VỀ NHÀ CUNG CẤP
 * ==========================================================================
 *
 * BÀI TOÁN: nhập nhầm máy, hoặc máy không đảm bảo chất lượng → trả lại NCC.
 * Trước đây KHÔNG có chức năng này. Hậu quả: máy lỗi nằm chết trong kho,
 * vẫn tính là tài sản, và shop vẫn NỢ NCC tiền một cái máy đã trả lại.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * CÁCH TIỀN CHẢY (phương án A — chủ shop đã chốt)
 *
 *   Công nợ NCC = Σ(totalAmount) − Σ(paidAmount)   ← công thức có sẵn
 *
 *   Nên TRẢ HÀNG = GIẢM totalAmount của phiếu nhập gốc.
 *   Công nợ tự động trừ, tự chảy đúng qua mọi báo cáo. Không cần bảng mới.
 *
 *   Nếu ĐÃ TRẢ HẾT TIỀN rồi mới trả hàng:
 *       totalAmount < paidAmount  →  công nợ ÂM
 *       = NCC đang nợ ngược lại shop. Lần nhập sau tự khấu trừ.
 *   Đây đúng sự thật kinh doanh: tiền của anh đang "treo" ở chỗ NCC.
 * ─────────────────────────────────────────────────────────────────────────
 *
 * MÁY NÀO ĐƯỢC TRẢ (chủ shop đã chốt: cả hai loại)
 *   ✅ IN_STOCK  — còn trong kho, chưa bán
 *   ✅ DAMAGED   — hỏng (kể cả máy khách trả về vì lỗi)
 *   ✅ RETURNED  — khách trả về
 *   ❌ SOLD      — đang ở tay khách. Muốn trả NCC phải làm Trả hàng khách trước.
 *   ❌ WARRANTY  — đang sửa bảo hành, chưa biết kết quả.
 *
 * ⚠️ Máy nhập "hàng lẻ" (không có NCC) → KHÔNG trả được. Không có ai để trả.
 *
 * 🔄 CẬP NHẬT 14/07/2026 — GỠ BỎ A/B/C.
 *    Tình trạng máy giờ chỉ đọc từ `condition` (chữ tự do, chọn từ 6 nút
 *    ở form nhập hàng). Không còn lớp dự phòng "Loại A/B/C".
 */

/** Vai được trả hàng NCC — việc này GIẢM CÔNG NỢ = động vào tiền → chặt */
const SUPPLIER_RETURN_ROLES = ["OWNER", "ADMIN", "MANAGER"]

/** Trạng thái máy được phép trả về NCC */
const RETURNABLE = ["IN_STOCK", "DAMAGED", "RETURNED"] as const

const STATUS_VI: Record<string, string> = {
  IN_STOCK: "Còn trong kho",
  SOLD: "Đã bán",
  WARRANTY: "Đang bảo hành",
  RETURNED: "Khách trả về",
  DAMAGED: "Hỏng",
  RETURNED_TO_SUPPLIER: "Đã trả NCC",
}

/* ==========================================================================
 * 1. TÌM MÁY ĐỂ TRẢ — gõ IMEI, hoặc để trống xem toàn bộ máy trả được
 * ========================================================================== */
export async function findUnitsForSupplierReturn(query?: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập", units: [] }
  const role = (session.user as any).role as string
  if (!SUPPLIER_RETURN_ROLES.includes(role)) {
    return { error: "Bạn không có quyền trả hàng cho nhà cung cấp", units: [] }
  }

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return { success: true, units: [] }
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  // 🆕 khớp cả IMEI (số) lẫn Serial (chữ+số)
  const ident = (query || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "")

  const units = await db.productUnit.findMany({
    where: {
      ...branchFilter,
      status: { in: RETURNABLE as any },
      purchaseOrderId: { not: null }, // phải có phiếu nhập mới truy được NCC
      ...(ident.length >= 4 ? { imei: { contains: ident, mode: "insensitive" as const } } : {}),
    },
    include: {
      product: { select: { name: true, sku: true } },
      branch: { select: { name: true } },
      purchaseOrder: {
        select: {
          id: true,
          code: true,
          totalAmount: true,
          paidAmount: true,
          createdAt: true,
          supplier: { select: { id: true, name: true, phone: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: ident ? 50 : 200,
  })

  return {
    success: true,
    units: units.map((u) => ({
      id: u.id,
      imei: u.imei,
      productName: u.product.name,
      sku: u.product.sku,
      // Chỉ còn 1 nguồn sự thật: chữ tự do do người nhập chọn/gõ.
      // Máy nhập trước 14/07/2026 chưa có condition → hiện "Chưa ghi tình trạng".
      conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
      note: u.note ?? "",
      costPrice: u.costPrice,
      status: u.status as string,
      statusLabel: STATUS_VI[u.status] ?? u.status,
      branchName: u.branch.name,
      daysInStock: Math.floor((Date.now() - u.createdAt.getTime()) / 86_400_000),
      purchaseId: u.purchaseOrder?.id ?? null,
      purchaseCode: u.purchaseOrder?.code ?? "—",
      purchaseDate: u.purchaseOrder?.createdAt ?? null,
      supplierId: u.purchaseOrder?.supplier?.id ?? null,
      supplierName: u.purchaseOrder?.supplier?.name ?? null,
      supplierPhone: u.purchaseOrder?.supplier?.phone ?? "",
      // Hàng lẻ (không NCC) → không có ai để trả
      canReturn: Boolean(u.purchaseOrder?.supplier?.id),
      poDebt:
        (u.purchaseOrder?.totalAmount ?? 0) - (u.purchaseOrder?.paidAmount ?? 0),
    })),
  }
}

/* ==========================================================================
 * 2. TRẢ MÁY VỀ NCC
 * ========================================================================== */
export async function createSupplierReturn(data: {
  unitIds: string[]
  reason: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!SUPPLIER_RETURN_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Quản lý được trả hàng cho NCC" }
  }
  if (!data.unitIds?.length) return { error: "Chưa chọn máy nào để trả" }

  const reason = (data.reason || "").trim()
  if (reason.length < 3) {
    return { error: "Phải ghi lý do trả hàng (để sau này còn truy được)" }
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        const units = await tx.productUnit.findMany({
          where: { id: { in: data.unitIds } },
          include: {
            product: { select: { name: true } },
            purchaseOrder: {
              select: {
                id: true,
                code: true,
                totalAmount: true,
                paidAmount: true,
                supplierId: true,
                note: true,
                supplier: { select: { name: true } },
              },
            },
          },
        })

        if (units.length !== data.unitIds.length) {
          throw new Error("Có máy không tìm thấy trong hệ thống")
        }

        // ===== Kiểm tra từng máy =====
        for (const u of units) {
          if (!RETURNABLE.includes(u.status as any)) {
            throw new Error(
              `Máy ${u.imei} đang ở trạng thái "${
                STATUS_VI[u.status] ?? u.status
              }" — không trả về NCC được.` +
                (u.status === "SOLD"
                  ? " Máy đang ở tay khách: phải làm Trả hàng khách trước."
                  : "")
            )
          }
          if (!u.purchaseOrder?.supplierId) {
            throw new Error(
              `Máy ${u.imei} nhập theo diện "hàng lẻ" (không có NCC) — không có ai để trả lại.`
            )
          }
        }

        // ===== Gom theo phiếu nhập =====
        const byPO = new Map<string, typeof units>()
        for (const u of units) {
          const k = u.purchaseOrder!.id
          if (!byPO.has(k)) byPO.set(k, [] as any)
          byPO.get(k)!.push(u)
        }

        const summaries: {
          poCode: string
          supplierName: string
          count: number
          amount: number
          debtBefore: number
          debtAfter: number
        }[] = []

        let tongTien = 0

        for (const [poId, list] of Array.from(byPO.entries())) {
          const po = list[0].purchaseOrder!
          const amount = list.reduce((s, u) => s + u.costPrice, 0)
          tongTien += amount

          // 🔑 GIẢM totalAmount → công nợ tự trừ (không cần bảng mới)
          const newTotal = Math.max(0, po.totalAmount - amount)
          const debtBefore = po.totalAmount - po.paidAmount
          const debtAfter = newTotal - po.paidAmount

          const stamp =formatDate(new Date())
          const trace = `[Trả NCC ${stamp}] ${list.length} máy · -${amount.toLocaleString(
            "vi-VN"
          )}đ · ${reason}`

          await tx.purchaseOrder.update({
            where: { id: poId },
            data: {
              totalAmount: newTotal,
              // Giữ dấu vết ngay trên phiếu — sau này mở ra là thấy
              note: po.note ? `${po.note}\n${trace}` : trace,
            },
          })

          // Trừ số lượng ở dòng chi tiết phiếu nhập (nếu còn)
          for (const u of list) {
            const item = await tx.purchaseItem.findFirst({
              where: { purchaseOrderId: poId, productId: u.productId },
            })
            if (item && item.qty > 0) {
              await tx.purchaseItem.update({
                where: { id: item.id },
                data: { qty: { decrement: 1 } },
              })
            }
          }

          summaries.push({
            poCode: po.code,
            supplierName: po.supplier?.name ?? "—",
            count: list.length,
            amount,
            debtBefore,
            debtAfter,
          })
        }

        // ===== Máy rời khỏi kho =====
        await tx.productUnit.updateMany({
          where: { id: { in: data.unitIds } },
          data: {
            status: "RETURNED_TO_SUPPLIER" as any,
          },
        })

        // Ghi chú riêng từng máy — không đè tình trạng gốc
        for (const u of units) {
          const trace = `[Đã trả NCC ${formatDate(new Date())}] ${reason}`
          await tx.productUnit.update({
            where: { id: u.id },
            data: { note: u.note ? `${u.note} · ${trace}` : trace },
          })
        }

        // ===== Sổ kho =====
        await tx.stockMovement.createMany({
          data: units.map((u) => ({
            type: "ADJUST" as const,
            productId: u.productId,
            unitId: u.id,
            qty: -1,
            branchId: u.branchId,
            refId: u.purchaseOrder!.id,
            note: `Trả NCC ${u.purchaseOrder!.supplier?.name ?? ""} · ${reason}`,
          })),
        })

        return { summaries, tongTien, count: units.length, units }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    await logAction({
      action: "RETURN_TO_SUPPLIER",
      targetType: "PurchaseOrder",
      detail:
        `Trả NCC ${result.count} máy · ${result.tongTien.toLocaleString("vi-VN")}đ · ${reason} · ` +
        result.summaries
          .map(
            (s) =>
              `${s.poCode} (${s.supplierName}): nợ ${s.debtBefore.toLocaleString(
                "vi-VN"
              )}đ → ${s.debtAfter.toLocaleString("vi-VN")}đ`
          )
          .join(" | "),
    })

    revalidatePath("/purchases")
    revalidatePath("/suppliers")
    revalidatePath("/inventory")
    revalidatePath("/pos")

    return {
      success: true,
      count: result.count,
      totalAmount: result.tongTien,
      summaries: result.summaries,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. LỊCH SỬ TRẢ HÀNG NCC
 * ========================================================================== */
export async function getSupplierReturnHistory() {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!SUPPLIER_RETURN_ROLES.includes(role)) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const units = await db.productUnit.findMany({
    where: { ...branchFilter, status: "RETURNED_TO_SUPPLIER" as any },
    include: {
      product: { select: { name: true } },
      purchaseOrder: {
        select: { code: true, supplier: { select: { name: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  })

  return units.map((u) => ({
    id: u.id,
    imei: u.imei,
    productName: u.product.name,
    costPrice: u.costPrice,
    conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
    note: u.note ?? "",
    purchaseCode: u.purchaseOrder?.code ?? "—",
    supplierName: u.purchaseOrder?.supplier?.name ?? "—",
  }))
}