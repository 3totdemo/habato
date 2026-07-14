"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { isValidIMEI } from "@/lib/utils"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"

/** Vai được phép ghi kho / tạo sản phẩm */
const STOCK_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
const PRODUCT_ROLES = ["OWNER", "ADMIN", "MANAGER"]

/**
 * 🔒 Tạo mệnh đề lọc chi nhánh cho truy vấn ĐỌC
 *   null = user không được xem gì
 */
async function scopedBranchWhere(branchId?: string) {
  const session = await auth()
  if (!session?.user) return null

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return null
  if (branchId && scoped !== null && !scoped.includes(branchId)) return null

  const filter: any = branchId
    ? { branchId }
    : scoped !== null
    ? { branchId: { in: scoped } }
    : {}

  return filter
}

/* ==========================================================================
 * 1. TRA IMEI (POS quét mã)
 * ========================================================================== */
export async function findUnitByIMEI(imei: string, branchId?: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  if (!isValidIMEI(imei)) {
    return { error: "IMEI không hợp lệ (cần 15 chữ số, Luhn check)" }
  }

  const unit = await db.productUnit.findUnique({
    where: { imei },
    include: {
      product: {
        select: { id: true, name: true, salePrice: true, marketPrice: true },
      },
      branch: { select: { name: true } },
    },
  })

  if (!unit) return { error: "Không tìm thấy IMEI này trong kho" }
  if (unit.status !== "IN_STOCK") return { error: `Máy này đã ${unit.status}` }

  // 🔒 ABAC: máy phải nằm trong phạm vi chi nhánh user được gán
  if (!(await canAccessBranch(unit.branchId))) {
    return {
      error: `Máy này đang ở "${unit.branch.name}" — không thuộc chi nhánh của bạn.`,
    }
  }

  // Máy phải ở đúng chi nhánh đang bán
  if (branchId && unit.branchId !== branchId) {
    return {
      error: `Máy này đang ở "${unit.branch.name}", không phải chi nhánh bạn đang bán. Cần điều chuyển kho trước.`,
    }
  }

  return {
    success: true,
    unit: {
      id: unit.id,
      imei: unit.imei,
      productId: unit.product.id,
      productName: unit.product.name,
      salePrice: unit.product.salePrice,
      marketPrice: unit.product.marketPrice,
      qualityGrade: unit.qualityGrade, // giữ cho code cũ
      condition: unit.condition, // 🆕 tình trạng chữ tự do — POS đọc cái này
      note: unit.note, // 🆕 ghi chú riêng máy
    },
  }
}

/* ==========================================================================
 * 2. TÌM SẢN PHẨM CÒN TỒN (dropdown POS)
 * ========================================================================== */
/**
 * Tìm sản phẩm đang còn tồn kho TẠI CHI NHÁNH ĐANG CHỌN
 * - Hàng IMEI: chỉ trả khi còn unit IN_STOCK tại CN đó
 * - Phụ kiện: chỉ trả khi BranchStock của CN đó > 0
 * 🔒 Nếu không truyền branchId → tự giới hạn theo CN user được gán
 */
export async function searchProductsInStock(query: string, branchId?: string) {
  const q = query.trim()
  if (q.length < 2) return { products: [] }

  // Input toàn số → chuyển sang tra IMEI (không dùng dropdown)
  if (/^\d+$/.test(q)) return { products: [] }

  const branchFilter = await scopedBranchWhere(branchId)
  if (branchFilter === null) return { products: [] }

  const products = await db.product.findMany({
    where: {
      active: true,
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      sku: true,
      name: true,
      salePrice: true,
      marketPrice: true,
      hasImei: true,
      units: {
        where: {
          status: "IN_STOCK",
          ...branchFilter,
        },
        select: {
          id: true,
          imei: true,
          costPrice: true,
          qualityGrade: true, // giữ cho code cũ
          condition: true, // 🆕 KHÔNG CÓ DÒNG NÀY THÌ POS KHÔNG BAO GIỜ THẤY TÌNH TRẠNG
          note: true, // 🆕
          branchId: true,
          branch: { select: { name: true } },
        },
        orderBy: { costPrice: "asc" },
      },
      branchStocks: {
        where: branchFilter,
        select: { qty: true, branchId: true },
      },
    },
    take: 8,
  })

  const filtered = products
    .map((p) => {
      const stockCount = p.hasImei
        ? p.units.length
        : p.branchStocks.reduce((sum, bs) => sum + bs.qty, 0)

      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        salePrice: p.salePrice,
        marketPrice: p.marketPrice,
        hasImei: p.hasImei,
        stockCount,
        units: p.units,
      }
    })
    .filter((p) => p.stockCount > 0)

  return { products: filtered }
}

