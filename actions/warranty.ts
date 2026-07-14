"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"

/**
 * ⚠️ ENUM CHUẨN THEO schema.prisma — KHÔNG tự bịa giá trị khác
 *
 * WarrantyStatus : ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 * UnitStatus     : IN_STOCK · SOLD · WARRANTY · RETURNED · DAMAGED
 *
 * Quy trình bảo hành:
 *   ACTIVE     = đã nhận máy, chờ chẩn đoán      → Unit: WARRANTY
 *   IN_REPAIR  = đang sửa                        → Unit: WARRANTY
 *   DONE       = sửa xong, đã trả máy cho khách  → Unit: SOLD (về lại tay khách)
 *   REJECTED   = từ chối BH, trả máy nguyên trạng→ Unit: SOLD
 *   EXPIRED    = hết hạn bảo hành                → Unit: SOLD
 */
export type WarrantyStatusValue =
  | "ACTIVE"
  | "IN_REPAIR"
  | "DONE"
  | "REJECTED"
  | "EXPIRED"

/** Trạng thái coi như đã trả máy cho khách */
const CLOSED_STATUSES = ["DONE", "REJECTED", "EXPIRED"]

/* ==========================================================================
 * 1. TRA IMEI ĐỂ TẠO PHIẾU BẢO HÀNH
 * ========================================================================== */
export async function findUnitForWarranty(imei: string) {
  const cleanImei = imei.trim().replace(/\D/g, "")
  if (cleanImei.length !== 15) {
    return { error: "IMEI phải có đúng 15 chữ số" }
  }

  const unit = await db.productUnit.findUnique({
    where: { imei: cleanImei },
    include: {
      product: { select: { name: true, sku: true } },
      // ✅ Quan hệ trong schema tên là orderItems và là MẢNG
      orderItems: {
        include: {
          order: { include: { customer: true } },
        },
        orderBy: { order: { createdAt: "desc" } }, // đơn gần nhất lên đầu
      },
      warranties: {
        orderBy: { receivedAt: "desc" },
        select: {
          id: true,
          code: true,
          status: true,
          issue: true,
          receivedAt: true,
        },
      },
    },
  })

  if (!unit) return { error: "Không tìm thấy IMEI trong hệ thống" }

  if (unit.status === "IN_STOCK") {
    return { error: "Máy chưa bán — không thể tạo phiếu bảo hành" }
  }
  if (unit.status === "WARRANTY") {
    return { error: "Máy đang trong quá trình bảo hành — hãy mở phiếu cũ" }
  }

  // ✅ Lấy dòng đơn GẦN NHẤT (mảng, không phải object)
  const lastItem = unit.orderItems[0]
  const customer = lastItem?.order?.customer ?? null

  // Tính ngày hết hạn bảo hành
  const soldDate = lastItem?.order?.createdAt ?? unit.soldDate ?? null
  const warrantyMonths = lastItem?.warrantyMonths ?? 12
  let expiryDate: Date | null = null
  let isExpired = false
  if (soldDate) {
    expiryDate = new Date(soldDate)
    expiryDate.setMonth(expiryDate.getMonth() + warrantyMonths)
    isExpired = expiryDate.getTime() < Date.now()
  }

  return {
    success: true,
    unit: {
      id: unit.id,
      imei: unit.imei,
      productName: unit.product.name,
      sku: unit.product.sku,
      status: unit.status,
      customer, // có thể null → UI cho nhập tay khách
      orderId: lastItem?.order?.id ?? null,
      soldDate,
      warrantyMonths,
      expiryDate,
      isExpired,
      history: unit.warranties, // lịch sử BH của máy này
    },
  }
}

/* ==========================================================================
 * 2. TẠO PHIẾU BẢO HÀNH
 * ========================================================================== */
