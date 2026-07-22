"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { isValidIMEI } from "@/lib/utils"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"
import { logAction } from "@/actions/audit"
import { normProductName } from "@/lib/product-name"
import { buildWordFilter, matchWords, matchScore } from "@/lib/search"

/** Vai được phép ghi kho / tạo sản phẩm */
const STOCK_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
const PRODUCT_ROLES = ["OWNER", "ADMIN", "MANAGER"]
/** 🆕 Vai được SỬA TÊN sản phẩm — mở thêm cho NV Kho.
 *  Người nhập hàng là người gõ sai tên, nên phải cho họ tự sửa.
 *  Chỉ TÊN — giá bán / danh mục / NCC vẫn khoá theo PRODUCT_ROLES. */
const RENAME_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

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

  // 🆕 Mã in trên máy/hộp có thể là IMEI (điện thoại) hoặc SERIAL (iPad Wi-Fi/Mac/Watch).
  //    Chuẩn hoá rồi tra thẳng cột imei (đang chứa cả hai loại).
  const raw = String(imei || "").trim()
  const compact = raw.replace(/[\s-]/g, "")
  const isImeiShape = /^\d{15}$/.test(compact)
  //    IMEI → giữ 15 số, VẪN kiểm Luhn. Serial → viết hoa, bỏ ký tự lạ, KHÔNG kiểm Luhn.
  const ident = isImeiShape ? compact : raw.toUpperCase().replace(/[^A-Z0-9]/g, "")

  if (!ident) return { error: "Chưa nhập mã máy" }
  if (isImeiShape && !isValidIMEI(ident)) {
    return { error: "IMEI không hợp lệ (cần 15 chữ số, Luhn check)" }
  }

  const unit = await db.productUnit.findUnique({
    where: { imei: ident },
    include: {
      product: {
        select: { id: true, name: true, salePrice: true, marketPrice: true },
      },
      branch: { select: { name: true } },
    },
  })

  if (!unit) return { error: "Không tìm thấy máy này trong kho (kiểm tra lại IMEI/Serial)" }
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
      // 🆕 Giá bán RIÊNG của máy này; chưa đặt thì lấy giá chung của model
      salePrice: unit.salePrice ?? unit.product.salePrice,
      marketPrice: unit.product.marketPrice,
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

  const branchFilter = await scopedBranchWhere(branchId)
  if (branchFilter === null) return { products: [] }

  // Định danh alphanumeric — khớp CẢ IMEI (số) LẪN SERIAL (có chữ).
  // (trước đây chỉ giữ chữ số nên serial có chữ bị trượt)
  const ident = q.toUpperCase().replace(/[^A-Z0-9]/g, "")
  const spaced = /\s/.test(q)
  // Tra theo IMEI/Serial khi gõ liền (không dấu cách) và >= 4 ký tự
  const idSearch = !spaced && ident.length >= 4

  const inStock = { status: "IN_STOCK" as const, ...branchFilter }

  // 🆕 Tách nhiều từ rời — MỌI từ đều phải khớp (bất kể thứ tự).
  // VD gõ "100k xs" hay "cường 100k xs max" đều ra, khỏi cần đúng thứ tự.
  const words = q.split(/\s+/).filter(Boolean)
  const nameAll = {
    AND: words.map((w) => ({
      name: { contains: w, mode: "insensitive" as const },
    })),
  }
  const skuAll = {
    AND: words.map((w) => ({
      sku: { contains: w, mode: "insensitive" as const },
    })),
  }

  const or: any[] = [nameAll, skuAll]
  if (idSearch) {
    or.push({
      units: {
        some: { ...inStock, imei: { contains: ident, mode: "insensitive" } },
      },
    })
  }

  const products = await db.product.findMany({
    where: { active: true, OR: or },
    select: {
      id: true,
      sku: true,
      name: true,
      salePrice: true,
      marketPrice: true,
      hasImei: true,
      units: {
        // Lấy MỌI máy còn kho; lọc theo định danh làm ở bước sau (an toàn, không giấu máy khớp tên)
        where: inStock,
        select: {
          id: true,
          imei: true,
          costPrice: true,
          salePrice: true, // 🆕 giá bán riêng máy này
          condition: true,
          note: true,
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
    take: 40,
  })

  const filtered = products
    .map((p) => {
      // Tra định danh: nếu có máy khớp IMEI/Serial → CHỈ hiện máy khớp;
      // nếu không có máy khớp (tức khớp do TÊN/SKU) → hiện mọi máy còn kho.
      let units = p.units
      if (idSearch && p.hasImei) {
        const matched = p.units.filter((u) =>
          (u.imei || "").toUpperCase().includes(ident)
        )
        if (matched.length > 0) units = matched
      }
      const stockCount = p.hasImei
        ? units.length
        : p.branchStocks.reduce((sum, bs) => sum + bs.qty, 0)

      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        salePrice: p.salePrice,
        marketPrice: p.marketPrice,
        hasImei: p.hasImei,
        stockCount,
        // 🆕 Mỗi máy kèm GIÁ BÁN THỰC TẾ đã tính sẵn (riêng > chung)
        units: units.map((u: any) => ({
          ...u,
          effectivePrice: u.salePrice ?? p.salePrice,
        })),
      }
    })
    .filter((p) => p.stockCount > 0)

  return { products: filtered }
}

/* ==========================================================================
 * 2b. 🆕 TRA SẢN PHẨM TRÙNG TÊN
 *
 *     Trả về các mã hàng đang hoạt động có TÊN GIỐNG (sau khi chuẩn hoá),
 *     kèm tồn kho và giá bán — để màn hình cảnh báo hiện đủ thông tin cho
 *     người dùng tự quyết: dùng lại mã cũ, hay vẫn tạo mã mới.
 *
 *     Vì sao lọc trong bộ nhớ mà không dùng SQL: Postgres của Supabase chưa
 *     bật extension unaccent, nên không so được tên có dấu với không dấu.
 *     Shop chỉ vài trăm mã hàng — lấy hết về lọc là đủ nhanh.
 * ========================================================================== */
export async function findSimilarProducts(name: string, excludeId?: string) {
  const session = await auth()
  if (!session?.user) return []

  const key = normProductName(name)
  if (!key) return []

  const all = await db.product.findMany({
    where: { active: true, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, sku: true, name: true, hasImei: true, salePrice: true },
  })

  const matched = all.filter((p) => normProductName(p.name) === key)
  if (matched.length === 0) return []

  const ids = matched.map((p) => p.id)
  const [unitRows, accRows] = await Promise.all([
    db.productUnit.groupBy({
      by: ["productId"],
      where: { productId: { in: ids }, status: "IN_STOCK" },
      _count: { _all: true },
    }),
    db.branchStock.groupBy({
      by: ["productId"],
      where: { productId: { in: ids } },
      _sum: { qty: true },
    }),
  ])
  const unitMap = new Map(unitRows.map((r) => [r.productId, r._count._all]))
  const accMap = new Map(accRows.map((r) => [r.productId, r._sum.qty ?? 0]))

  return matched.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    hasImei: p.hasImei,
    salePrice: p.salePrice,
    stock: p.hasImei ? unitMap.get(p.id) ?? 0 : accMap.get(p.id) ?? 0,
  }))
}

