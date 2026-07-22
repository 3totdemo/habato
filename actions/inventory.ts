"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"
// ⚠️ TUYỆT ĐỐI KHÔNG import từ "@/actions/inventory" ở đây — file không được tự import chính nó
//
// 🗑️ ĐÃ GỠ BỎ (12/07/2026): hàm importBatch() + màn "Nhập lô" (app/(app)/inventory/import).
//    Lý do: 2 đường nhập hàng song song -> dữ liệu lệch. Nay CHỈ CÒN MỘT đường duy nhất:
//    màn Nhập hàng (/purchases) -> createPurchase() trong actions/purchase.ts
//    Đường đó ghi tình trạng CHỮ TỰ DO theo TỪNG IMEI + gắn công nợ NCC.
//    ⛔ ĐỪNG dựng lại importBatch ở đây.

/** Các role được phép thao tác kho */
const STOCK_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

/** Lấy role từ session (chuẩn hoá 1 chỗ) */
async function requireStockRole() {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" as const }
  const role = (session.user as any).role
  if (!STOCK_ROLES.includes(role)) {
    return { error: "Bạn không có quyền thao tác kho" as const }
  }
  return { session, role }
}

/* ==========================================================================
 * 1. ĐỌC TỒN KHO
 * ========================================================================== */

/**
 * Lấy tồn kho theo chi nhánh (gộp theo sản phẩm)
 * - Hàng IMEI: đếm số unit IN_STOCK
 * - Phụ kiện: lấy qty từ BranchStock
 * - branchId bỏ trống = xem toàn hệ thống
 */
export async function getInventoryByBranch(branchId?: string) {
  const session = await auth()
  if (!session?.user) return []

  // 🔒 ABAC: chỉ thấy chi nhánh mình được gán
  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  if (branchId && scoped !== null && !scoped.includes(branchId)) return []

  const branchFilter: any = branchId
    ? { branchId }
    : scoped !== null
    ? { branchId: { in: scoped } }
    : {}

  const products = await db.product.findMany({
    where: { active: true },
    include: {
      category: { select: { name: true } },
      units: {
        where: {
          status: "IN_STOCK",
          ...branchFilter,
        },
        select: {
          id: true,
          imei: true,
          costPrice: true,        
          condition: true, // 🆕 tình trạng chữ tự do
          note: true, // 🆕 ghi chú riêng máy
          branchId: true,
          createdAt: true,
          branch: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "asc" },
      },
      branchStocks: {
        where: branchFilter,
        select: {
          qty: true,
          branchId: true,
          branch: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { name: "asc" },
  })

  return products
    .map((p) => {
      const isImei = p.hasImei

      // Tồn kho theo loại hàng
      const stockCount = isImei
        ? p.units.length
        : p.branchStocks.reduce((s, bs) => s + bs.qty, 0)

      // Giá vốn trung bình (chỉ hàng IMEI mới tính được)
      const avgCost =
        isImei && p.units.length > 0
          ? Math.round(
              p.units.reduce((s, u) => s + u.costPrice, 0) / p.units.length
            )
          : 0

      // Tổng giá trị tồn kho
      const totalValue = isImei ? avgCost * stockCount : 0

      // Máy tồn lâu nhất (chỉ hàng IMEI)
      const oldestUnit = isImei && p.units.length > 0 ? p.units[0] : null
      const daysInStock = oldestUnit
        ? Math.floor(
            (Date.now() - oldestUnit.createdAt.getTime()) /
              (1000 * 60 * 60 * 24)
          )
        : 0

      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        categoryName: p.category?.name ?? "Chưa phân loại",
        hasImei: isImei,
        salePrice: p.salePrice,
        stockCount,
        avgCost,
        totalValue,
        daysInStock,
        isSlowMoving: daysInStock > 90,
        // 🆕 mỗi máy kèm nhãn tình trạng đã tính sẵn -> client chỉ việc hiển thị
        units: p.units.map((u) => ({
          ...u,
         conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
        })),
        branchStocks: p.branchStocks,
      }
    })
    .filter((p) => p.stockCount > 0)
}

/**
 * Máy tồn kho lâu (ế) — cảnh báo chủ shop xả hàng
 * Chỉ áp dụng cho hàng IMEI (điện thoại rớt giá nhanh)
 */
export async function getSlowMovingUnits(days: number = 90, branchId?: string) {
  const session = await auth()
  if (!session?.user) return []

  // 🔒 ABAC
  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  if (branchId && scoped !== null && !scoped.includes(branchId)) return []

  const branchFilter: any = branchId
    ? { branchId }
    : scoped !== null
    ? { branchId: { in: scoped } }
    : {}

  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - days)

  const units = await db.productUnit.findMany({
    where: {
      status: "IN_STOCK",
      createdAt: { lt: cutoff },
      ...branchFilter,
    },
    include: {
      product: {
        select: { id: true, name: true, sku: true, salePrice: true },
      },
      branch: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  })

  return units.map((u) => {
    const daysInStock = Math.floor(
      (Date.now() - u.createdAt.getTime()) / (1000 * 60 * 60 * 24)
    )
    return {
      id: u.id,
      imei: u.imei,
      productName: u.product.name,
      sku: u.product.sku,
      salePrice: u.product.salePrice,
        costPrice: u.costPrice,
        condition: u.condition,
        note: u.note,
        conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
        branchName: u.branch.name,
        branchId: u.branchId,
      createdAt: u.createdAt,
      daysInStock,
    }
  })
}

/**
 * Danh sách chi nhánh
 */
export async function getBranches() {
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ danh sách chi nhánh.
  const _s = await auth()
  if (!_s?.user) return [] as any

  return await db.branch.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, address: true },
  })
}

