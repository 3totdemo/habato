"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch, getScopedBranchIds } from "@/actions/branch"

/**
 * ==========================================================================
 * GIAI ĐOẠN 2 — TRẢ HÀNG & ĐỔI MÁY
 * ==========================================================================
 *
 * NGUYÊN TẮC NGHIỆP VỤ (đã duyệt):
 *  - Không giới hạn thời hạn trả
 *  - Máy trả về CHI NHÁNH CỦA NHÂN VIÊN ĐANG LÀM (không phải CN bán gốc)
 *  - Nhân viên chọn tình trạng máy: OK / RESELL / BROKEN
 *  - Tiền hoàn mặc định = giá đã bán, sửa xuống được (trừ phí hao mòn)
 *  - SALES được làm trực tiếp
 *  - Trả hàng = tạo 1 đơn RETURN riêng (KHÔNG xoá đơn SALE gốc)
 *  - Đổi máy = 1 đơn RETURN + 1 đơn SALE mới, chênh lệch có thể âm (shop hoàn tiền)
 *
 * 🔄 CẬP NHẬT 12/07/2026 — bỏ phân hạng A/B/C
 *  Máy trả về KHÔNG bị hạ hạng nữa (không còn hạng). Thay vào đó:
 *  ⚠️ GIỮ NGUYÊN tình trạng gốc, GHÉP THÊM dấu vết trả hàng lên trước.
 *     VD: "Máy đẹp 99%, zin all"  →  "Đã qua tay khách (đổi trả) · Máy đẹp 99%, zin all"
 *  Tuyệt đối KHÔNG ghi đè — mất tình trạng gốc là mất căn cứ định giá bán lại.
 */

const RETURN_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES"]

/** Tình trạng máy trả — nhân viên chọn */
export type ReturnCondition = "OK" | "RESELL" | "BROKEN"

/**
 * Map tình trạng → trạng thái máy + dấu vết ghép vào condition
 *   OK     : Không vấn đề gì  → IN_STOCK, KHÔNG đụng vào condition
 *   RESELL : Bán lại (lướt)   → IN_STOCK, ghép "Đã qua tay khách (đổi trả)"
 *   BROKEN : Máy lỗi          → DAMAGED, ghép "MÁY LỖI — khách trả về"
 */
function mapCondition(cond: ReturnCondition) {
  if (cond === "BROKEN") {
    return {
      status: "DAMAGED" as const,
      prefix: "MÁY LỖI — khách trả về",
      label: "Máy lỗi",
    }
  }
  if (cond === "RESELL") {
    return {
      status: "IN_STOCK" as const,
      prefix: "Đã qua tay khách (đổi trả)",
      label: "Bán lại (máy lướt)",
    }
  }
  return {
    status: "IN_STOCK" as const,
    prefix: null, // OK → giữ nguyên tình trạng, không thêm gì
    label: "Không vấn đề gì",
  }
}

/** Ghép dấu vết vào tình trạng cũ — KHÔNG ghi đè, KHÔNG lặp lại nếu đã có */
function mergeCondition(oldCond: string | null, prefix: string | null) {
  if (!prefix) return undefined // undefined = không update field này
  const old = oldCond?.trim()
  if (!old) return prefix
  if (old.startsWith(prefix)) return old // đã ghép rồi (trả đi trả lại) → khỏi nhân đôi
  return `${prefix} · ${old}`
}

/** Nhãn hiển thị: chữ tự do trước, A/B/C chỉ là dự phòng cho máy cũ */
function displayCondition(condition: string | null, grade: string) {
  return condition?.trim() || `Loại ${grade}`
}

/* ==========================================================================
 * 1. TRA ĐƠN GỐC ĐỂ TRẢ HÀNG
 * ========================================================================== */
/**
 * Tra theo mã đơn (HD...) hoặc IMEI
 * Trả về các món CÒN CÓ THỂ TRẢ (chưa trả trước đó)
 */
