"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode, isValidIMEI } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch, getScopedBranchIds } from "@/actions/branch"

/**
 * ==========================================================================
 * NHẬP HÀNG + CÔNG NỢ NHÀ CUNG CẤP
 * ==========================================================================
 *
 * 🆕 THAY ĐỔI CỐT LÕI (bản này):
 *   - Tình trạng máy gắn vào TỪNG IMEI (ProductUnit.condition), CHỮ TỰ DO.
 *   - Bỏ hoàn toàn dropdown A/B/C khi nhập hàng.
 *   - Mỗi IMEI có GIÁ VỐN RIÊNG (bỏ trống -> lấy giá vốn mặc định của dòng).
 *   - Mọi trường tình trạng ĐỀU ĐƯỢC ĐỂ TRỐNG.
 *   - Tạo model mới / NCC mới ngay tại màn Nhập hàng.
 *
 * QUY TẮC CŨ (giữ nguyên):
 *   - Nhập kho: chọn NCC hoặc "Hàng lẻ" (không NCC -> phải trả đủ).
 *   - Xem công nợ / chi trả NCC: OWNER · ADMIN · ACCOUNTING.
 */

/** Vai được nhập kho */
const PURCHASE_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
/** Vai được xem công nợ + trả tiền NCC (tiền ra → chặt) */
const DEBT_ROLES = ["OWNER", "ADMIN", "ACCOUNTING"]
/** Cảnh báo nợ sắp đến hạn */
const DUE_SOON_DAYS = 3

/** 1 máy trong phiếu nhập */
export type PurchaseUnitInput = {
  imei: string
  condition?: string | null // chữ tự do — được để trống
  costPrice?: number | null // giá vốn riêng — trống thì lấy giá mặc định dòng
  note?: string | null
}

/* ==========================================================================
 * 1. TẠO PHIẾU NHẬP (kèm ghi nợ NCC)
 * ========================================================================== */