/* ==========================================================================
 * 2. ĐIỀU CHUYỂN KHO
 * ========================================================================== */

/**
 * Điều chuyển hàng IMEI (máy) giữa 2 chi nhánh
 * ✅ StockMovement LUÔN có productId (Prisma bắt buộc) — đây là lỗi build cũ
 */
export async function transferUnits(data: {
  unitIds: string[]
  fromBranchId: string
  toBranchId: string
  note?: string
}) {
  const guard = await requireStockRole()
  if ("error" in guard) return { error: guard.error }

  if (data.unitIds.length === 0) return { error: "Chưa chọn máy nào" }
  if (data.fromBranchId === data.toBranchId) {
    return { error: "Chi nhánh gửi và nhận phải khác nhau" }
  }

  // 🔒 ABAC: phải có quyền ở CẢ chi nhánh gửi và chi nhánh nhận
  if (!(await canAccessBranch(data.fromBranchId))) {
    return { error: "Bạn không có quyền thao tác tại chi nhánh gửi" }
  }
  if (!(await canAccessBranch(data.toBranchId))) {
    return { error: "Bạn không có quyền thao tác tại chi nhánh nhận" }
  }

  try {
    // Lấy tên chi nhánh để ghi log cho dễ đọc
    const branches = await db.branch.findMany({
      where: { id: { in: [data.fromBranchId, data.toBranchId] } },
      select: { id: true, name: true },
    })
    const fromName =
      branches.find((b) => b.id === data.fromBranchId)?.name ?? "?"
    const toName = branches.find((b) => b.id === data.toBranchId)?.name ?? "?"

    const result = await db.$transaction(async (tx) => {
      // Kiểm tra máy hợp lệ
      const units = await tx.productUnit.findMany({
        where: { id: { in: data.unitIds } },
        include: { product: { select: { name: true } } },
      })

      if (units.length !== data.unitIds.length) {
        throw new Error("Một số máy không tồn tại trong hệ thống")
      }

      for (const u of units) {
        if (u.status !== "IN_STOCK") {
          throw new Error(
            `Máy ${u.imei} đang ở trạng thái ${u.status}, không điều chuyển được`
          )
        }
        if (u.branchId !== data.fromBranchId) {
          throw new Error(`Máy ${u.imei} không nằm ở chi nhánh gửi`)
        }
      }

      // Chuyển chi nhánh
      await tx.productUnit.updateMany({
        where: { id: { in: data.unitIds } },
        data: { branchId: data.toBranchId },
      })

      // Ghi log biến động — CÓ productId (fix lỗi build)
      for (const u of units) {
        await tx.stockMovement.create({
          data: {
            type: "TRANSFER",
            productId: u.productId, // ✅ BẮT BUỘC
            unitId: u.id,
            qty: 1,
            branchId: data.toBranchId,
            note:
              data.note?.trim() ||
              `Điều chuyển ${u.product.name} (${u.imei}): ${fromName} → ${toName}`,
          },
        })
      }

      return units
    })

    await logAction({
      action: "TRANSFER_STOCK",
      targetType: "ProductUnit",
      branchId: data.toBranchId,
      detail: `Điều chuyển ${result.length} máy: ${fromName} → ${toName}${
        data.note ? " · " + data.note : ""
      }`,
    })

    revalidatePath("/inventory")
    revalidatePath("/pos")
    return { success: true, count: result.length }
  } catch (e: any) {
    return { error: e.message }
  }
}