export async function createWarranty(data: {
  unitId: string
  customerId: string
  issue: string
  orderId?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string

  if (!data.issue?.trim()) return { error: "Phải mô tả lỗi của máy" }

  try {
    const warranty = await db.$transaction(async (tx) => {
      const unit = await tx.productUnit.findUnique({
        where: { id: data.unitId },
        include: { product: { select: { name: true } } },
      })
      if (!unit) throw new Error("Không tìm thấy máy")

      // 🔒 ABAC: máy phải thuộc chi nhánh user được gán
      if (!(await canAccessBranch(unit.branchId))) {
        throw new Error("Máy này không thuộc chi nhánh của bạn")
      }

      if (unit.status === "WARRANTY") {
        throw new Error("Máy đang có phiếu bảo hành mở")
      }
      if (unit.status === "IN_STOCK") {
        throw new Error("Máy chưa bán, không thể bảo hành")
      }

      const w = await tx.warranty.create({
        data: {
          code: generateOrderCode("BH"),
          unitId: data.unitId,
          customerId: data.customerId,
          orderId: data.orderId || null,
          issue: data.issue.trim(),
          status: "ACTIVE", // ✅ enum đúng
          staffId,
        },
      })

      // ✅ UnitStatus đúng enum: WARRANTY (không phải IN_REPAIR)
      await tx.productUnit.update({
        where: { id: data.unitId },
        data: { status: "WARRANTY" },
      })

      return { w, unit }
    })

    await logAction({
      action: "CREATE_WARRANTY",
      targetType: "Warranty",
      targetId: warranty.w.id,
      branchId: warranty.unit.branchId,
      detail: `Nhận bảo hành ${warranty.w.code} · ${warranty.unit.product.name} (${warranty.unit.imei}) · Lỗi: ${data.issue}`,
    })

    revalidatePath("/warranty")
    return {
      success: true,
      warrantyCode: warranty.w.code,
      warrantyId: warranty.w.id,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. CẬP NHẬT TRẠNG THÁI PHIẾU BẢO HÀNH
 * ========================================================================== */
export async function updateWarrantyStatus(
  id: string,
  status: WarrantyStatusValue,
  extra?: { diagnosis?: string; solution?: string; cost?: number }
) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  try {
    const result = await db.$transaction(async (tx) => {
      const current = await tx.warranty.findUnique({
        where: { id },
        include: {
          unit: {
            include: { product: { select: { name: true } } },
          },
        },
      })
      if (!current) throw new Error("Không tìm thấy phiếu bảo hành")

      const isClosing = CLOSED_STATUSES.includes(status)

      const warranty = await tx.warranty.update({
        where: { id },
        data: {
          status,
          ...(extra?.diagnosis !== undefined
            ? { diagnosis: extra.diagnosis }
            : {}),
          ...(extra?.solution !== undefined
            ? { solution: extra.solution }
            : {}),
          ...(extra?.cost !== undefined ? { cost: extra.cost } : {}),
          returnedAt: isClosing ? new Date() : null,
        },
      })

      // Đóng phiếu → máy về lại tay khách
      if (isClosing) {
        await tx.productUnit.update({
          where: { id: warranty.unitId },
          data: { status: "SOLD" }, // ✅ enum đúng
        })
      } else {
        // Còn đang xử lý → máy vẫn nằm ở shop
        await tx.productUnit.update({
          where: { id: warranty.unitId },
          data: { status: "WARRANTY" },
        })
      }

      return { warranty, unit: current.unit }
    })

    await logAction({
      action: "UPDATE_WARRANTY",
      targetType: "Warranty",
      targetId: id,
      branchId: result.unit.branchId,
      detail: `Phiếu ${result.warranty.code} → ${status}${
        extra?.cost ? ` · Chi phí ${extra.cost.toLocaleString("vi-VN")}đ` : ""
      }${extra?.diagnosis ? ` · ${extra.diagnosis}` : ""}`,
    })

    revalidatePath("/warranty")
    revalidatePath(`/warranty/${id}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. DANH SÁCH + CHI TIẾT PHIẾU BẢO HÀNH
 * ========================================================================== */
export async function getWarrantyList(params?: {
  status?: WarrantyStatusValue
  query?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  // 🔒 ABAC: chỉ thấy phiếu BH của máy thuộc chi nhánh mình
  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []

  const branchFilter: any =
    scoped !== null ? { unit: { branchId: { in: scoped } } } : {}

  const q = params?.query?.trim()

  const list = await db.warranty.findMany({
    where: {
      ...branchFilter,
      ...(params?.status ? { status: params.status } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: "insensitive" as const } },
              { unit: { imei: { contains: q.replace(/\D/g, "") } } },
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
      unit: {
        select: {
          imei: true,
          branchId: true,
          product: { select: { name: true } },
        },
      },
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
    },
    orderBy: { receivedAt: "desc" },
    take: 200,
  })

  return list.map((w) => ({
    id: w.id,
    code: w.code,
    status: w.status,
    issue: w.issue,
    diagnosis: w.diagnosis,
    cost: w.cost,
    receivedAt: w.receivedAt,
    returnedAt: w.returnedAt,
    imei: w.unit.imei,
    productName: w.unit.product.name,
    branchId: w.unit.branchId,
    customerName: w.customer.name,
    customerPhone: w.customer.phone,
    staffName: w.staff?.name ?? "—",
  }))
}

export async function getWarrantyDetail(id: string) {
  return await db.warranty.findUnique({
    where: { id },
    include: {
      unit: {
        include: {
          product: { select: { name: true, sku: true } },
          branch: { select: { name: true } },
        },
      },
      customer: true,
      order: { select: { code: true, createdAt: true } },
      staff: { select: { name: true } },
    },
  })
}