export async function createPurchase(data: {
  supplierId?: string | null
  branchId: string
  dueDate?: string | null
  paidAmount?: number
  paymentMethod?: "CASH" | "TRANSFER" | "CARD"
  note?: string
  items: {
    productId: string
    productName?: string
    hasImei: boolean
    costPrice: number // giá vốn MẶC ĐỊNH của dòng
    qty: number // chỉ dùng cho phụ kiện
    units?: PurchaseUnitInput[] // 🆕 hàng IMEI: mỗi máy 1 phần tử
    imeis?: string[] // tương thích ngược (nếu nơi khác còn gọi)
  }[]
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!PURCHASE_ROLES.includes(role)) {
    return { error: "Bạn không có quyền nhập kho" }
  }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền nhập kho tại chi nhánh này" }
  }
  if (data.items.length === 0) return { error: "Chưa có món nào để nhập" }

  // ===== Chuẩn hoá + kiểm tra từng dòng =====
  let totalAmount = 0
  const allImeis: string[] = []

  // Dữ liệu đã làm sạch, dùng lại ở bước ghi DB (không tính lại lần 2)
  const clean: {
    productId: string
    hasImei: boolean
    qty: number
    lineCostAvg: number
    units: { imei: string; condition: string | null; costPrice: number; note: string | null }[]
  }[] = []

  for (const it of data.items) {
    const label = it.productName ?? ""

    if (it.hasImei) {
      // Gộp 2 nguồn: units (mới) hoặc imeis (cũ)
      const raw: PurchaseUnitInput[] =
        it.units && it.units.length > 0
          ? it.units
          : (it.imeis || []).map((i) => ({ imei: i }))

      const seen = new Set<string>()
      const units: {
        imei: string
        condition: string | null
        costPrice: number
        note: string | null
      }[] = []

      for (const u of raw) {
        const imei = String(u.imei || "").replace(/\D/g, "")
        if (imei.length !== 15) continue
        if (seen.has(imei)) continue
        seen.add(imei)

        if (!isValidIMEI(imei)) {
          return { error: `IMEI sai checksum: ${imei} (${label})` }
        }

        const cost =
          u.costPrice && u.costPrice > 0 ? Math.round(u.costPrice) : Math.round(it.costPrice)

        if (!cost || cost <= 0) {
          return { error: `Máy ${imei} chưa có giá vốn (${label})` }
        }

        units.push({
          imei,
          condition: u.condition?.trim() || null, // ✅ để trống được
          costPrice: cost,
          note: u.note?.trim() || null, // ✅ để trống được
        })
      }

      if (units.length === 0) {
        return { error: `"${label}" chưa nhập IMEI hợp lệ (15 chữ số)` }
      }

      const lineTotal = units.reduce((s, u) => s + u.costPrice, 0)
      totalAmount += lineTotal
      allImeis.push(...units.map((u) => u.imei))

      clean.push({
        productId: it.productId,
        hasImei: true,
        qty: units.length,
        lineCostAvg: Math.round(lineTotal / units.length), // lưu vào PurchaseItem
        units,
      })
    } else {
      const qty = Math.round(it.qty)
      if (qty <= 0) return { error: `Số lượng "${label}" phải lớn hơn 0` }
      if (it.costPrice <= 0) return { error: `Giá vốn "${label}" phải lớn hơn 0` }

      totalAmount += it.costPrice * qty
      clean.push({
        productId: it.productId,
        hasImei: false,
        qty,
        lineCostAvg: Math.round(it.costPrice),
        units: [],
      })
    }
  }

  // IMEI trùng nhau trong chính phiếu
  if (new Set(allImeis).size !== allImeis.length) {
    return { error: "Có IMEI bị lặp lại giữa các dòng trong phiếu nhập" }
  }

  // IMEI đã tồn tại trong hệ thống
  if (allImeis.length > 0) {
    const existing = await db.productUnit.findMany({
      where: { imei: { in: allImeis } },
      select: { imei: true },
    })
    if (existing.length > 0) {
      return {
        error: `IMEI đã tồn tại trong hệ thống: ${existing.map((e) => e.imei).join(", ")}`,
      }
    }
  }

  const paid = data.paidAmount ?? 0
  if (paid < 0) return { error: "Số tiền trả trước không được âm" }
  if (paid > totalAmount) {
    return { error: "Trả trước không được lớn hơn tổng tiền phiếu nhập" }
  }
  if (!data.supplierId && paid !== totalAmount) {
    return { error: "Hàng lẻ (không có NCC) phải thanh toán đủ — không thể ghi nợ" }
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        // ===== Phiếu nhập =====
        const po = await tx.purchaseOrder.create({
          data: {
            code: generateOrderCode("NK"),
            supplierId: data.supplierId || null,
            branchId: data.branchId,
            staffId,
            totalAmount,
            paidAmount: paid,
            dueDate: data.dueDate ? new Date(data.dueDate) : null,
            note: data.note?.trim() || null,
            items: {
              create: clean.map((c) => ({
                productId: c.productId,
                qty: c.qty,
                costPrice: c.lineCostAvg,
              })),
            },
          },
        })

        const movements: any[] = []

        for (const c of clean) {
          if (c.hasImei) {
            // 🔑 Mỗi máy 1 bản ghi RIÊNG: tình trạng riêng, giá vốn riêng, ghi chú riêng
            await tx.productUnit.createMany({
              data: c.units.map((u) => ({
                imei: u.imei,
                productId: c.productId,
                branchId: data.branchId,
                costPrice: u.costPrice,
                condition: u.condition,
                note: u.note,
                status: "IN_STOCK" as const,
                purchaseOrderId: po.id,
              })),
            })

            const created = await tx.productUnit.findMany({
              where: { imei: { in: c.units.map((u) => u.imei) } },
              select: { id: true, productId: true },
            })
            for (const u of created) {
              movements.push({
                type: "IN" as const,
                productId: u.productId,
                unitId: u.id,
                qty: 1,
                branchId: data.branchId,
                refId: po.id,
                note: `Nhập phiếu ${po.code}`,
              })
            }
          } else {
            await tx.branchStock.upsert({
              where: {
                productId_branchId: { productId: c.productId, branchId: data.branchId },
              },
              update: { qty: { increment: c.qty } },
              create: { productId: c.productId, branchId: data.branchId, qty: c.qty },
            })
            await tx.product.update({
              where: { id: c.productId },
              data: { stockQty: { increment: c.qty } },
            })
            movements.push({
              type: "IN" as const,
              productId: c.productId,
              unitId: null,
              qty: c.qty,
              branchId: data.branchId,
              refId: po.id,
              note: `Nhập phiếu ${po.code}`,
            })
          }
        }

        if (movements.length > 0) {
          await tx.stockMovement.createMany({ data: movements })
        }

        if (paid > 0 && data.supplierId) {
          await tx.supplierPayment.create({
            data: {
              code: generateOrderCode("PC"),
              supplierId: data.supplierId,
              purchaseOrderId: po.id,
              amount: paid,
              method: data.paymentMethod || "CASH",
              staffId,
              note: `Trả trước khi nhập phiếu ${po.code}`,
            },
          })
        }

        return po
      },
      { maxWait: 15000, timeout: 30000 }
    )

    const debt = totalAmount - paid

    await logAction({
      action: "CREATE_PURCHASE",
      targetType: "PurchaseOrder",
      targetId: result.id,
      branchId: data.branchId,
      detail: `Nhập phiếu ${result.code} · ${clean.length} dòng · ${allImeis.length} máy · Tổng ${totalAmount.toLocaleString(
        "vi-VN"
      )}đ · Đã trả ${paid.toLocaleString("vi-VN")}đ · Còn nợ ${debt.toLocaleString("vi-VN")}đ`,
    })

    revalidatePath("/purchases")
    revalidatePath("/suppliers")
    revalidatePath("/inventory")
    revalidatePath("/pos")

    return {
      success: true,
      purchaseId: result.id,
      purchaseCode: result.code,
      totalAmount,
      paidAmount: paid,
      debt,
      unitCount: allImeis.length,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 1b. 🆕 TẠO NHANH SẢN PHẨM (model mới) — ngay tại màn Nhập hàng
 * ========================================================================== */
export async function getCategoriesForSelect() {
  const session = await auth()
  if (!session?.user) return []
  return await db.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

export async function quickCreateProduct(data: {
  name: string
  sku?: string
  categoryId: string
  hasImei: boolean
  salePrice: number
  supplierId?: string | null
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_ROLES.includes(role)) {
    return { error: "Bạn không có quyền tạo sản phẩm" }
  }
  if (!data.name?.trim()) return { error: "Phải nhập tên sản phẩm" }
  if (!data.categoryId) return { error: "Phải chọn danh mục" }
  if (!data.salePrice || data.salePrice <= 0) {
    return { error: "Giá bán phải lớn hơn 0" }
  }

  // SKU: người dùng nhập, hoặc tự sinh từ tên
  let sku = data.sku?.trim().toUpperCase()
  if (!sku) {
    const base = data.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .toUpperCase()
      .slice(0, 20)
      .replace(/^-|-$/g, "")
    sku = `${base}-${Date.now().toString().slice(-5)}`
  }

  try {
    const dup = await db.product.findUnique({ where: { sku } })
    if (dup) return { error: `Mã SKU "${sku}" đã tồn tại` }

    const p = await db.product.create({
      data: {
        sku,
        name: data.name.trim(),
        categoryId: data.categoryId,
        supplierId: data.supplierId || null,
        hasImei: data.hasImei,
        salePrice: Math.round(data.salePrice),
        active: true,
      },
      select: { id: true, name: true, sku: true, hasImei: true, salePrice: true },
    })

    await logAction({
      action: "CREATE_PRODUCT",
      targetType: "Product",
      targetId: p.id,
      detail: `Tạo nhanh sản phẩm ${p.name} (${p.sku}) từ màn Nhập hàng`,
    })

    revalidatePath("/products")
    revalidatePath("/purchases")
    return { success: true, product: p }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 1c. 🆕 TẠO NHANH NCC — ngay tại màn Nhập hàng
 * ========================================================================== */
export async function quickCreateSupplier(data: {
  name: string
  phone?: string
  paymentTermDays?: number | null
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_ROLES.includes(role) && !DEBT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền tạo nhà cung cấp" }
  }
  if (!data.name?.trim()) return { error: "Phải nhập tên nhà cung cấp" }

  try {
    const name = data.name.trim()
    const dup = await db.supplier.findUnique({ where: { name } })
    if (dup) return { error: `Nhà cung cấp "${name}" đã tồn tại` }

    const s = await db.supplier.create({
      data: {
        name,
        phone: data.phone?.trim() || null,
        paymentTermDays: data.paymentTermDays ?? null,
      },
      select: { id: true, name: true, phone: true, paymentTermDays: true },
    })

    await logAction({
      action: "CREATE_SUPPLIER",
      targetType: "Supplier",
      targetId: s.id,
      detail: `Tạo nhanh NCC ${s.name} từ màn Nhập hàng`,
    })

    revalidatePath("/suppliers")
    revalidatePath("/purchases")
    return { success: true, supplier: s }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 2. TRẢ TIỀN NHÀ CUNG CẤP (phiếu chi)
 * ========================================================================== */
export async function paySupplier(data: {
  supplierId: string
  purchaseOrderId?: string | null
  amount: number
  method?: "CASH" | "TRANSFER" | "CARD"
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!DEBT_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Kế toán được chi trả NCC" }
  }
  if (data.amount <= 0) return { error: "Số tiền phải lớn hơn 0" }

  try {
    const result = await db.$transaction(
      async (tx) => {
        const supplier = await tx.supplier.findUnique({
          where: { id: data.supplierId },
          select: { id: true, name: true },
        })
        if (!supplier) throw new Error("Không tìm thấy nhà cung cấp")

        if (data.purchaseOrderId) {
          const po = await tx.purchaseOrder.findUnique({
            where: { id: data.purchaseOrderId },
            select: {
              id: true,
              code: true,
              totalAmount: true,
              paidAmount: true,
              supplierId: true,
            },
          })
          if (!po) throw new Error("Không tìm thấy phiếu nhập")
          if (po.supplierId !== data.supplierId) {
            throw new Error("Phiếu nhập này không thuộc nhà cung cấp đã chọn")
          }

          const remaining = po.totalAmount - po.paidAmount
          if (remaining <= 0) throw new Error(`Phiếu ${po.code} đã thanh toán đủ`)
          if (data.amount > remaining) {
            throw new Error(
              `Phiếu ${po.code} chỉ còn nợ ${remaining.toLocaleString(
                "vi-VN"
              )}đ — không thể trả ${data.amount.toLocaleString("vi-VN")}đ`
            )
          }

          await tx.purchaseOrder.update({
            where: { id: po.id },
            data: { paidAmount: { increment: data.amount } },
          })
        }

        const payment = await tx.supplierPayment.create({
          data: {
            code: generateOrderCode("PC"),
            supplierId: data.supplierId,
            purchaseOrderId: data.purchaseOrderId || null,
            amount: data.amount,
            method: data.method || "CASH",
            staffId,
            note: data.note?.trim() || null,
          },
        })

        return { payment, supplierName: supplier.name }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    await logAction({
      action: "PAY_SUPPLIER",
      targetType: "SupplierPayment",
      targetId: result.payment.id,
      detail: `Chi trả NCC ${result.supplierName} · ${result.payment.code} · ${data.amount.toLocaleString(
        "vi-VN"
      )}đ · ${data.method || "CASH"}${data.note ? " · " + data.note : ""}`,
    })

    revalidatePath("/suppliers")
    revalidatePath("/purchases")
    return { success: true, paymentCode: result.payment.code, amount: data.amount }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. DANH SÁCH PHIẾU NHẬP
 * ========================================================================== */
export async function getPurchasesList(params?: {
  supplierId?: string
  unpaidOnly?: boolean
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const list = await db.purchaseOrder.findMany({
    where: {
      ...branchFilter,
      ...(params?.supplierId ? { supplierId: params.supplierId } : {}),
    },
    include: {
      supplier: { select: { id: true, name: true, phone: true } },
      branch: { select: { name: true } },
      staff: { select: { name: true } },
      _count: { select: { items: true, units: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  })

  const now = Date.now()

  const rows = list.map((p) => {
    const debt = p.totalAmount - p.paidAmount
    const daysLeft = p.dueDate
      ? Math.ceil((p.dueDate.getTime() - now) / (1000 * 60 * 60 * 24))
      : null

    return {
      id: p.id,
      code: p.code,
      supplierId: p.supplierId,
      supplierName: p.supplier?.name ?? "Hàng lẻ (không NCC)",
      supplierPhone: p.supplier?.phone ?? "",
      branchName: p.branch.name,
      staffName: p.staff?.name ?? "—",
      totalAmount: p.totalAmount,
      paidAmount: p.paidAmount,
      debt,
      isPaid: debt <= 0,
      dueDate: p.dueDate,
      daysLeft,
      isOverdue: debt > 0 && daysLeft !== null && daysLeft < 0,
      isDueSoon:
        debt > 0 && daysLeft !== null && daysLeft >= 0 && daysLeft <= DUE_SOON_DAYS,
      itemCount: p._count.items,
      unitCount: p._count.units,
      note: p.note ?? "",
      createdAt: p.createdAt,
    }
  })

  return params?.unpaidOnly ? rows.filter((r) => !r.isPaid) : rows
}

/* ==========================================================================
 * 4. CHI TIẾT 1 PHIẾU NHẬP
 * ========================================================================== */
export async function getPurchaseDetail(id: string) {
  const session = await auth()
  if (!session?.user) return null

  const po = await db.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: true,
      branch: { select: { name: true } },
      staff: { select: { name: true } },
      items: {
        include: { product: { select: { name: true, sku: true, hasImei: true } } },
      },
      // 🆕 Trả về tình trạng + giá vốn RIÊNG từng máy
      units: {
        select: {
          id: true,
          imei: true,
          status: true,
          condition: true,
          costPrice: true,
          note: true,
          product: { select: { name: true } },
        },
      },
      payments: {
        include: { staff: { select: { name: true } } },
        orderBy: { paidAt: "desc" },
      },
    },
  })

  if (!po) return null

  const debt = po.totalAmount - po.paidAmount
  const daysLeft = po.dueDate
    ? Math.ceil((po.dueDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null

  return {
    ...po,
    debt,
    isPaid: debt <= 0,
    daysLeft,
    isOverdue: debt > 0 && daysLeft !== null && daysLeft < 0,
  }
}

/* ==========================================================================
 * 5. CÔNG NỢ THEO NHÀ CUNG CẤP
 * ========================================================================== */
export async function getSupplierDebts() {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập", suppliers: [] }
  const role = (session.user as any).role as string

  if (!DEBT_ROLES.includes(role)) {
    return {
      error: "Chỉ Chủ shop, Quản trị hoặc Kế toán được xem công nợ",
      suppliers: [],
    }
  }

  const suppliers = await db.supplier.findMany({
    where: { active: true },
    include: {
      purchases: {
        select: {
          id: true,
          code: true,
          totalAmount: true,
          paidAmount: true,
          dueDate: true,
          createdAt: true,
        },
      },
    },
    orderBy: { name: "asc" },
  })

  const now = Date.now()

  const rows = suppliers.map((s) => {
    let totalPurchased = 0
    let totalPaid = 0
    let overdueDebt = 0
    let dueSoonDebt = 0
    let oldestDueDate: Date | null = null

    for (const p of s.purchases) {
      totalPurchased += p.totalAmount
      totalPaid += p.paidAmount

      const debt = p.totalAmount - p.paidAmount
      if (debt > 0 && p.dueDate) {
        const daysLeft = Math.ceil((p.dueDate.getTime() - now) / (1000 * 60 * 60 * 24))
        if (daysLeft < 0) {
          overdueDebt += debt
          if (!oldestDueDate || p.dueDate < oldestDueDate) oldestDueDate = p.dueDate
        } else if (daysLeft <= DUE_SOON_DAYS) {
          dueSoonDebt += debt
        }
      }
    }

    const totalDebt = totalPurchased - totalPaid

    return {
      id: s.id,
      name: s.name,
      phone: s.phone ?? "",
      address: s.address ?? "",
      paymentTermDays: s.paymentTermDays,
      purchaseCount: s.purchases.length,
      totalPurchased,
      totalPaid,
      totalDebt,
      overdueDebt,
      dueSoonDebt,
      oldestDueDate,
      hasDebt: totalDebt > 0,
    }
  })

  return {
    success: true,
    suppliers: rows,
    summary: {
      totalDebt: rows.reduce((s, r) => s + r.totalDebt, 0),
      overdueDebt: rows.reduce((s, r) => s + r.overdueDebt, 0),
      dueSoonDebt: rows.reduce((s, r) => s + r.dueSoonDebt, 0),
      supplierWithDebt: rows.filter((r) => r.hasDebt).length,
    },
  }
}

/* ==========================================================================
 * 6. CẢNH BÁO NỢ ĐẾN HẠN
 * ========================================================================== */
export async function getDebtAlerts() {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!DEBT_ROLES.includes(role)) return []

  const list = await db.purchaseOrder.findMany({
    where: { supplierId: { not: null }, dueDate: { not: null } },
    include: { supplier: { select: { name: true, phone: true } } },
    orderBy: { dueDate: "asc" },
  })

  const now = Date.now()

  return list
    .map((p) => {
      const debt = p.totalAmount - p.paidAmount
      const daysLeft = p.dueDate
        ? Math.ceil((p.dueDate.getTime() - now) / (1000 * 60 * 60 * 24))
        : 0
      return {
        id: p.id,
        code: p.code,
        supplierName: p.supplier?.name ?? "—",
        supplierPhone: p.supplier?.phone ?? "",
        debt,
        dueDate: p.dueDate,
        daysLeft,
        level: daysLeft < 0 ? "OVERDUE" : "DUE_SOON",
      }
    })
    .filter((p) => p.debt > 0 && p.daysLeft <= DUE_SOON_DAYS)
}

/* ==========================================================================
 * 7. QUẢN LÝ NHÀ CUNG CẤP
 * ========================================================================== */
export async function upsertSupplier(data: {
  id?: string
  name: string
  phone?: string
  address?: string
  paymentTermDays?: number | null
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string

  if (!DEBT_ROLES.includes(role) && role !== "MANAGER") {
    return { error: "Bạn không có quyền quản lý nhà cung cấp" }
  }
  if (!data.name?.trim()) return { error: "Phải nhập tên nhà cung cấp" }

  try {
    if (data.id) {
      const s = await db.supplier.update({
        where: { id: data.id },
        data: {
          name: data.name.trim(),
          phone: data.phone?.trim() || null,
          address: data.address?.trim() || null,
          paymentTermDays: data.paymentTermDays ?? null,
          note: data.note?.trim() || null,
        },
      })
      await logAction({
        action: "UPDATE_SUPPLIER",
        targetType: "Supplier",
        targetId: s.id,
        detail: `Sửa NCC ${s.name}`,
      })
      revalidatePath("/suppliers")
      return { success: true, supplierId: s.id }
    }

    const existing = await db.supplier.findUnique({ where: { name: data.name.trim() } })
    if (existing) return { error: `Nhà cung cấp "${data.name.trim()}" đã tồn tại` }

    const s = await db.supplier.create({
      data: {
        name: data.name.trim(),
        phone: data.phone?.trim() || null,
        address: data.address?.trim() || null,
        paymentTermDays: data.paymentTermDays ?? null,
        note: data.note?.trim() || null,
      },
    })

    await logAction({
      action: "CREATE_SUPPLIER",
      targetType: "Supplier",
      targetId: s.id,
      detail: `Thêm NCC ${s.name}${
        data.paymentTermDays ? ` · kỳ hạn ${data.paymentTermDays} ngày` : ""
      }`,
    })

    revalidatePath("/suppliers")
    return { success: true, supplierId: s.id }
  } catch (e: any) {
    return { error: e.message }
  }
}

export async function getSuppliersForSelect() {
  return await db.supplier.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, paymentTermDays: true },
  })
}