/**
 * Điều chuyển PHỤ KIỆN (hàng theo số lượng) giữa 2 chi nhánh
 */
export async function transferAccessory(data: {
  productId: string
  fromBranchId: string
  toBranchId: string
  qty: number
  note?: string
}) {
  const guard = await requireStockRole()
  if ("error" in guard) return { error: guard.error }

  if (data.qty <= 0) return { error: "Số lượng phải lớn hơn 0" }
  if (data.fromBranchId === data.toBranchId) {
    return { error: "Chi nhánh gửi và nhận phải khác nhau" }
  }

  // 🔒 ABAC
  if (!(await canAccessBranch(data.fromBranchId))) {
    return { error: "Bạn không có quyền thao tác tại chi nhánh gửi" }
  }
  if (!(await canAccessBranch(data.toBranchId))) {
    return { error: "Bạn không có quyền thao tác tại chi nhánh nhận" }
  }

  try {
    const branches = await db.branch.findMany({
      where: { id: { in: [data.fromBranchId, data.toBranchId] } },
      select: { id: true, name: true },
    })
    const fromName =
      branches.find((b) => b.id === data.fromBranchId)?.name ?? "?"
    const toName = branches.find((b) => b.id === data.toBranchId)?.name ?? "?"

    await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: data.productId },
        select: { name: true, hasImei: true },
      })
      if (!product) throw new Error("Không tìm thấy sản phẩm")
      if (product.hasImei) {
        throw new Error("Đây là hàng IMEI, dùng chức năng điều chuyển máy")
      }

      // Kiểm tra kho gửi đủ hàng
      const fromStock = await tx.branchStock.findUnique({
        where: {
          productId_branchId: {
            productId: data.productId,
            branchId: data.fromBranchId,
          },
        },
      })
      if (!fromStock || fromStock.qty < data.qty) {
        throw new Error(
          `Chi nhánh gửi chỉ còn ${fromStock?.qty || 0} cái, không đủ ${data.qty}`
        )
      }

      // Trừ kho gửi
      await tx.branchStock.update({
        where: {
          productId_branchId: {
            productId: data.productId,
            branchId: data.fromBranchId,
          },
        },
        data: { qty: { decrement: data.qty } },
      })

      // Cộng kho nhận (chưa có thì tạo)
      await tx.branchStock.upsert({
        where: {
          productId_branchId: {
            productId: data.productId,
            branchId: data.toBranchId,
          },
        },
        update: { qty: { increment: data.qty } },
        create: {
          productId: data.productId,
          branchId: data.toBranchId,
          qty: data.qty,
        },
      })

      await tx.stockMovement.create({
        data: {
          type: "TRANSFER",
          productId: data.productId, // ✅ BẮT BUỘC
          qty: data.qty,
          branchId: data.toBranchId,
          note:
            data.note?.trim() ||
            `Điều chuyển ${data.qty} × ${product.name}: ${fromName} → ${toName}`,
        },
      })
    })

    await logAction({
      action: "TRANSFER_STOCK",
      targetType: "Product",
      targetId: data.productId,
      branchId: data.toBranchId,
      detail: `Điều chuyển ${data.qty} phụ kiện: ${fromName} → ${toName}`,
    })

    revalidatePath("/inventory")
    revalidatePath("/pos")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. ĐIỀU CHỈNH TỒN KHO (kiểm kho, hàng hỏng, mất...)
 * ========================================================================== */

/**
 * - Hàng IMEI: đổi status của unit
 * - Phụ kiện: cộng/trừ BranchStock
 * ⚠️ Tách biến ra const TRƯỚC transaction để TypeScript giữ được narrowing
 */
