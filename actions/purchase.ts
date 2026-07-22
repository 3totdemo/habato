"use server"

import { db } from "@/lib/db"
import { formatDate } from "@/lib/utils"
import { auth } from "@/auth"
import { generateOrderCode, isValidIMEI } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch, getScopedBranchIds } from "@/actions/branch"
import { findSimilarProducts } from "@/actions/product"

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
  /** 🆕 GIÁ BÁN RIÊNG máy này. Trống = dùng giá chung của model.
   *  Máy cũ cùng model khác tình trạng thì giá bán khác nhau. */
  salePrice?: number | null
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
    idType?: "IMEI" | "SERIAL" // 🆕 loại định danh (thiếu = IMEI)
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
    units: {
      imei: string
      condition: string | null
      costPrice: number
      salePrice: number | null
      note: string | null
    }[]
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
        salePrice: number | null
        note: string | null
      }[] = []

      // 🆕 IMEI (điện thoại) hay SERIAL (iPad Wi-Fi/MacBook/Watch)?
      const isSerial = it.idType === "SERIAL"

      for (const u of raw) {
        // IMEI   → chỉ giữ chữ số, phải đủ 15, kiểm checksum Luhn.
        // SERIAL → giữ chữ + số (viết hoa), dài 6–20, KHÔNG kiểm checksum.
        const ident = isSerial
          ? String(u.imei || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
          : String(u.imei || "").replace(/\D/g, "")

        if (isSerial) {
          if (ident.length < 6 || ident.length > 20) continue
        } else {
          if (ident.length !== 15) continue
        }
        if (seen.has(ident)) continue
        seen.add(ident)

        if (!isSerial && !isValidIMEI(ident)) {
          return { error: `IMEI sai checksum: ${ident} (${label})` }
        }

        const cost =
          u.costPrice && u.costPrice > 0 ? Math.round(u.costPrice) : Math.round(it.costPrice)

        if (!cost || cost <= 0) {
          return { error: `Máy ${ident} chưa có giá vốn (${label})` }
        }

        // 🆕 Giá bán riêng — ĐƯỢC PHÉP để trống (nhập sau ở màn Hàng hoá / POS)
        const sell =
          u.salePrice && u.salePrice > 0 ? Math.round(u.salePrice) : null

        units.push({
          imei: ident, // serial cũng lưu vào cột imei (dùng chung)
          condition: u.condition?.trim() || null,
          costPrice: cost,
          salePrice: sell,
          note: u.note?.trim() || null,
        })
      }

      if (units.length === 0) {
        return {
          error: isSerial
            ? `"${label}" chưa nhập Serial hợp lệ (chữ + số, 6–20 ký tự)`
            : `"${label}" chưa nhập IMEI hợp lệ (15 chữ số)`,
        }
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

  /* IMEI ĐÃ TỒN TẠI TRONG HỆ THỐNG
   *
   * 🔴 SỬA 21/07/2026 — TRƯỚC ĐÂY CHẶN CẢ MÁY ĐÃ TRẢ NCC.
   *
   *    Máy trả về nhà cung cấp thì chỉ đổi status sang RETURNED_TO_SUPPLIER,
   *    DÒNG DỮ LIỆU VẪN CÒN. Câu kiểm tra cũ không lọc status nên IMEI đó bị
   *    khoá vĩnh viễn — nhập lại đúng con máy ấy là báo "đã tồn tại", dù kho
   *    thực tế không có nó.
   *
   *    Cách xử đúng: IMEI là số định danh của MỘT CHIẾC MÁY VẬT LÝ. Máy đã trả
   *    mà quay lại thì vẫn là chính nó — nên HỒI SINH dòng cũ về kho thay vì
   *    tạo dòng mới. Lịch sử giữ nguyên trong ghi chú, không mất dấu vết.
   */
  const revivable = new Set<string>()
  if (allImeis.length > 0) {
    const existing = await db.productUnit.findMany({
      where: { imei: { in: allImeis } },
      select: { imei: true, status: true },
    })

    const blocking = existing.filter(
      (e) => e.status !== "RETURNED_TO_SUPPLIER"
    )
    if (blocking.length > 0) {
      return {
        error: `IMEI đã tồn tại trong hệ thống: ${blocking
          .map((e) => e.imei)
          .join(", ")}`,
      }
    }

    // Các IMEI này từng trả NCC → cho nhập lại, sẽ hồi sinh dòng cũ
    for (const e of existing) revivable.add(e.imei)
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
            /* 🔑 Mỗi máy 1 bản ghi RIÊNG: tình trạng riêng, giá vốn riêng,
             *    ghi chú riêng.
             *
             * 🆕 21/07 — MÁY TỪNG TRẢ NCC THÌ HỒI SINH DÒNG CŨ.
             *    IMEI là số của MỘT CHIẾC MÁY VẬT LÝ. Máy đã trả mà quay lại
             *    vẫn là chính nó — tạo dòng mới sẽ đụng ràng buộc @unique và
             *    làm mất lịch sử. Nên cập nhật dòng cũ về kho, gắn phiếu nhập
             *    mới, và giữ nguyên ghi chú cũ để truy được.
             */
            const moi = c.units.filter((u) => !revivable.has(u.imei))
            const hoiSinh = c.units.filter((u) => revivable.has(u.imei))

            if (moi.length > 0) {
              await tx.productUnit.createMany({
                data: moi.map((u) => ({
                  imei: u.imei,
                  productId: c.productId,
                  branchId: data.branchId,
                  costPrice: u.costPrice,
                  salePrice: u.salePrice, // null = dùng giá chung của model
                  condition: u.condition,
                  note: u.note,
                  status: "IN_STOCK" as const,
                  purchaseOrderId: po.id,
                })),
              })
            }

            for (const u of hoiSinh) {
              const cu = await tx.productUnit.findUnique({
                where: { imei: u.imei },
                select: { id: true, note: true },
              })
              if (!cu) continue
              const dauVet = `[Nhập lại ${formatDate(new Date())}] máy từng trả NCC`
              await tx.productUnit.update({
                where: { id: cu.id },
                data: {
                  productId: c.productId,
                  branchId: data.branchId,
                  costPrice: u.costPrice ?? 0,
                  salePrice: u.salePrice,
                  condition: u.condition,
                  note: [cu.note, u.note, dauVet].filter(Boolean).join(" · "),
                  status: "IN_STOCK" as const,
                  purchaseOrderId: po.id,
                  soldDate: null,
                },
              })
            }

            // 🆕 Model tạo mới thường có salePrice = 0 (chưa đặt giá).
            //    Nếu người nhập đã ghi giá bán cho máy đầu tiên thì lấy luôn
            //    làm giá niêm yết chung — tránh trang Hàng hoá hiện "0 đ".
            const firstSell = c.units.find((u) => u.salePrice && u.salePrice > 0)
            if (firstSell?.salePrice) {
              const prod = await tx.product.findUnique({
                where: { id: c.productId },
                select: { salePrice: true },
              })
              if (prod && prod.salePrice <= 0) {
                await tx.product.update({
                  where: { id: c.productId },
                  data: { salePrice: firstSell.salePrice },
                })
              }
            }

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
  idType?: "IMEI" | "SERIAL" // 🆕
  /** 🆕 KHÔNG bắt buộc. Bỏ trống = 0 = chưa đặt giá, nhập sau khi nhập hàng.
   *  Lô máy cũ về, mỗi máy một giá — ép đặt giá lúc tạo model là vô nghĩa. */
  salePrice?: number
  supplierId?: string | null
  /** 🆕 true = đã đọc cảnh báo trùng tên và vẫn muốn tạo mã mới */
  force?: boolean
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_ROLES.includes(role)) {
    return { error: "Bạn không có quyền tạo sản phẩm" }
  }
  if (!data.name?.trim()) return { error: "Phải nhập tên sản phẩm" }
  if (!data.categoryId) return { error: "Phải chọn danh mục" }
  // 🆕 Giá bán để trống → lưu 0, nghĩa là "chưa đặt giá".
  //    Giá thật sẽ điền ở từng máy trong phiếu nhập, hoặc sửa sau ở Hàng hoá.
  const sale = data.salePrice && data.salePrice > 0 ? Math.round(data.salePrice) : 0

  // 🆕 CHẶN TRÙNG TÊN — đây chính là cửa đẻ ra 24 nhóm trùng.
  //    Để trống ô SKU thì hệ thống tự sinh mã bằng thời gian, nên bấm 2 lần
  //    cùng một tên là ra 2 mã khác nhau mà không ai bị chặn.
  if (!data.force) {
    const dups = await findSimilarProducts(data.name)
    if (dups.length > 0) {
      return { duplicateWarning: true, duplicates: dups }
    }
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
        // phụ kiện (hasImei=false) → để IMEI cho hợp lệ, không dùng tới
        idType: data.hasImei ? (data.idType || "IMEI") : "IMEI",
        salePrice: sale,
        active: true,
      },
      select: {
        id: true,
        name: true,
        sku: true,
        hasImei: true,
        idType: true, // 🆕 để client biết luật nhập
        salePrice: true,
      },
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
  branchId?: string // 🆕 lọc theo 1 chi nhánh; bỏ trống = mọi CN được phép
  from?: string
  to?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  // 🆕 Lọc chi nhánh: có branchId (và được phép) → đúng CN đó; bỏ trống → mọi CN được phép
  let branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}
  if (params?.branchId && (scoped === null || scoped.includes(params.branchId))) {
    branchFilter = { branchId: params.branchId }
  }

  const dateFilter: any =
    params?.from || params?.to
      ? {
          createdAt: {
            ...(params.from ? { gte: new Date(params.from + "T00:00:00") } : {}),
            ...(params.to ? { lte: new Date(params.to + "T23:59:59") } : {}),
          },
        }
      : {}

  const list = await db.purchaseOrder.findMany({
    where: {
      ...branchFilter,
      ...dateFilter,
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
      // 🆕 Sổ điều chỉnh — cộng vào công nợ để số cuối cùng đúng thực tế
      adjustments: { select: { amount: true } },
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

    /* 🆕 CỘNG SỔ ĐIỀU CHỈNH.
     * Đối chiếu với NCC luôn có sai lệch (quên nhập lô hàng, chiết khấu cuối
     * tháng, bù hàng lỗi...). Điều chỉnh ghi thành dòng sổ riêng chứ không sửa
     * đè lên số gốc — nhìn lại vẫn biết con số đến từ đâu. */
    const totalAdjust = (s as any).adjustments.reduce(
      (a: number, x: any) => a + x.amount,
      0
    )
    const totalDebt = totalPurchased - totalPaid + totalAdjust

    return {
      id: s.id,
      name: s.name,
      phone: s.phone ?? "",
      address: s.address ?? "",
      paymentTermDays: s.paymentTermDays,
      purchaseCount: s.purchases.length,
      totalAdjust, // 🆕 để giao diện hiện riêng khi khác 0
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
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ danh sách nhà cung cấp.
  const _s = await auth()
  if (!_s?.user) return [] as any

  return await db.supplier.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, phone: true, paymentTermDays: true },
  })
}
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/purchase.ts  ⬇️⬇️⬇️
 *
 * VÌ SAO CẦN:
 *   Màn Nhập hàng chỉ liệt kê phiếu. Mã phiếu NK-... là CHỮ CHẾT, bấm không
 *   được. Không xem được hôm đó nhập máy gì, giá bao nhiêu. Nhập sai thì
 *   KHÔNG SỬA ĐƯỢC, KHÔNG XOÁ ĐƯỢC — sai là chịu.
 *
 *   Hàm getPurchaseDetail() ĐÃ CÓ SẴN nhưng chưa trang nào gọi tới.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * 🔴 CHỖ NGUY HIỂM NHẤT — XOÁ PHIẾU ĐÃ TRẢ TIỀN
 *
 *   Công nợ NCC = Σ(totalAmount) − Σ(paidAmount)
 *
 *   Xoá phiếu 10tr đã trả 10tr → cả hai vế cùng mất → công nợ KHÔNG đổi.
 *   Nhưng tiền THẬT đã ra khỏi két. Nó bốc hơi khỏi sổ sách, không dấu vết.
 *
 *   → CHẶN CỨNG: đã trả tiền thì KHÔNG cho xoá phiếu.
 *     Muốn huỷ thì dùng TRẢ HÀNG NCC — công nợ giảm đúng cách, có dấu vết,
 *     và nếu đã trả đủ thì công nợ thành ÂM (NCC nợ ngược lại shop).
 * ========================================================================== */

/** Vai được sửa / xoá phiếu nhập — đụng vào TIỀN nên chặt hơn nhập hàng */
const PURCHASE_EDIT_ROLES = ["OWNER", "ADMIN", "MANAGER"]

/* ==========================================================================
 * 8. SỬA 1 MÁY TRONG PHIẾU — tình trạng · ghi chú · GIÁ VỐN
 *    (Đây là 90% nhu cầu thật: gõ nhầm giá, ghi nhầm tình trạng)
 * ========================================================================== */
export async function updatePurchaseUnit(data: {
  unitId: string
  condition?: string | null
  note?: string | null
  costPrice?: number | null
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_EDIT_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Quản lý được sửa phiếu nhập" }
  }

  try {
    const result = await db.$transaction(async (tx) => {
      const u = await tx.productUnit.findUnique({
        where: { id: data.unitId },
        include: {
          product: { select: { name: true } },
          purchaseOrder: { select: { id: true, code: true, totalAmount: true, paidAmount: true } },
        },
      })
      if (!u) throw new Error("Không tìm thấy máy")

      if (u.status !== "IN_STOCK") {
        throw new Error(
          `Máy ${u.imei} không còn trong kho (đã bán / đã trả NCC / đang bảo hành) — không sửa được nữa.`
        )
      }

      const newCost =
        data.costPrice && data.costPrice > 0 ? Math.round(data.costPrice) : u.costPrice
      const delta = newCost - u.costPrice

      await tx.productUnit.update({
        where: { id: u.id },
        data: {
          condition: data.condition?.trim() || null,
          note: data.note?.trim() || null,
          costPrice: newCost,
        },
      })

      // 🔑 Đổi giá vốn → tổng phiếu đổi → CÔNG NỢ NCC tự đổi theo
      if (delta !== 0 && u.purchaseOrder) {
        const newTotal = Math.max(0, u.purchaseOrder.totalAmount + delta)
        await tx.purchaseOrder.update({
          where: { id: u.purchaseOrder.id },
          data: { totalAmount: newTotal },
        })
        return {
          imei: u.imei,
          name: u.product.name,
          oldCost: u.costPrice,
          newCost,
          poCode: u.purchaseOrder.code,
          debtBefore: u.purchaseOrder.totalAmount - u.purchaseOrder.paidAmount,
          debtAfter: newTotal - u.purchaseOrder.paidAmount,
        }
      }

      return {
        imei: u.imei,
        name: u.product.name,
        oldCost: u.costPrice,
        newCost,
        poCode: u.purchaseOrder?.code ?? "",
        debtBefore: 0,
        debtAfter: 0,
      }
    })

    await logAction({
      action: "UPDATE_PURCHASE_UNIT",
      targetType: "ProductUnit",
      targetId: data.unitId,
      detail:
        `Sửa máy ${result.imei} (${result.name}) trong phiếu ${result.poCode}` +
        (result.oldCost !== result.newCost
          ? ` · GIÁ VỐN ${result.oldCost.toLocaleString("vi-VN")}đ → ${result.newCost.toLocaleString(
              "vi-VN"
            )}đ · công nợ ${result.debtBefore.toLocaleString(
              "vi-VN"
            )}đ → ${result.debtAfter.toLocaleString("vi-VN")}đ`
          : ""),
    })

    revalidatePath("/purchases")
    revalidatePath("/suppliers")
    revalidatePath("/inventory")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 9. XOÁ 1 MÁY KHỎI PHIẾU — gõ nhầm IMEI, nhập thừa máy
 * ========================================================================== */
export async function removeUnitFromPurchase(unitId: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_EDIT_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Quản lý được xoá máy khỏi phiếu" }
  }

  try {
    const info = await db.$transaction(async (tx) => {
      const u = await tx.productUnit.findUnique({
        where: { id: unitId },
        include: {
          product: { select: { name: true } },
          purchaseOrder: {
            select: { id: true, code: true, totalAmount: true, paidAmount: true },
          },
        },
      })
      if (!u) throw new Error("Không tìm thấy máy")
      if (!u.purchaseOrder) throw new Error("Máy này không thuộc phiếu nhập nào")

      if (u.status !== "IN_STOCK") {
        throw new Error(
          `Máy ${u.imei} đã rời kho (bán / trả NCC / bảo hành) — không xoá khỏi phiếu được. ` +
            `Xoá đi là mất dấu vết một cái máy đã tồn tại thật.`
        )
      }

      const po = u.purchaseOrder
      const newTotal = Math.max(0, po.totalAmount - u.costPrice)

      // Không cho tổng phiếu thấp hơn số đã trả — sẽ thành "trả thừa" vô lý
      if (newTotal < po.paidAmount) {
        throw new Error(
          `Xoá máy này làm tổng phiếu (${newTotal.toLocaleString(
            "vi-VN"
          )}đ) THẤP HƠN số đã trả NCC (${po.paidAmount.toLocaleString("vi-VN")}đ). ` +
            `Hãy dùng "Trả hàng NCC" thay vì xoá.`
        )
      }

      await tx.stockMovement.deleteMany({ where: { unitId: u.id } })
      await tx.productUnit.delete({ where: { id: u.id } })

      const item = await tx.purchaseItem.findFirst({
        where: { purchaseOrderId: po.id, productId: u.productId },
      })
      if (item && item.qty > 1) {
        await tx.purchaseItem.update({ where: { id: item.id }, data: { qty: { decrement: 1 } } })
      } else if (item) {
        await tx.purchaseItem.delete({ where: { id: item.id } })
      }

      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: { totalAmount: newTotal },
      })

      return {
        imei: u.imei,
        name: u.product.name,
        cost: u.costPrice,
        poId: po.id,
        poCode: po.code,
        debtBefore: po.totalAmount - po.paidAmount,
        debtAfter: newTotal - po.paidAmount,
      }
    })

    await logAction({
      action: "REMOVE_PURCHASE_UNIT",
      targetType: "PurchaseOrder",
      targetId: info.poId,
      detail:
        `XOÁ máy ${info.imei} (${info.name}) khỏi phiếu ${info.poCode} · ` +
        `-${info.cost.toLocaleString("vi-VN")}đ · công nợ ${info.debtBefore.toLocaleString(
          "vi-VN"
        )}đ → ${info.debtAfter.toLocaleString("vi-VN")}đ`,
    })

    revalidatePath("/purchases")
    revalidatePath("/suppliers")
    revalidatePath("/inventory")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 10. SỬA THÔNG TIN PHIẾU — hạn trả · ghi chú · NCC
 * ========================================================================== */
export async function updatePurchaseHeader(data: {
  id: string
  supplierId?: string | null
  dueDate?: string | null
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_EDIT_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Quản lý được sửa phiếu nhập" }
  }

  try {
    const old = await db.purchaseOrder.findUnique({
      where: { id: data.id },
      include: { supplier: { select: { name: true } } },
    })
    if (!old) return { error: "Không tìm thấy phiếu nhập" }

    // Đổi NCC = chuyển công nợ từ người này sang người khác. Chỉ cho khi CHƯA TRẢ.
    const changingSupplier =
      data.supplierId !== undefined && (data.supplierId || null) !== old.supplierId

    if (changingSupplier && old.paidAmount > 0) {
      return {
        error: `Phiếu này đã trả ${old.paidAmount.toLocaleString(
          "vi-VN"
        )}đ cho "${old.supplier?.name ?? "—"}". Đổi NCC bây giờ sẽ chuyển khoản nợ sang người khác trong khi tiền đã trả cho người cũ. Không cho phép.`,
      }
    }

    const po = await db.purchaseOrder.update({
      where: { id: data.id },
      data: {
        ...(data.supplierId !== undefined ? { supplierId: data.supplierId || null } : {}),
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        note: data.note?.trim() || null,
      },
      include: { supplier: { select: { name: true } } },
    })

    await logAction({
      action: "UPDATE_PURCHASE",
      targetType: "PurchaseOrder",
      targetId: po.id,
      detail:
        `Sửa phiếu ${po.code}` +
        (changingSupplier
          ? ` · ĐỔI NCC: "${old.supplier?.name ?? "Hàng lẻ"}" → "${po.supplier?.name ?? "Hàng lẻ"}"`
          : ""),
    })

    revalidatePath("/purchases")
    revalidatePath(`/purchases/${po.id}`)
    revalidatePath("/suppliers")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 11. 🔴 XOÁ CẢ PHIẾU NHẬP
 *
 *     CHỈ CHO KHI:
 *       • CHƯA TRẢ ĐỒNG NÀO cho NCC  (paidAmount = 0)
 *       • MỌI MÁY còn nguyên trong kho (chưa bán, chưa trả NCC, chưa bảo hành)
 *
 *     Đã trả tiền mà xoá phiếu → khoản nhập biến mất, khoản trả cũng biến mất,
 *     nhưng TIỀN THẬT đã ra khỏi két. Nó bốc hơi khỏi sổ sách. Không cho phép.
 * ========================================================================== */
export async function deletePurchase(id: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!PURCHASE_EDIT_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop, Quản trị hoặc Quản lý được xoá phiếu nhập" }
  }

  try {
    const info = await db.$transaction(
      async (tx) => {
        const po = await tx.purchaseOrder.findUnique({
          where: { id },
          include: {
            supplier: { select: { name: true } },
            units: { select: { id: true, imei: true, status: true, productId: true } },
            items: {
              include: { product: { select: { hasImei: true, name: true } } },
            },
            payments: { select: { id: true, code: true, amount: true } },
          },
        })
        if (!po) throw new Error("Không tìm thấy phiếu nhập")

        // 🔒 CHẶN 1 — đã trả tiền
        if (po.paidAmount > 0 || po.payments.length > 0) {
          throw new Error(
            `Phiếu ${po.code} ĐÃ TRẢ ${po.paidAmount.toLocaleString("vi-VN")}đ cho NCC. ` +
              `Xoá phiếu bây giờ thì số tiền đó BIẾN MẤT KHỎI SỔ SÁCH — trong khi tiền đã thật sự ra khỏi két. ` +
              `Hãy dùng "Trả hàng NCC" để trả máy về và giảm công nợ đúng cách.`
          )
        }

        // 🔒 CHẶN 2 — có máy đã rời kho
        const moved = po.units.filter((u) => u.status !== "IN_STOCK")
        if (moved.length > 0) {
          throw new Error(
            `Phiếu ${po.code} có ${moved.length} máy đã rời kho (${moved
              .slice(0, 3)
              .map((u) => u.imei)
              .join(", ")}${moved.length > 3 ? "..." : ""}). ` +
              `Xoá phiếu là xoá luôn hồ sơ những máy đó — hoá đơn bán cho khách sẽ trỏ vào hư không. ` +
              `Không thể xoá.`
          )
        }

        // ===== Hoàn kho phụ kiện (hàng không IMEI) =====
        for (const it of po.items) {
          if (!it.product.hasImei) {
            await tx.branchStock.updateMany({
              where: { productId: it.productId, branchId: po.branchId },
              data: { qty: { decrement: it.qty } },
            })
            await tx.product.update({
              where: { id: it.productId },
              data: { stockQty: { decrement: it.qty } },
            })
          }
        }

        // ===== Xoá sạch dấu vết =====
        const unitIds = po.units.map((u) => u.id)
        if (unitIds.length > 0) {
          await tx.stockMovement.deleteMany({ where: { unitId: { in: unitIds } } })
          await tx.productUnit.deleteMany({ where: { id: { in: unitIds } } })
        }
        await tx.stockMovement.deleteMany({ where: { refId: po.id } })
        // PurchaseItem có onDelete: Cascade → tự xoá theo phiếu
        await tx.purchaseOrder.delete({ where: { id: po.id } })

        return {
          code: po.code,
          supplierName: po.supplier?.name ?? "Hàng lẻ",
          totalAmount: po.totalAmount,
          unitCount: po.units.length,
          imeis: po.units.map((u) => u.imei),
        }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    await logAction({
      action: "DELETE_PURCHASE",
      targetType: "PurchaseOrder",
      targetId: id,
      detail:
        `XOÁ PHIẾU NHẬP ${info.code} · NCC ${info.supplierName} · ` +
        `${info.totalAmount.toLocaleString("vi-VN")}đ · ${info.unitCount} máy · ` +
        `IMEI: ${info.imeis.slice(0, 10).join(", ")}${info.imeis.length > 10 ? "..." : ""}`,
    })

    revalidatePath("/purchases")
    revalidatePath("/suppliers")
    revalidatePath("/inventory")
    revalidatePath("/products")
    return { success: true, code: info.code }
  } catch (e: any) {
    return { error: e.message }
  }
}
/* ==========================================================================
 * 🆕 HUỶ MÁY NHẬP NHẦM  —  21/07/2026
 * ==========================================================================
 *
 * VÌ SAO CẦN:
 *   Nhân viên nhập sai IMEI hoặc chọn nhầm tên model. Trước đây không có
 *   cách sửa, nên họ dùng tạm chức năng "Trả hàng về NCC" để gỡ máy khỏi kho.
 *
 *   NHƯNG "Trả NCC" TRỪ THẲNG VÀO CÔNG NỢ NHÀ CUNG CẤP — hệ thống tưởng shop
 *   đã trả hàng thật nên giảm số tiền phải trả. Sửa một lỗi gõ phím mà làm
 *   sai sổ công nợ. Càng dùng nhiều càng lệch, đến lúc đối chiếu với NCC thì
 *   không khớp mà chẳng ai biết vì sao.
 *
 * HÀM NÀY LÀ ĐƯỜNG ĐÚNG:
 *   • XOÁ HẲN dòng máy — IMEI được giải phóng, nhập lại ngay được
 *   • GIỮ NGUYÊN công nợ NCC (vì hàng vẫn ở đó, chỉ là ghi sai)
 *   • Trừ đúng số lượng ở dòng chi tiết phiếu nhập
 *   • Ghi Nhật ký đầy đủ
 *
 * CHỈ HUỶ ĐƯỢC KHI: máy còn IN_STOCK. Đã bán, đang bảo hành, đã giữ cho
 * khách đặt cọc thì chặn — vì lúc đó nó đã dính vào giao dịch khác.
 * ========================================================================== */
export async function voidPurchaseUnit(data: {
  unitId: string
  reason: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  // Sửa sai khi nhập → cùng nhóm quyền với nhập hàng, nhưng chặt hơn một bậc
  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
    return { error: "Chỉ Quản lý trở lên được huỷ máy nhập nhầm" }
  }
  if (!data.reason?.trim()) {
    return { error: "Bắt buộc ghi lý do huỷ (VD: gõ nhầm IMEI)" }
  }

  try {
    const u = await db.productUnit.findUnique({
      where: { id: data.unitId },
      include: {
        product: { select: { name: true } },
        purchaseOrder: { select: { id: true, code: true } },
      },
    })
    if (!u) return { error: "Không tìm thấy máy" }

    if (u.status !== "IN_STOCK") {
      return {
        error:
          `Máy này không còn ở trạng thái "Trong kho" (đang: ${u.status}). ` +
          "Chỉ huỷ được máy chưa phát sinh giao dịch nào.",
      }
    }

    // Đang giữ cho khách đặt cọc thì không được xoá
    const held = await db.reservation.findFirst({
      where: { unitId: u.id, status: { in: ["CONSULTING", "DEPOSITED", "READY"] } },
      select: { code: true },
    })
    if (held) {
      return { error: `Máy đang giữ cho đơn đặt ${held.code} — gỡ đơn đó trước.` }
    }

    await db.$transaction(async (tx) => {
      // Trừ số lượng ở dòng chi tiết phiếu nhập (nếu còn)
      if (u.purchaseOrderId) {
        const item = await tx.purchaseItem.findFirst({
          where: { purchaseOrderId: u.purchaseOrderId, productId: u.productId },
          select: { id: true, qty: true },
        })
        if (item && item.qty > 0) {
          await tx.purchaseItem.update({
            where: { id: item.id },
            data: { qty: { decrement: 1 } },
          })
        }

        /* ⚠️ CỐ Ý KHÔNG ĐỘNG VÀO totalAmount CỦA PHIẾU NHẬP.
         * Đây là điểm khác cốt lõi so với "Trả NCC": hàng vẫn nằm ở shop,
         * shop vẫn nợ NCC đúng số đó — chỉ là ghi sai IMEI/tên máy. Trừ công
         * nợ ở đây là làm sai sổ. Nhập lại đúng thì số lượng tự khớp lại. */
        const stamp = `[Huỷ máy nhập nhầm ${formatDate(new Date())}] IMEI ${u.imei} · ${data.reason.trim()}`
        const po = await tx.purchaseOrder.findUnique({
          where: { id: u.purchaseOrderId },
          select: { note: true },
        })
        await tx.purchaseOrder.update({
          where: { id: u.purchaseOrderId },
          data: { note: po?.note ? `${po.note}\n${stamp}` : stamp },
        })
      }

      // Trừ tồn tổng của model
      await tx.product.update({
        where: { id: u.productId },
        data: { stockQty: { decrement: 1 } },
      })

      // Ghi lịch sử kho TRƯỚC khi xoá — để sau này còn truy được
      await tx.stockMovement.create({
        data: {
          type: "ADJUST",
          productId: u.productId,
          unitId: null,
          qty: -1,
          branchId: u.branchId,
          // StockMovement KHÔNG có cột userId — người thực hiện nằm ở Nhật ký
          // (logAction bên dưới). Bộ kiểm tra Prisma đã bắt được chỗ này.
          note: `Huỷ máy nhập nhầm · IMEI ${u.imei} · ${u.product.name} · ${data.reason.trim()}`,
          refId: u.purchaseOrderId ?? null,
        },
      })

      // XOÁ HẲN — để IMEI được giải phóng, nhập lại ngay được
      await tx.productUnit.delete({ where: { id: u.id } })
    })

    await logAction({
      action: "VOID_PURCHASE_UNIT",
      targetType: "ProductUnit",
      targetId: data.unitId,
      branchId: u.branchId,
      detail:
        `Huỷ máy nhập nhầm · IMEI ${u.imei} · ${u.product.name} · ` +
        `phiếu ${u.purchaseOrder?.code ?? "—"} · giá vốn ${u.costPrice.toLocaleString("vi-VN")}đ · ` +
        `lý do: ${data.reason.trim()} · CÔNG NỢ NCC GIỮ NGUYÊN`,
    })

    revalidatePath("/inventory")
    revalidatePath("/products")
    revalidatePath("/purchases")
    return { success: true, imei: u.imei }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 🆕 GỢI Ý GIÁ VỐN TỪ LẦN NHẬP TRƯỚC  —  21/07/2026
 * ==========================================================================
 *
 * VÌ SAO CẦN:
 *   Phụ kiện nhập đi nhập lại hàng chục lần, giá gần như không đổi (ốp 10k,
 *   cường lực 25k...). Bắt nhân viên nhớ giá từng mã là không thực tế — nhớ
 *   sai thì lãi tính sai, mà không ai phát hiện vì con số vẫn "trông hợp lý".
 *
 * TRẢ VỀ:
 *   • Giá lần nhập GẦN NHẤT — dùng để điền sẵn
 *   • 3 lần gần nhất kèm ngày — để nhìn ra giá có đang trôi không
 *   • Cảnh báo khi giá lần này lệch nhiều so với trung bình
 * ========================================================================== */
export async function getLastPurchasePrice(productId: string) {
  const session = await auth()
  if (!session?.user) return null
  if (!productId) return null

  const rows = await db.purchaseItem.findMany({
    where: { productId, costPrice: { gt: 0 } },
    select: {
      costPrice: true,
      qty: true,
      purchaseOrder: {
        select: {
          code: true,
          createdAt: true,
          supplier: { select: { name: true } },
        },
      },
    },
    orderBy: { purchaseOrder: { createdAt: "desc" } },
    take: 5,
  })

  if (rows.length === 0) return { found: false as const }

  const lich = rows.map((r) => ({
    costPrice: r.costPrice,
    qty: r.qty,
    at: r.purchaseOrder?.createdAt ?? null,
    code: r.purchaseOrder?.code ?? "",
    supplier: r.purchaseOrder?.supplier?.name ?? "Hàng lẻ",
  }))

  const trungBinh = Math.round(
    lich.reduce((s, x) => s + x.costPrice, 0) / lich.length
  )

  return {
    found: true as const,
    /** Giá lần gần nhất — dùng để điền sẵn */
    lastPrice: lich[0].costPrice,
    lastAt: lich[0].at,
    lastSupplier: lich[0].supplier,
    /** Trung bình vài lần gần đây — để so xem có trôi giá không */
    avgPrice: trungBinh,
    history: lich.slice(0, 3),
    totalTimes: rows.length,
  }
}

/* ==========================================================================
 * 🆕 ĐIỀU CHỈNH CÔNG NỢ NHÀ CUNG CẤP  —  21/07/2026
 * ==========================================================================
 *
 * Thực tế đối chiếu với NCC luôn có sai lệch: quên nhập một lô, NCC cho chiết
 * khấu cuối tháng, bù hàng lỗi, làm tròn tiền vận chuyển…
 *
 * 🔴 KHÔNG CHO SỬA ĐÈ LÊN CON SỐ.
 *    Công nợ là tiền. Sửa đè thì tháng sau nhìn lại không ai biết đã chỉnh gì,
 *    ai chỉnh, vì sao — và khi hai bên đối chiếu lệch nhau thì không lần ra.
 *    Mỗi lần chỉnh ghi MỘT DÒNG SỔ, không sửa không xoá.
 *
 * QUY ƯỚC DẤU:
 *    amount > 0  →  shop NỢ THÊM  (quên nhập một lô hàng)
 *    amount < 0  →  GIẢM NỢ       (NCC chiết khấu, bù hàng lỗi)
 * ========================================================================== */
export async function adjustSupplierDebt(data: {
  supplierId: string
  /** Dương = nợ thêm · Âm = giảm nợ */
  amount: number
  reason: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  // Chỉnh tiền → chỉ Chủ shop, Quản trị, Kế toán
  if (!["OWNER", "ADMIN", "ACCOUNTING"].includes(role)) {
    return { error: "Chỉ Chủ shop / Quản trị / Kế toán được điều chỉnh công nợ" }
  }
  if (!data.reason?.trim()) {
    return { error: "Bắt buộc ghi lý do điều chỉnh" }
  }
  const amount = Math.round(data.amount)
  if (!amount) return { error: "Số tiền điều chỉnh phải khác 0" }

  try {
    const sup = await db.supplier.findUnique({
      where: { id: data.supplierId },
      select: { id: true, name: true },
    })
    if (!sup) return { error: "Không tìm thấy nhà cung cấp" }

    await db.supplierAdjustment.create({
      data: {
        supplierId: sup.id,
        amount,
        reason: data.reason.trim(),
        staffId: (session.user as any).id,
      },
    })

    await logAction({
      action: "ADJUST_SUPPLIER_DEBT",
      targetType: "Supplier",
      targetId: sup.id,
      detail:
        `Điều chỉnh công nợ ${sup.name} · ` +
        `${amount > 0 ? "NỢ THÊM" : "GIẢM NỢ"} ${Math.abs(amount).toLocaleString("vi-VN")}đ · ` +
        `lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/suppliers")
    revalidatePath("/reports")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/** Lịch sử điều chỉnh của một nhà cung cấp — để đối chiếu khi cần */
export async function getSupplierAdjustments(supplierId: string) {
  const session = await auth()
  if (!session?.user) return []

  const rows = await db.supplierAdjustment.findMany({
    where: { supplierId },
    include: { staff: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  })
  return rows.map((r: any) => ({
    id: r.id,
    amount: r.amount,
    reason: r.reason,
    staffName: r.staff?.name ?? "—",
    createdAt: r.createdAt,
  }))
}