/* ==========================================================================
 * 3. TẠO SẢN PHẨM MỚI (kèm nhập lô đầu)
 * ========================================================================== */
export async function createProduct(data: {
  name: string
  sku: string
  categoryId: string
  supplierId?: string
  salePrice: number
  marketPrice?: number
  costPrice: number
  hasImei: boolean
  branchId: string
  imeis?: string[]
  qty?: number
  condition?: string | null // 🆕 tình trạng chung cho lô đầu (được để trống)
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role
  if (!PRODUCT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền thêm sản phẩm" }
  }

  // 🔒 ABAC: chỉ nhập lô đầu vào chi nhánh mình được gán
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền nhập hàng vào chi nhánh này" }
  }

  const existing = await db.product.findUnique({ where: { sku: data.sku } })
  if (existing) {
    return { error: `Mã hàng "${data.sku}" đã tồn tại. Chọn mã khác.` }
  }

  try {
    const result = await db.$transaction(async (tx) => {
      // 1. Tạo Product
      const product = await tx.product.create({
        data: {
          sku: data.sku,
          name: data.name,
          categoryId: data.categoryId,
          supplierId: data.supplierId || null,
          salePrice: data.salePrice,
          marketPrice: data.marketPrice || null,
          hasImei: data.hasImei,
          active: true,
        },
      })

      // 2. Nhập lô đầu
      if (data.hasImei && data.imeis && data.imeis.length > 0) {
        // --- Hàng IMEI ---
        const cleanImeis = Array.from(
          new Set(
            data.imeis
              .map((i: string) => i.trim().replace(/\D/g, ""))
              .filter((i: string) => i.length === 15)
          )
        )

        const invalid = cleanImeis.filter((i) => !isValidIMEI(i))
        if (invalid.length > 0) {
          throw new Error(`IMEI sai checksum: ${invalid.join(", ")}`)
        }

        const existingImeis = await tx.productUnit.findMany({
          where: { imei: { in: cleanImeis } },
          select: { imei: true },
        })
        if (existingImeis.length > 0) {
          throw new Error(
            `IMEI đã tồn tại: ${existingImeis.map((e) => e.imei).join(", ")}`
          )
        }

        for (const imei of cleanImeis) {
          const unit = await tx.productUnit.create({
            data: {
              imei,
              productId: product.id,
              branchId: data.branchId,
              costPrice: data.costPrice,
              condition: data.condition?.trim() || null, // 🆕 để trống được
              status: "IN_STOCK",
            },
          })
          await tx.stockMovement.create({
            data: {
              type: "IN",
              productId: product.id,
              unitId: unit.id,
              qty: 1,
              branchId: data.branchId,
              note: "Nhập lô đầu khi tạo sản phẩm",
            },
          })
        }
      } else if (!data.hasImei && data.qty && data.qty > 0) {
        // --- Phụ kiện ---
        await tx.branchStock.create({
          data: {
            productId: product.id,
            branchId: data.branchId,
            qty: data.qty,
          },
        })

        // ✅ Đồng bộ con số TỔNG (Product.stockQty) — nếu không, order.ts trừ
        //    stockQty khi bán sẽ làm con số này âm dần
        await tx.product.update({
          where: { id: product.id },
          data: { stockQty: data.qty },
        })

        await tx.stockMovement.create({
          data: {
            type: "IN",
            productId: product.id,
            qty: data.qty,
            branchId: data.branchId,
            note: `Nhập lô đầu ${data.qty} cái (phụ kiện)`,
          },
        })
      }

      return product
    })

    revalidatePath("/products")
    revalidatePath("/inventory")
    revalidatePath("/pos")
    return { success: true, productId: result.id }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. NHẬP THÊM PHỤ KIỆN
 * ========================================================================== */
export async function addAccessoryStock(data: {
  productId: string
  branchId: string
  qty: number
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  // 🔒 Trước đây CHỈ check đăng nhập → SALES cũng cộng được tồn kho
  const role = (session.user as any).role
  if (!STOCK_ROLES.includes(role)) {
    return { error: "Bạn không có quyền nhập kho" }
  }

  // 🔒 ABAC
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền nhập kho tại chi nhánh này" }
  }

  if (data.qty <= 0) return { error: "Số lượng phải lớn hơn 0" }

  try {
    await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: data.productId },
        select: { hasImei: true, name: true },
      })
      if (!product) throw new Error("Không tìm thấy sản phẩm")
      if (product.hasImei) {
        throw new Error("Đây là hàng IMEI — dùng màn Nhập hàng (/purchases)")
      }

      await tx.branchStock.upsert({
        where: {
          productId_branchId: {
            productId: data.productId,
            branchId: data.branchId,
          },
        },
        update: { qty: { increment: data.qty } },
        create: {
          productId: data.productId,
          branchId: data.branchId,
          qty: data.qty,
        },
      })

      // ✅ Đồng bộ con số TỔNG
      await tx.product.update({
        where: { id: data.productId },
        data: { stockQty: { increment: data.qty } },
      })

      await tx.stockMovement.create({
        data: {
          type: "IN",
          productId: data.productId,
          qty: data.qty,
          branchId: data.branchId,
          note: `Nhập thêm ${data.qty} cái`,
        },
      })
    })

    revalidatePath("/products")
    revalidatePath("/inventory")
    revalidatePath("/pos")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 5. TRA PHỤ KIỆN ĐỂ THÊM VÀO GIỎ POS
 * ========================================================================== */