export async function adjustStock(data: {
  unitId?: string
  productId?: string
  branchId?: string
  qtyChange?: number
  newStatus?: "IN_STOCK" | "DAMAGED" | "RETURNED"
  note: string
}) {
  const guard = await requireStockRole()
  if ("error" in guard) return { error: guard.error }

  const note = data.note?.trim()
  if (!note) return { error: "Phải ghi lý do điều chỉnh" }

  try {
    /* ---------- Hàng IMEI: đổi status ---------- */
    if (data.unitId && data.newStatus) {
      const unitId = data.unitId // const → giữ narrowing trong closure
      const newStatus = data.newStatus

      const unit = await db.productUnit.findUnique({
        where: { id: unitId },
        include: { product: { select: { name: true } } },
      })
      if (!unit) return { error: "Không tìm thấy máy" }

      // 🔒 ABAC: máy phải thuộc chi nhánh user được gán
      if (!(await canAccessBranch(unit.branchId))) {
        return { error: "Máy này không thuộc chi nhánh của bạn" }
      }

      if (unit.status === newStatus) {
        return { error: `Máy đang ở trạng thái ${newStatus} rồi` }
      }
      if (unit.status === "SOLD") {
        return { error: "Máy đã bán — phải xử lý qua phiếu trả hàng" }
      }

      // 🔒 Máy ĐÃ TRẢ VỀ NCC: công nợ đã được giảm rồi.
      //    Cho về IN_STOCK ở đây = máy sống lại thành tài sản, nhưng tiền
      //    KHÔNG được cộng lại → shop tự nhiên có 1 máy miễn phí trong sổ,
      //    công nợ NCC sai vĩnh viễn. Chặn cứng.
      if (unit.status === "RETURNED_TO_SUPPLIER") {
        return {
          error:
            "Máy này đã trả về NCC và công nợ đã được trừ. Không thể đưa ngược vào kho ở đây. " +
            "Nếu NCC trả lại máy, hãy TẠO PHIẾU NHẬP MỚI để công nợ ghi lại đúng.",
        }
      }

      await db.$transaction(async (tx) => {
        await tx.productUnit.update({
          where: { id: unitId },
          data: { status: newStatus },
        })

        await tx.stockMovement.create({
          data: {
            type: "ADJUST",
            productId: unit.productId, // ✅ BẮT BUỘC
            unitId: unit.id,
            qty: 1,
            branchId: unit.branchId,
            note,
          },
        })
      })

      await logAction({
        action: "ADJUST_STOCK",
        targetType: "ProductUnit",
        targetId: unitId,
        branchId: unit.branchId,
        detail: `Điều chỉnh ${unit.product.name} (${unit.imei}): ${unit.status} → ${newStatus} · Lý do: ${note}`,
      })

      revalidatePath("/inventory")
      return { success: true }
    }

    /* ---------- Phụ kiện: cộng/trừ số lượng ---------- */
    if (data.productId && data.branchId && data.qtyChange !== undefined) {
      const productId = data.productId
      const branchId = data.branchId
      const qtyChange = data.qtyChange

      if (qtyChange === 0) return { error: "Số lượng điều chỉnh phải khác 0" }

      // 🔒 ABAC
      if (!(await canAccessBranch(branchId))) {
        return { error: "Bạn không có quyền điều chỉnh kho chi nhánh này" }
      }

      const product = await db.product.findUnique({
        where: { id: productId },
        select: { name: true, hasImei: true },
      })
      if (!product) return { error: "Không tìm thấy sản phẩm" }
      if (product.hasImei) {
        return { error: "Hàng IMEI phải điều chỉnh theo từng máy" }
      }

      await db.$transaction(async (tx) => {
        const current = await tx.branchStock.findUnique({
          where: { productId_branchId: { productId, branchId } },
        })

        const newQty = (current?.qty || 0) + qtyChange
        if (newQty < 0) {
          throw new Error(
            `Không thể trừ ${Math.abs(qtyChange)} — kho chỉ còn ${
              current?.qty || 0
            }`
          )
        }

        await tx.branchStock.upsert({
          where: { productId_branchId: { productId, branchId } },
          update: { qty: newQty },
          create: { productId, branchId, qty: newQty },
        })

        await tx.stockMovement.create({
          data: {
            type: "ADJUST",
            productId, // ✅ BẮT BUỘC
            qty: Math.abs(qtyChange),
            branchId,
            note,
          },
        })
      })

      await logAction({
        action: "ADJUST_STOCK",
        targetType: "Product",
        targetId: productId,
        branchId,
        detail: `Điều chỉnh ${product.name}: ${
          qtyChange > 0 ? "+" : ""
        }${qtyChange} cái · Lý do: ${note}`,
      })

      revalidatePath("/inventory")
      return { success: true }
    }

    return { error: "Thiếu thông tin điều chỉnh" }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. TRA CỨU DANH SÁCH IMEI (chuẩn bị điều chuyển / kiểm kho)
 * ========================================================================== */

/**
 * Tra danh sách IMEI để chuẩn bị chuyển kho
 * Trả về: list unit hợp lệ + các nhóm IMEI có vấn đề (để hiện cảnh báo)
 */
export async function findByIMEIs(imeis: string[], fromBranchId: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const cleanImeis = Array.from(
    new Set(
      imeis
        .map((i: string) => i.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""))
        .filter((i: string) => i.length >= 6)
    )
  )

  if (cleanImeis.length === 0) {
    return { error: "Không có IMEI/Serial hợp lệ" }
  }

  const units = await db.productUnit.findMany({
    where: { imei: { in: cleanImeis } },
    include: {
      product: { select: { id: true, name: true, sku: true } },
      branch: { select: { id: true, name: true } },
    },
  })

  const foundImeis = units.map((u) => u.imei)

  // Không tìm thấy trong DB
  const notFound = cleanImeis.filter((i) => !foundImeis.includes(i))

  // Không thuộc chi nhánh nguồn
  const wrongBranch = units.filter((u) => u.branchId !== fromBranchId)

  // Không phải IN_STOCK (đã bán, đang sửa, hỏng...)
  const notInStock = units.filter((u) => u.status !== "IN_STOCK")

  // Hợp lệ để chuyển
  const transferable = units.filter(
    (u) => u.branchId === fromBranchId && u.status === "IN_STOCK"
  )

  return {
    success: true,
    transferable: transferable.map((u) => ({
      id: u.id,
      imei: u.imei,
      productId: u.productId,
      productName: u.product.name,
      sku: u.product.sku,
      costPrice: u.costPrice,    
      condition: u.condition, // 🆕
      conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
    })),
    notFound,
    wrongBranch: wrongBranch.map((u) => ({
      imei: u.imei,
      currentBranch: u.branch.name,
    })),
    notInStock: notInStock.map((u) => ({
      imei: u.imei,
      status: u.status,
    })),
  }
}

/** 🆕 Phụ kiện (không IMEI) còn tồn tại 1 chi nhánh — cho Ô CHỌN khi chuyển kho.
 *  Dùng CÙNG cách getInventoryByBranch (đã chứng minh ra hàng), không dùng bộ lọc
 *  branchStocks.some ở tầng WHERE để tránh sai sót. */
export async function getTransferableAccessories(branchId: string) {
  const session = await auth()
  if (!session?.user || !branchId) return []
  if (!(await canAccessBranch(branchId))) return []

  const products = await db.product.findMany({
    where: { active: true, hasImei: false },
    select: {
      id: true,
      name: true,
      sku: true,
      branchStocks: { where: { branchId }, select: { qty: true } },
    },
    orderBy: { name: "asc" },
  })

  return products
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      qty: p.branchStocks[0]?.qty ?? 0,
    }))
    .filter((p) => p.qty > 0)
}