/* ==========================================================================
 * 2c. 🆕 SỬA TÊN SẢN PHẨM — dành cho vai NHẬP HÀNG (gồm cả NV Kho)
 *
 *     Tách riêng khỏi updateProduct vì phạm vi khác hẳn:
 *       updateProduct = sửa MỌI THỨ, kể cả GIÁ BÁN  → chỉ OWNER/ADMIN/MANAGER
 *       renameProduct = sửa DUY NHẤT cái tên        → thêm cả NV Kho
 *
 *     Người gõ sai tên lúc nhập hàng chính là người cần sửa. Bắt họ đi nhờ
 *     quản lý thì hoặc là tên sai nằm đó mãi, hoặc họ tạo thêm mã mới —
 *     đúng cái vòng luẩn quẩn đã đẻ ra 24 nhóm trùng tên.
 * ========================================================================== */
export async function renameProduct(data: {
  id: string
  name: string
  /** true = người dùng đã đọc cảnh báo trùng tên và vẫn muốn đổi */
  force?: boolean
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!RENAME_ROLES.includes(role)) {
    return { error: "Bạn không có quyền sửa tên sản phẩm" }
  }

  const name = (data.name || "").trim()
  if (!name) return { error: "Phải nhập tên sản phẩm" }
  if (name.length < 3) return { error: "Tên sản phẩm quá ngắn (tối thiểu 3 ký tự)" }

  const old = await db.product.findUnique({
    where: { id: data.id },
    select: { id: true, name: true, sku: true },
  })
  if (!old) return { error: "Không tìm thấy sản phẩm" }
  if (old.name.trim() === name) return { success: true, unchanged: true }

  // 🔎 Đổi thành tên đã có mã khác dùng → cảnh báo, KHÔNG chặn cứng
  if (!data.force) {
    const dups = await findSimilarProducts(name, data.id)
    if (dups.length > 0) {
      return { duplicateWarning: true, duplicates: dups }
    }
  }

  try {
    const p = await db.product.update({
      where: { id: data.id },
      data: { name },
      select: { id: true, name: true, sku: true },
    })

    await logAction({
      action: "RENAME_PRODUCT",
      targetType: "Product",
      targetId: p.id,
      detail: `Đổi tên (${p.sku}): "${old.name}" → "${p.name}"`,
    })

    revalidatePath("/products")
    revalidatePath(`/products/${p.id}`)
    revalidatePath("/inventory")
    revalidatePath("/pos")
    return { success: true, name: p.name }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 2d. HÀNG KHỚP TỪ KHOÁ NHƯNG NẰM Ở CHI NHÁNH KHÁC  (VÁ 1 — 20/07/2026)
 *
 *     Chỉ gọi khi ô tìm ở POS không ra gì. Trước đây dropdown im lặng tuyệt
 *     đối, nhân viên tưởng hàng chưa nhập — trong khi hàng đang nằm ở kho
 *     shop bên kia.
 * ========================================================================== */
export async function findStockElsewhere(query: string, currentBranchId: string) {
  const session = await auth()
  if (!session?.user) return []
  const q = query.trim()
  if (q.length < 2) return []

  const scoped = await getScopedBranchIds() // null = xem mọi CN
  const otherIds = scoped === null ? null : scoped.filter((id) => id !== currentBranchId)
  if (otherIds && otherIds.length === 0) return []

  const branchWhere: any = otherIds
    ? { branchId: { in: otherIds } }
    : { branchId: { not: currentBranchId } }

  const words = q.split(/\s+/).filter(Boolean)
  const ident = q.toUpperCase().replace(/[^A-Z0-9]/g, "")
  const idSearch = !/\s/.test(q) && ident.length >= 4

  const or: any[] = [
    { AND: words.map((w) => ({ name: { contains: w, mode: "insensitive" as const } })) },
    { AND: words.map((w) => ({ sku: { contains: w, mode: "insensitive" as const } })) },
  ]
  if (idSearch) {
    or.push({
      units: {
        some: {
          status: "IN_STOCK",
          ...branchWhere,
          imei: { contains: ident, mode: "insensitive" as const },
        },
      },
    })
  }

  const products = await db.product.findMany({
    where: { active: true, OR: or },
    select: {
      name: true,
      hasImei: true,
      units: {
        where: { status: "IN_STOCK", ...branchWhere },
        select: { branch: { select: { name: true } } },
      },
      branchStocks: {
        where: { ...branchWhere, qty: { gt: 0 } },
        select: { qty: true, branch: { select: { name: true } } },
      },
    },
    take: 15,
  })

  const out: { name: string; branchName: string; qty: number }[] = []
  for (const p of products) {
    const bag = new Map<string, number>()
    if (p.hasImei) {
      for (const u of p.units) bag.set(u.branch.name, (bag.get(u.branch.name) ?? 0) + 1)
    } else {
      for (const bs of p.branchStocks)
        bag.set(bs.branch.name, (bag.get(bs.branch.name) ?? 0) + bs.qty)
    }
    bag.forEach((qty, branchName) => out.push({ name: p.name, branchName, qty }))
  }
  return out.slice(0, 8)
}

/* ==========================================================================
 * 3. TẠO SẢN PHẨM MỚI (kèm nhập lô đầu)
 * ========================================================================== */
export async function createProduct(data: {
  name: string
  sku: string
  categoryId: string
  supplierId?: string
  /** 🆕 KHÔNG bắt buộc — để trống = chưa đặt giá, điền sau */
  salePrice?: number
  marketPrice?: number
  costPrice: number
  hasImei: boolean
  branchId: string
  imeis?: string[]
  qty?: number
  condition?: string | null // 🆕 tình trạng chung cho lô đầu (được để trống)
  /** 🆕 true = đã đọc cảnh báo trùng tên và vẫn muốn tạo mã mới */
  force?: boolean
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

  // 🆕 CHẶN TRÙNG TÊN — cảnh báo, không cấm.
  //    Có trường hợp thật sự cần 2 mã cùng tên (khác nguồn hàng, khác đợt giá),
  //    nên chỉ hỏi lại. Bấm "Vẫn tạo mới" là qua.
  if (!data.force) {
    const dups = await findSimilarProducts(data.name)
    if (dups.length > 0) {
      return { duplicateWarning: true, duplicates: dups }
    }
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
          salePrice: data.salePrice && data.salePrice > 0 ? Math.round(data.salePrice) : 0,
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
              condition: data.condition?.trim() || "Zin All · HT 98-99%",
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
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ danh sách nhà cung cấp.
  const _s = await auth()
  if (!_s?.user) return [] as any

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
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/product.ts  ⬇️⬇️⬇️
 *
 * VÌ SAO CẦN:
 *   Trang /products đang hiển thị DEMO_PRODUCTS — 5 sản phẩm BỊA viết cứng
 *   trong code. Nó CHƯA TỪNG đọc database. Tồn kho 8 / 12 / 5 là số giả.
 *
 *   Trong file cũ có dòng comment:
 *       // DEMO data - production sẽ dùng: db.product.findMany({...})
 *   Lời hứa đó bị bỏ quên. Đây là trang DUY NHẤT trong hệ thống còn data giả
 *   (tôi đã quét toàn bộ).
 *
 *   Không hề có hàm nào đọc danh sách sản phẩm. Đây là 4 hàm đó.
 * ========================================================================== */

/** Số sản phẩm mỗi trang */
const PRODUCTS_PAGE_SIZE = 15

/* ==========================================================================
 * 10. DANH SÁCH HÀNG HOÁ — đọc THẬT từ database
 * ========================================================================== */
export async function getProductsList(params?: {
  q?: string
  categoryId?: string
  /** all | selling (đang KD) | stopped (ngừng KD) | zero (hết hàng) */
  filter?: string
  /** newest (mới nhập) | name | stock | price */
  sort?: string
  page?: number
  /** 🆕 Xem tồn của MỘT chi nhánh. Bỏ trống = gộp mọi CN được phép. */
  branchId?: string
}) {
  const session = await auth()
  if (!session?.user) return { rows: [], total: 0, page: 1, totalPages: 0, stats: null }

  const role = (session.user as any).role as string
  // Ai được xem giá vốn / sửa sản phẩm
  const canEdit = PRODUCT_ROLES.includes(role)

  // 🔒 scopeWhere = phạm vi QUYỀN (mọi CN user được phép nhìn)
  const scoped = await getScopedBranchIds()
  const scopeWhere: any = scoped !== null ? { branchId: { in: scoped } } : {}

  // 🆕 branchFilter = chi nhánh ĐANG XEM.
  //    BẢN CŨ KHÔNG CÓ CÁI NÀY → trang Hàng hoá cộng gộp tồn của MỌI chi nhánh.
  //    Chủ shop nhìn thấy "50 cái", sang shop kia bán thì không có cái nào —
  //    vì cả 50 đang nằm ở shop bên này. POS và Kho đều lọc theo CN, riêng
  //    trang này thì không, nên hai nơi báo hai con số khác nhau.
  const wantBranch =
    params?.branchId && (scoped === null || scoped.includes(params.branchId))
      ? params.branchId
      : undefined
  const branchFilter: any = wantBranch ? { branchId: wantBranch } : scopeWhere

  const q = (params?.q || "").trim()

  /* 🔄 SỬA 20/07 — TÌM RỜI TỪ.
   * Bản cũ khớp CẢ CHUỖI LIỀN MỘT MẠCH: gõ "ốp 13 pro" không ra
   * "Ốp trong 100k iPhone 13 Pro". Nhân viên phải nhớ đúng thứ tự chữ.
   * Giờ mỗi TỪ chỉ cần xuất hiện ở tên HOẶC mã, không cần đúng thứ tự.
   *
   * Máy chủ lọc thô (Postgres chưa bật unaccent nên không bỏ dấu được),
   * phần bỏ dấu để lọc lại trong bộ nhớ ngay bên dưới. */
  const where: any = {}
  const wordFilter = buildWordFilter(["name", "sku"], q)
  if (wordFilter) Object.assign(where, wordFilter)
  if (params?.categoryId) where.categoryId = params.categoryId

  // Số SKU của shop nhỏ (vài trăm) → lấy hết rồi tính tồn, lọc, phân trang trong bộ nhớ.
  // Làm vậy mới lọc được "hết hàng" (tồn là số TÍNH RA, không nằm sẵn trong DB).
  const products = await db.product.findMany({
    where,
    include: {
      category: { select: { name: true } },
      supplier: { select: { name: true } },
    },
  })

  if (products.length === 0) {
    return { rows: [], total: 0, page: 1, totalPages: 0, canEdit, stats: { total: 0, selling: 0, stopped: 0, zero: 0, stockValue: 0 } }
  }

  const ids = products.map((p) => p.id)

  // ===== TỒN THẬT =====
  // Máy có IMEI: đếm từng máy còn trong kho (KHÔNG tính máy đã bán / đã trả NCC)
  const unitRows = await db.productUnit.groupBy({
    by: ["productId"],
    where: { productId: { in: ids }, status: "IN_STOCK", ...branchFilter },
    _count: { _all: true },
    _sum: { costPrice: true },
  })
  const unitStock = new Map(unitRows.map((r) => [r.productId, r._count._all]))
  const unitValue = new Map(unitRows.map((r) => [r.productId, r._sum.costPrice ?? 0]))

  // Phụ kiện (không IMEI): cộng số lượng theo chi nhánh
  const accRows = await db.branchStock.groupBy({
    by: ["productId"],
    where: { productId: { in: ids }, ...branchFilter },
    _sum: { qty: true },
  })
  const accStock = new Map(accRows.map((r) => [r.productId, r._sum.qty ?? 0]))

  // 🆕 PHÂN RÃ TỒN THEO TỪNG CHI NHÁNH — luôn tính trên phạm vi QUYỀN,
  //    để khi shop này hết hàng thì vẫn thấy "shop kia còn bao nhiêu".
  const [unitsByBranch, accsByBranch, branchRows] = await Promise.all([
    db.productUnit.groupBy({
      by: ["productId", "branchId"],
      where: { productId: { in: ids }, status: "IN_STOCK", ...scopeWhere },
      _count: { _all: true },
    }),
    db.branchStock.groupBy({
      by: ["productId", "branchId"],
      where: { productId: { in: ids }, qty: { gt: 0 }, ...scopeWhere },
      _sum: { qty: true },
    }),
    db.branch.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ])
  const branchName = new Map(branchRows.map((b) => [b.id, b.name]))
  const byBranch = new Map<string, { branchId: string; branchName: string; qty: number }[]>()
  const pushBranch = (pid: string, bid: string, qty: number) => {
    if (qty <= 0) return
    const arr = byBranch.get(pid) ?? []
    arr.push({ branchId: bid, branchName: branchName.get(bid) ?? "?", qty })
    byBranch.set(pid, arr)
  }
  for (const r of unitsByBranch) pushBranch(r.productId, r.branchId, r._count._all)
  for (const r of accsByBranch) pushBranch(r.productId, r.branchId, r._sum.qty ?? 0)

  // Ngày nhập máy gần nhất — để biết hàng nào vừa về kho
  const lastIn = await db.productUnit.groupBy({
    by: ["productId"],
    where: { productId: { in: ids } },
    _max: { createdAt: true },
  })
  const lastImport = new Map(lastIn.map((r) => [r.productId, r._max.createdAt]))

  let rows = products.map((p) => {
    const stock = p.hasImei ? unitStock.get(p.id) ?? 0 : accStock.get(p.id) ?? 0
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? "—",
      supplierName: p.supplier?.name ?? "",
      hasImei: p.hasImei,
      salePrice: p.salePrice,
      marketPrice: p.marketPrice,
      description: p.description ?? "",
      imageUrl: p.imageUrl ?? "",
      active: p.active,
      stock,
      // 🆕 Tồn tách theo từng chi nhánh — để biết hàng đang nằm ở shop nào
      byBranch: (byBranch.get(p.id) ?? []).sort((a, b) =>
        a.branchName.localeCompare(b.branchName, "vi")
      ),
      // Giá vốn đang nằm trong kho — chỉ người có quyền mới thấy
      stockValue: canEdit ? unitValue.get(p.id) ?? 0 : 0,
      createdAt: p.createdAt,
      lastImportAt: lastImport.get(p.id) ?? null,
      // Thiếu thông tin chi tiết → nhắc bổ sung
      missing: [
        !p.description?.trim() ? "mô tả" : null,
        !p.marketPrice ? "giá thị trường" : null,
        !p.supplierId ? "nhà cung cấp" : null,
      ].filter(Boolean) as string[],
    }
  })

  // ===== THỐNG KÊ (trên TOÀN BỘ, không phải trên trang đang xem) =====
  const stats = {
    total: rows.length,
    selling: rows.filter((r) => r.active).length,
    stopped: rows.filter((r) => !r.active).length,
    zero: rows.filter((r) => r.active && r.stock === 0).length,
    stockValue: rows.reduce((s, r) => s + r.stockValue, 0),
  }

  // ===== LỌC =====
  const f = params?.filter || "all"
  /* 🆕 LỌC LẠI TRONG BỘ NHỚ — bước bỏ dấu tiếng Việt.
   * Postgres của Supabase chưa bật extension unaccent nên câu truy vấn ở trên
   * không so được "cuong luc" với "Cường lực". Số mã hàng của shop chỉ vài
   * trăm nên lọc lại ở đây hoàn toàn nhẹ, mà lại tìm được đúng ý người gõ. */
  if (q) {
    rows = rows
      .filter((r) => matchWords(`${r.name} ${r.sku}`, q))
      .sort((a, b) => matchScore(b.name, q) - matchScore(a.name, q))
  }

  if (f === "selling") rows = rows.filter((r) => r.active)
  else if (f === "stopped") rows = rows.filter((r) => !r.active)
  else if (f === "zero") rows = rows.filter((r) => r.active && r.stock === 0)

  // ===== SẮP XẾP — mặc định: MỚI NHẤT LÊN ĐẦU =====
  const s = params?.sort || "newest"
  if (s === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "vi"))
  else if (s === "stock") rows.sort((a, b) => b.stock - a.stock)
  else if (s === "price") rows.sort((a, b) => b.salePrice - a.salePrice)
  else {
    // "newest": ưu tiên ngày nhập máy gần nhất, không có thì lấy ngày tạo SP
    rows.sort((a, b) => {
      const ta = (a.lastImportAt ?? a.createdAt).getTime()
      const tb = (b.lastImportAt ?? b.createdAt).getTime()
      return tb - ta
    })
  }

  // ===== PHÂN TRANG =====
  const total = rows.length
  const page = Math.max(1, params?.page ?? 1)
  const totalPages = Math.max(1, Math.ceil(total / PRODUCTS_PAGE_SIZE))
  const paged = rows.slice((page - 1) * PRODUCTS_PAGE_SIZE, page * PRODUCTS_PAGE_SIZE)

  return { rows: paged, total, page, totalPages, canEdit, stats }
}

/* ==========================================================================
 * 11. CHI TIẾT 1 SẢN PHẨM — trang /products/[id] TRƯỚC ĐÂY KHÔNG TỒN TẠI.
 *     Nút "Chi tiết" ở trang cũ trỏ tới /products/p1 → 404.
 * ========================================================================== */
export async function getProductDetail(id: string) {
  const session = await auth()
  if (!session?.user) return null

  const role = (session.user as any).role as string
  const canEdit = PRODUCT_ROLES.includes(role)
  const canRename = RENAME_ROLES.includes(role) // 🆕 NV Kho sửa được TÊN
  const canSeeCost = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"].includes(role)

  const scoped = await getScopedBranchIds()
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const p = await db.product.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      supplier: { select: { id: true, name: true } },
    },
  })
  if (!p) return null

  // Máy còn trong kho — từng chiếc một
  const units = await db.productUnit.findMany({
    where: { productId: id, status: "IN_STOCK", ...branchFilter },
    include: { branch: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  })

  const acc = await db.branchStock.aggregate({
    where: { productId: id, ...branchFilter },
    _sum: { qty: true },
  })

  const soldCount = await db.orderItem.count({
    where: { productId: id, order: { type: "SALE", cancelledAt: null } },
  })

  const now = Date.now()

  return {
    canEdit,
    canRename,
    product: {
      id: p.id,
      sku: p.sku,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: p.category?.name ?? "",
      supplierId: p.supplierId,
      supplierName: p.supplier?.name ?? "",
      hasImei: p.hasImei,
      salePrice: p.salePrice,
      marketPrice: p.marketPrice,
      description: p.description ?? "",
      imageUrl: p.imageUrl ?? "",
      active: p.active,
      createdAt: p.createdAt,
      missing: [
        !p.description?.trim() ? "Mô tả sản phẩm" : null,
        !p.marketPrice ? "Giá thị trường (để so sánh)" : null,
        !p.supplierId ? "Nhà cung cấp" : null,
        !p.imageUrl?.trim() ? "Ảnh sản phẩm" : null,
      ].filter(Boolean) as string[],
    },
    stock: p.hasImei ? units.length : acc._sum.qty ?? 0,
    soldCount,
    units: units.map((u) => ({
      id: u.id,
      imei: u.imei,
        conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng",
        note: u.note ?? "",
      costPrice: canSeeCost ? u.costPrice : 0,
      // 🆕 Lãi tính theo GIÁ RIÊNG của máy (nếu có), không phải giá chung
      salePrice: (u as any).salePrice ?? null,
      effectivePrice: (u as any).salePrice ?? p.salePrice,
      profit: canSeeCost
        ? ((u as any).salePrice ?? p.salePrice) - u.costPrice
        : 0,
      branchName: u.branch.name,
      daysInStock: Math.floor((now - u.createdAt.getTime()) / 86_400_000),
      createdAt: u.createdAt,
    })),
  }
}

/* ==========================================================================
 * 12. SỬA SẢN PHẨM — bổ sung thông tin còn thiếu
 * ========================================================================== */
export async function updateProduct(data: {
  id: string
  name: string
  categoryId: string
  supplierId?: string | null
  salePrice: number
  marketPrice?: number | null
  description?: string
  imageUrl?: string
  /** 🆕 true = đã đọc cảnh báo trùng tên và vẫn muốn lưu */
  force?: boolean
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PRODUCT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền sửa sản phẩm" }
  }

  if (!data.name?.trim()) return { error: "Phải nhập tên sản phẩm" }
  if (!data.categoryId) return { error: "Phải chọn danh mục" }
  if (!data.salePrice || data.salePrice <= 0) {
    return { error: "Giá bán phải lớn hơn 0" }
  }

  try {
    const old = await db.product.findUnique({ where: { id: data.id } })
    if (!old) return { error: "Không tìm thấy sản phẩm" }

    // 🆕 Đổi sang tên mà mã khác đang dùng → hỏi lại trước khi lưu
    if (!data.force && old.name.trim() !== data.name.trim()) {
      const dups = await findSimilarProducts(data.name, data.id)
      if (dups.length > 0) {
        return { duplicateWarning: true, duplicates: dups }
      }
    }

    const p = await db.product.update({
      where: { id: data.id },
      data: {
        name: data.name.trim(),
        categoryId: data.categoryId,
        supplierId: data.supplierId || null,
        salePrice: Math.round(data.salePrice),
        marketPrice: data.marketPrice ? Math.round(data.marketPrice) : null,
        description: data.description?.trim() || null,
        imageUrl: data.imageUrl?.trim() || null,
      },
    })

    // Đổi giá bán là chuyện hệ trọng — ghi rõ trước/sau vào Nhật ký
    const priceChanged = old.salePrice !== p.salePrice
    await logAction({
      action: "UPDATE_PRODUCT",
      targetType: "Product",
      targetId: p.id,
      detail:
        `Sửa sản phẩm ${p.name} (${p.sku})` +
        (priceChanged
          ? ` · GIÁ BÁN: ${old.salePrice.toLocaleString("vi-VN")}đ → ${p.salePrice.toLocaleString("vi-VN")}đ`
          : ""),
    })

    revalidatePath("/products")
    revalidatePath(`/products/${p.id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 13. NGỪNG / MỞ LẠI KINH DOANH
 *
 *     KHÔNG XOÁ sản phẩm. Xoá thì mọi hoá đơn cũ trỏ vào nó sẽ vỡ,
 *     và lịch sử bán hàng mất trắng. Chỉ TẮT đi.
 *
 *     Máy còn trong kho mà tắt → cảnh báo, vì nó sẽ biến mất khỏi POS.
 * ========================================================================== */
export async function toggleProductActive(id: string, active: boolean) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PRODUCT_ROLES.includes(role)) {
    return { error: "Bạn không có quyền ngừng kinh doanh sản phẩm" }
  }

  try {
    const p = await db.product.findUnique({ where: { id } })
    if (!p) return { error: "Không tìm thấy sản phẩm" }

    // Chặn tắt khi còn hàng — tắt là hàng biến mất khỏi POS, bán không được
    if (!active) {
      const stock = p.hasImei
        ? await db.productUnit.count({ where: { productId: id, status: "IN_STOCK" } })
        : (await db.branchStock.aggregate({
            where: { productId: id },
            _sum: { qty: true },
          }))._sum.qty ?? 0

      if (stock > 0) {
        return {
          error: `Còn ${stock} món trong kho. Ngừng kinh doanh bây giờ thì hàng này BIẾN MẤT khỏi màn bán hàng — bán không được nữa. Bán hết hoặc trả NCC trước đã.`,
        }
      }
    }

    await db.product.update({ where: { id }, data: { active } })

    await logAction({
      action: active ? "REACTIVATE_PRODUCT" : "STOP_PRODUCT",
      targetType: "Product",
      targetId: id,
      detail: `${active ? "Mở lại kinh doanh" : "NGỪNG kinh doanh"} ${p.name} (${p.sku})`,
    })

    revalidatePath("/products")
    revalidatePath(`/products/${id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}