export async function findOrderForReturn(keyword: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const q = keyword.trim()
  if (q.length < 3) return { error: "Nhập mã đơn hoặc IMEI" }

  const digits = q.replace(/\D/g, "")

  const order = await db.order.findFirst({
    where: {
      type: "SALE",
      OR: [
        { code: { equals: q, mode: "insensitive" } },
        ...(digits.length === 15
          ? [{ items: { some: { unit: { imei: digits } } } }]
          : []),
      ],
    },
    include: {
      customer: true,
      branch: { select: { id: true, name: true } },
      staff: { select: { name: true } },
      items: {
        include: {
          product: { select: { id: true, name: true, sku: true, hasImei: true } },
          unit: {
            select: {
              id: true,
              imei: true,
              status: true,
              qualityGrade: true,
              condition: true, // 🆕
              note: true, // 🆕
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  })

  if (!order) return { error: "Không tìm thấy đơn bán nào khớp mã / IMEI này" }

  // Các món ĐÃ trả trước đó (từ các đơn RETURN trỏ về đơn này)
  const previousReturns = await db.order.findMany({
    where: { type: "RETURN", refOrderId: order.id },
    include: { items: { select: { productId: true, unitId: true, qty: true } } },
  })

  const returnedUnitIds: string[] = []
  const returnedQty: any = {}
  for (const r of previousReturns) {
    for (const it of r.items) {
      if (it.unitId) returnedUnitIds.push(it.unitId)
      else {
        returnedQty[it.productId] = (returnedQty[it.productId] || 0) + it.qty
      }
    }
  }

  // Món còn có thể trả
  const returnable = order.items.map((it) => {
    if (it.unitId) {
      // Hàng IMEI: chưa trả + máy phải đang SOLD
      const alreadyReturned = returnedUnitIds.includes(it.unitId)
      const canReturn = !alreadyReturned && it.unit?.status === "SOLD"
      return {
        orderItemId: it.id,
        productId: it.productId,
        productName: it.product.name,
        sku: it.product.sku,
        hasImei: true,
        unitId: it.unitId,
        imei: it.unit?.imei ?? "",
        qualityGrade: it.unit?.qualityGrade ?? "A",
        condition: it.unit?.condition ?? null, // 🆕
        conditionLabel: displayCondition(
          it.unit?.condition ?? null,
          it.unit?.qualityGrade ?? "A"
        ), // 🆕 nhân viên đối chiếu máy khách mang tới với tình trạng lúc bán
        soldPrice: it.price,
        qty: 1,
        maxQty: 1,
        canReturn,
        reason: alreadyReturned
          ? "Máy này đã được trả trước đó"
          : it.unit?.status !== "SOLD"
          ? `Máy đang ở trạng thái ${it.unit?.status}`
          : "",
      }
    }

    // Phụ kiện: còn lại bao nhiêu cái chưa trả
    const done = returnedQty[it.productId] || 0
    const left = it.qty - done
    return {
      orderItemId: it.id,
      productId: it.productId,
      productName: it.product.name,
      sku: it.product.sku,
      hasImei: false,
      unitId: null,
      imei: "",
      qualityGrade: "A",
      condition: null, // 🆕
      conditionLabel: "", // 🆕 phụ kiện không có tình trạng máy
      soldPrice: it.price,
      qty: it.qty,
      maxQty: left,
      canReturn: left > 0,
      reason: left <= 0 ? "Đã trả hết" : "",
    }
  })

  return {
    success: true,
    order: {
      id: order.id,
      code: order.code,
      createdAt: order.createdAt,
      total: order.total,
      branchName: order.branch.name,
      staffName: order.staff?.name ?? "—",
      customerId: order.customerId,
      customerName: order.customer?.name ?? "Khách lẻ",
      customerPhone: order.customer?.phone ?? "",
      items: returnable,
    },
  }
}

/* ==========================================================================
 * 2. TẠO ĐƠN TRẢ HÀNG
 * ========================================================================== */
export async function createReturn(data: {
  refOrderId: string
  branchId: string // CN của nhân viên đang làm — máy về đây
  items: {
    productId: string
    unitId: string | null
    qty: number
    refundPrice: number // tiền hoàn (đã trừ phí hao mòn nếu có)
    soldPrice: number // giá đã bán — để chặn hoàn vượt
    condition: ReturnCondition
    productName?: string
  }[]
  reason: string
  paymentMethod?: "CASH" | "TRANSFER"
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!RETURN_ROLES.includes(role)) {
    return { error: "Bạn không có quyền nhận trả hàng" }
  }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền nhận trả hàng tại chi nhánh này" }
  }
  if (data.items.length === 0) return { error: "Chưa chọn món nào để trả" }
  if (!data.reason?.trim()) return { error: "Phải ghi lý do trả hàng" }

  // Chặn hoàn tiền vượt giá đã bán
  for (const it of data.items) {
    if (it.refundPrice < 0) return { error: "Tiền hoàn không được âm" }
    if (it.refundPrice > it.soldPrice) {
      return {
        error: `Tiền hoàn "${it.productName ?? ""}" không được vượt giá đã bán (${it.soldPrice.toLocaleString(
          "vi-VN"
        )}đ)`,
      }
    }
    if (it.qty < 1) return { error: "Số lượng trả phải lớn hơn 0" }
  }

  const totalRefund = data.items.reduce((s, i) => s + i.refundPrice * i.qty, 0)

  try {
    const result = await db.$transaction(
      async (tx) => {
        const refOrder = await tx.order.findUnique({
          where: { id: data.refOrderId },
          select: { id: true, code: true, customerId: true, type: true },
        })
        if (!refOrder) throw new Error("Không tìm thấy đơn gốc")
        if (refOrder.type !== "SALE")
          throw new Error("Đơn gốc không phải đơn bán")

        // ===== Tạo đơn RETURN =====
        const ret = await tx.order.create({
          data: {
            code: generateOrderCode("TH"), // TH = Trả Hàng
            branchId: data.branchId,
            customerId: refOrder.customerId,
            staffId,
            type: "RETURN",
            subtotal: totalRefund,
            discount: 0,
            total: totalRefund,
            paymentMethod: data.paymentMethod ?? "CASH",
            note: `Trả hàng từ đơn ${refOrder.code} · Lý do: ${data.reason.trim()}`,
            refOrderId: refOrder.id,
            items: {
              create: data.items.map((i) => ({
                productId: i.productId,
                unitId: i.unitId,
                qty: i.qty,
                price: i.refundPrice,
                warrantyMonths: 0,
              })),
            },
          },
        })

        // ===== Kiểm tra TẤT CẢ máy IMEI trong 1 query =====
        const retUnitIds = data.items
          .filter((i) => i.unitId)
          .map((i) => i.unitId as string)

        // 🆕 lấy kèm condition cũ để GHÉP, không ghi đè
        const oldCondMap = new Map<string, string | null>()

        if (retUnitIds.length > 0) {
          const units = await tx.productUnit.findMany({
            where: { id: { in: retUnitIds } },
            select: { id: true, imei: true, status: true, condition: true },
          })
          if (units.length !== retUnitIds.length) {
            throw new Error("Một số máy không tồn tại trong hệ thống")
          }
          for (const u of units) {
            if (u.status !== "SOLD") {
              throw new Error(
                `Máy ${u.imei} đang ở trạng thái ${u.status}, không trả được`
              )
            }
            oldCondMap.set(u.id, u.condition)
          }
        }

        // ===== Xử lý từng món =====
        for (const it of data.items) {
          const m = mapCondition(it.condition)

          if (it.unitId) {
            // --- Hàng IMEI: máy về kho CN của nhân viên đang làm ---
            const newCond = mergeCondition(
              oldCondMap.get(it.unitId) ?? null,
              m.prefix
            )

            await tx.productUnit.update({
              where: { id: it.unitId },
              data: {
                status: m.status,
                branchId: data.branchId,
                soldDate: null,
                // 🆕 chỉ động vào condition khi có dấu vết cần ghép (RESELL/BROKEN)
                ...(newCond !== undefined ? { condition: newCond } : {}),
                note: `Trả về từ đơn ${refOrder.code} · ${data.reason.trim()}`,
              },
            })
          } else {
            // --- Phụ kiện: cộng lại kho CN nhận trả ---
            await tx.branchStock.upsert({
              where: {
                productId_branchId: {
                  productId: it.productId,
                  branchId: data.branchId,
                },
              },
              update: { qty: { increment: it.qty } },
              create: {
                productId: it.productId,
                branchId: data.branchId,
                qty: it.qty,
              },
            })
            await tx.product.update({
              where: { id: it.productId },
              data: { stockQty: { increment: it.qty } },
            })
          }
        }

        // Ghi biến động kho — 1 query duy nhất
        await tx.stockMovement.createMany({
          data: data.items.map((it) => ({
            type: "IN" as const,
            productId: it.productId,
            unitId: it.unitId,
            qty: it.qty,
            branchId: data.branchId,
            refId: ret.id,
            note: `Trả hàng ${ret.code} · ${
              mapCondition(it.condition).label
            } · ${data.reason.trim()}`,
          })),
        })

        return { ret, refCode: refOrder.code }
      },
      {
        // ⏱️ Vercel + Supabase pooler: mỗi query ~200-300ms (local chỉ ~5ms).
        //    Prisma mặc định chỉ cho transaction 5 giây → trả nhiều món là chết.
        maxWait: 15000,
        timeout: 30000,
      }
    )

    await logAction({
      action: "CREATE_RETURN",
      targetType: "Order",
      targetId: result.ret.id,
      branchId: data.branchId,
      detail: `Trả hàng ${result.ret.code} (từ đơn ${result.refCode}) · ${
        data.items.length
      } món · Hoàn ${totalRefund.toLocaleString("vi-VN")}đ · Lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/returns")
    revalidatePath("/orders")
    revalidatePath("/inventory")
    revalidatePath("/pos")
    revalidatePath("/reports")
    return {
      success: true,
      returnId: result.ret.id,
      returnCode: result.ret.code,
      totalRefund,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. ĐỔI MÁY (trả máy cũ + mua máy mới, tính chênh lệch)
 * ========================================================================== */
export async function createExchange(data: {
  refOrderId: string
  branchId: string
  returnItems: {
    productId: string
    unitId: string | null
    qty: number
    refundPrice: number
    soldPrice: number
    condition: ReturnCondition
    productName?: string
  }[]
  newItems: {
    productId: string
    unitId: string | null
    qty: number
    price: number
    warrantyMonths: number
    productName?: string
  }[]
  reason: string
  paymentMethod?: "CASH" | "TRANSFER"
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!RETURN_ROLES.includes(role)) {
    return { error: "Bạn không có quyền đổi máy" }
  }
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền đổi máy tại chi nhánh này" }
  }
  if (data.returnItems.length === 0) return { error: "Chưa chọn máy cũ để trả" }
  if (data.newItems.length === 0) return { error: "Chưa chọn máy mới" }
  if (!data.reason?.trim()) return { error: "Phải ghi lý do đổi máy" }

  for (const it of data.returnItems) {
    if (it.refundPrice < 0) return { error: "Tiền hoàn không được âm" }
    if (it.refundPrice > it.soldPrice) {
      return {
        error: `Tiền hoàn "${it.productName ?? ""}" không được vượt giá đã bán`,
      }
    }
  }

  const totalRefund = data.returnItems.reduce(
    (s, i) => s + i.refundPrice * i.qty,
    0
  )
  const totalNew = data.newItems.reduce((s, i) => s + i.price * i.qty, 0)
  const balance = totalNew - totalRefund // > 0: khách bù · < 0: shop hoàn

  try {
    const result = await db.$transaction(
      async (tx) => {
        const refOrder = await tx.order.findUnique({
          where: { id: data.refOrderId },
          select: { id: true, code: true, customerId: true, type: true },
        })
        if (!refOrder) throw new Error("Không tìm thấy đơn gốc")
        if (refOrder.type !== "SALE")
          throw new Error("Đơn gốc không phải đơn bán")

        /* ---------- A. Đơn RETURN (máy cũ về kho) ---------- */
        const ret = await tx.order.create({
          data: {
            code: generateOrderCode("TH"),
            branchId: data.branchId,
            customerId: refOrder.customerId,
            staffId,
            type: "RETURN",
            subtotal: totalRefund,
            discount: 0,
            total: totalRefund,
            paymentMethod: data.paymentMethod ?? "CASH",
            note: `Đổi máy — trả máy cũ từ đơn ${refOrder.code} · ${data.reason.trim()}`,
            refOrderId: refOrder.id,
            items: {
              create: data.returnItems.map((i) => ({
                productId: i.productId,
                unitId: i.unitId,
                qty: i.qty,
                price: i.refundPrice,
                warrantyMonths: 0,
              })),
            },
          },
        })

        // Kiểm tra TẤT CẢ máy cũ trong 1 query
        const oldUnitIds = data.returnItems
          .filter((i) => i.unitId)
          .map((i) => i.unitId as string)

        // 🆕 lấy kèm condition cũ để GHÉP, không ghi đè
        const oldCondMap = new Map<string, string | null>()

        if (oldUnitIds.length > 0) {
          const oldUnits = await tx.productUnit.findMany({
            where: { id: { in: oldUnitIds } },
            select: { id: true, imei: true, status: true, condition: true },
          })
          if (oldUnits.length !== oldUnitIds.length) {
            throw new Error("Một số máy cũ không tồn tại")
          }
          for (const u of oldUnits) {
            if (u.status !== "SOLD") {
              throw new Error(
                `Máy ${u.imei} đang ở trạng thái ${u.status}, không trả được`
              )
            }
            oldCondMap.set(u.id, u.condition)
          }
        }

        for (const it of data.returnItems) {
          const m = mapCondition(it.condition)

          if (it.unitId) {
            const newCond = mergeCondition(
              oldCondMap.get(it.unitId) ?? null,
              m.prefix
            )

            await tx.productUnit.update({
              where: { id: it.unitId },
              data: {
                status: m.status,
                branchId: data.branchId,
                soldDate: null,
                ...(newCond !== undefined ? { condition: newCond } : {}),
                note: `Đổi máy — trả về từ đơn ${refOrder.code} · ${data.reason.trim()}`,
              },
            })
          } else {
            await tx.branchStock.upsert({
              where: {
                productId_branchId: {
                  productId: it.productId,
                  branchId: data.branchId,
                },
              },
              update: { qty: { increment: it.qty } },
              create: {
                productId: it.productId,
                branchId: data.branchId,
                qty: it.qty,
              },
            })
            await tx.product.update({
              where: { id: it.productId },
              data: { stockQty: { increment: it.qty } },
            })
          }
        }

        // Ghi biến động kho (máy cũ vào) — 1 query
        await tx.stockMovement.createMany({
          data: data.returnItems.map((it) => ({
            type: "IN" as const,
            productId: it.productId,
            unitId: it.unitId,
            qty: it.qty,
            branchId: data.branchId,
            refId: ret.id,
            note: `Đổi máy ${ret.code} · máy cũ về kho · ${
              mapCondition(it.condition).label
            }`,
          })),
        })

        /* ---------- B. Đơn SALE mới (máy mới xuất kho) ---------- */
        // Kiểm tra máy mới hợp lệ
        const newUnitIds = data.newItems
          .filter((i) => i.unitId)
          .map((i) => i.unitId!) as string[]

        if (newUnitIds.length > 0) {
          const units = await tx.productUnit.findMany({
            where: { id: { in: newUnitIds } },
            include: { branch: { select: { name: true } } },
          })
          if (units.length !== newUnitIds.length) {
            throw new Error("Một số máy mới không tồn tại")
          }
          for (const u of units) {
            if (u.status !== "IN_STOCK") {
              throw new Error(`Máy mới ${u.imei} đã ${u.status}, không bán được`)
            }
            if (u.branchId !== data.branchId) {
              throw new Error(
                `Máy mới ${u.imei} đang ở ${u.branch.name} — hãy điều chuyển kho trước`
              )
            }
          }
        }

        // Kiểm tra phụ kiện mới đủ tồn — 1 query cho tất cả
        const newAccItems = data.newItems.filter((i) => !i.unitId)
        if (newAccItems.length > 0) {
          const accIds = newAccItems.map((i) => i.productId)
          const stocks = await tx.branchStock.findMany({
            where: { productId: { in: accIds }, branchId: data.branchId },
            select: { productId: true, qty: true },
          })
          const stockMap: any = {}
          for (const st of stocks) stockMap[st.productId] = st.qty

          for (const it of newAccItems) {
            const available = stockMap[it.productId] ?? 0
            if (available < it.qty) {
              throw new Error(
                `"${it.productName ?? "Phụ kiện"}" chi nhánh này chỉ còn ${available} cái`
              )
            }
          }
        }

        const sale = await tx.order.create({
          data: {
            code: generateOrderCode("HD"),
            branchId: data.branchId,
            customerId: refOrder.customerId,
            staffId,
            type: "SALE",
            subtotal: totalNew,
            discount: 0,
            total: totalNew,
            paymentMethod: data.paymentMethod ?? "CASH",
            note: `Đổi máy — máy mới (trả máy cũ tại phiếu ${ret.code}) · Chênh lệch: ${
              balance >= 0
                ? "khách bù " + balance.toLocaleString("vi-VN") + "đ"
                : "shop hoàn " + Math.abs(balance).toLocaleString("vi-VN") + "đ"
            }`,
            refOrderId: ret.id, // trỏ về phiếu trả để truy vết cặp đổi máy
            items: {
              create: data.newItems.map((i) => ({
                productId: i.productId,
                unitId: i.unitId,
                qty: i.qty,
                price: i.price,
                warrantyMonths: i.warrantyMonths,
              })),
            },
          },
        })

        if (newUnitIds.length > 0) {
          await tx.productUnit.updateMany({
            where: { id: { in: newUnitIds } },
            data: { status: "SOLD", soldDate: new Date() },
          })
        }

        for (const it of data.newItems.filter((i) => !i.unitId)) {
          await tx.branchStock.update({
            where: {
              productId_branchId: {
                productId: it.productId,
                branchId: data.branchId,
              },
            },
            data: { qty: { decrement: it.qty } },
          })
          await tx.product.update({
            where: { id: it.productId },
            data: { stockQty: { decrement: it.qty } },
          })
        }

        // Ghi biến động kho (máy mới ra) — 1 query
        await tx.stockMovement.createMany({
          data: data.newItems.map((it) => ({
            type: "OUT_SALE" as const,
            productId: it.productId,
            unitId: it.unitId,
            qty: it.qty,
            branchId: data.branchId,
            refId: sale.id,
            note: `Đổi máy ${sale.code} · máy mới xuất kho`,
          })),
        })

        return { ret, sale, refCode: refOrder.code }
      },
      {
        // ⏱️ createExchange là nghiệp vụ NẶNG NHẤT (trả máy cũ + bán máy mới).
        //    Bắt buộc nới timeout, nếu không sẽ nổ "Transaction not found" trên Vercel.
        maxWait: 15000,
        timeout: 30000,
      }
    )

    await logAction({
      action: "CREATE_EXCHANGE",
      targetType: "Order",
      targetId: result.sale.id,
      branchId: data.branchId,
      detail: `Đổi máy · Trả ${result.ret.code} (hoàn ${totalRefund.toLocaleString(
        "vi-VN"
      )}đ) → Bán ${result.sale.code} (${totalNew.toLocaleString("vi-VN")}đ) · ${
        balance >= 0
          ? "Khách bù " + balance.toLocaleString("vi-VN") + "đ"
          : "Shop hoàn " + Math.abs(balance).toLocaleString("vi-VN") + "đ"
      } · Lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/returns")
    revalidatePath("/orders")
    revalidatePath("/inventory")
    revalidatePath("/pos")
    revalidatePath("/reports")
    return {
      success: true,
      returnCode: result.ret.code,
      saleCode: result.sale.code,
      saleId: result.sale.id,
      totalRefund,
      totalNew,
      balance, // > 0 khách bù · < 0 shop hoàn
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. DANH SÁCH PHIẾU TRẢ HÀNG
 * ========================================================================== */
export async function getReturnsList(params?: { query?: string }) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []

  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const q = params?.query?.trim()

  const list = await db.order.findMany({
    where: {
      type: "RETURN",
      ...branchFilter,
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" as const } },
              {
                customer: {
                  name: { contains: q, mode: "insensitive" as const },
                },
              },
              { customer: { phone: { contains: q.replace(/\D/g, "") } } },
            ],
          }
        : {}),
    },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true } },
      refOrder: { select: { code: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  })

  return list.map((r) => ({
    id: r.id,
    code: r.code,
    total: r.total,
    createdAt: r.createdAt,
    note: r.note ?? "",
    refOrderCode: r.refOrder?.code ?? "—",
    customerName: r.customer?.name ?? "Khách lẻ",
    customerPhone: r.customer?.phone ?? "",
    staffName: r.staff?.name ?? "—",
    branchName: r.branch?.name ?? "—",
    itemCount: r._count.items,
  }))
}