/** 🆕 TẤT CẢ phụ kiện còn tồn ở BẤT KỲ chi nhánh nào (theo quyền) — kèm tồn từng CN.
 *  Dùng để chọn khi CHUYỂN KHO: chọn phụ kiện xong tự biết đang ở kho nào. */
export async function getAccessoriesForTransfer() {
  const session = await auth()
  if (!session?.user) return { branches: [], accessories: [] }

  const scoped = await getScopedBranchIds() // null = OWNER/ADMIN (mọi CN)
  const branchWhere: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const branches = await db.branch.findMany({
    where: scoped !== null ? { id: { in: scoped } } : {},
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })

  // Lấy MỌI phụ kiện (không IMEI) + tồn từng CN — giống cách getInventoryByBranch chạy
  const products = await db.product.findMany({
    where: { active: true, hasImei: false },
    select: {
      id: true,
      name: true,
      sku: true,
      branchStocks: {
        where: branchWhere,
        select: { branchId: true, qty: true },
      },
    },
    orderBy: { name: "asc" },
  })

  const accessories = products
    .map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      // chỉ giữ CN còn tồn > 0
      stock: p.branchStocks
        .filter((b) => b.qty > 0)
        .map((b) => ({ branchId: b.branchId, qty: b.qty })),
    }))
    .filter((p) => p.stock.length > 0)

  return { branches, accessories }
}