export async function findAccessoryById(productId: string, branchId: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  // 🔒 ABAC
  if (!(await canAccessBranch(branchId))) {
    return { error: "Bạn không có quyền bán tại chi nhánh này" }
  }

  const product = await db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      name: true,
      sku: true,
      salePrice: true,
      marketPrice: true,
      hasImei: true,
      branchStocks: {
        where: { branchId },
        select: { qty: true },
      },
    },
  })

  if (!product) return { error: "Không tìm thấy sản phẩm" }
  if (product.hasImei) {
    return { error: "Đây là hàng IMEI, không dùng luồng này" }
  }

  const stockQty = product.branchStocks[0]?.qty || 0
  if (stockQty <= 0) {
    return { error: `"${product.name}" đã hết hàng tại chi nhánh này` }
  }

  return {
    success: true,
    product: {
      id: product.id,
      name: product.name,
      sku: product.sku,
      salePrice: product.salePrice,
      marketPrice: product.marketPrice,
      stockQty,
    },
  }
}

/* ==========================================================================
 * 6. DANH MỤC + NHÀ CUNG CẤP (dùng chung toàn hệ thống — không lọc CN)
 * ========================================================================== */
export async function getCategories() {
  return await db.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

export async function getSuppliers() {
  return await db.supplier.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true },
  })
}

export async function createSupplier(data: { name: string; phone?: string }) {
  const session = await auth()
  const role = (session?.user as any)?.role
  if (!session?.user || !PRODUCT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền thêm nhà cung cấp" }
  }

  try {
    const existing = await db.supplier.findUnique({
      where: { name: data.name },
    })
    if (existing) {
      return { error: `Nhà cung cấp "${data.name}" đã tồn tại` }
    }

    const supplier = await db.supplier.create({
      data: {
        name: data.name,
        phone: data.phone || null,
      },
    })
    return { success: true, supplier }
  } catch (e: any) {
    return { error: e.message }
  }
}