/** 🆕 Máy IN_STOCK ở 1 chi nhánh — cho Ô GỢI Ý khi chuyển máy (gõ tên/IMEI/serial). */
export async function getTransferableUnits(branchId: string) {
  const session = await auth()
  if (!session?.user || !branchId) return []
  if (!(await canAccessBranch(branchId))) return []
  const units = await db.productUnit.findMany({
    where: { branchId, status: "IN_STOCK" },
    select: {
      id: true,
      imei: true,
      product: { select: { name: true, sku: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 1000,
  })
  return units.map((u) => ({
    id: u.id,
    imei: u.imei,
    productName: u.product.name,
    sku: u.product.sku,
  }))
}

/** 🆕 LẤY CHUNG: máy IMEI (IN_STOCK) + phụ kiện (còn tồn) ở 1 chi nhánh —
 *  cho luồng CHUYỂN KHO GỘP (1 ô tìm cả máy lẫn phụ kiện). */
export async function getBranchTransferables(branchId: string) {
  const session = await auth()
  if (!session?.user || !branchId) return { units: [], accessories: [] }
  if (!(await canAccessBranch(branchId)))
    return { units: [], accessories: [] }

  const rawUnits = await db.productUnit.findMany({
    where: { branchId, status: "IN_STOCK" },
    select: {
      id: true,
      imei: true,
      product: { select: { name: true, sku: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 3000,
  })

  const rawAccs = await db.product.findMany({
    where: { active: true, hasImei: false },
    select: {
      id: true,
      name: true,
      sku: true,
      branchStocks: { where: { branchId }, select: { qty: true } },
    },
    orderBy: { name: "asc" },
  })

  return {
    units: rawUnits.map((u) => ({
      id: u.id,
      imei: u.imei,
      name: u.product.name,
      sku: u.product.sku,
    })),
    accessories: rawAccs
      .map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        qty: p.branchStocks[0]?.qty ?? 0,
      }))
      .filter((p) => p.qty > 0),
  }
}

/** 🆕 LỊCH SỬ CHUYỂN KHO — đọc AuditLog (action TRANSFER_STOCK).
 *  Có sẵn: ai chuyển (userName) · nội dung (detail: N máy/phụ kiện, from → to) · khi nào. */
export async function getTransferHistory(params?: {
  from?: string
  to?: string
  page?: number
}) {
  const session = await auth()
  if (!session?.user) return { rows: [], total: 0, page: 1, pageSize: 30 }

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0)
    return { rows: [], total: 0, page: 1, pageSize: 30 }

  const page = Math.max(1, params?.page || 1)
  const pageSize = 30

  const where: any = { action: "TRANSFER_STOCK" }
  if (scoped !== null) where.branchId = { in: scoped }
  if (params?.from || params?.to) {
    where.createdAt = {
      ...(params.from ? { gte: new Date(params.from + "T00:00:00") } : {}),
      ...(params.to ? { lte: new Date(params.to + "T23:59:59") } : {}),
    }
  }

  const [total, logs, branches] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        userName: true,
        userRole: true,
        detail: true,
        createdAt: true,
        branchId: true,
      },
    }),
    db.branch.findMany({ select: { id: true, name: true } }),
  ])

  const bName = (id: string | null) =>
    branches.find((b) => b.id === id)?.name || "—"

  return {
    rows: logs.map((l) => ({
      id: l.id,
      staff: l.userName,
      role: l.userRole,
      detail: l.detail || "",
      toBranch: bName(l.branchId),
      createdAt: l.createdAt,
    })),
    total,
    page,
    pageSize,
  }
}