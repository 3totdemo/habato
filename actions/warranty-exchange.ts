"use server"
// actions/warranty-exchange.ts  (FILE MỚI)
// ĐỔI BẢO HÀNH PHỤ KIỆN: khách mua phụ kiện (sạc/cáp/ốp...) bị lỗi → đổi cái mới
// từ kho, MIỄN PHÍ. Ghi nhận phiếu WARRANTY (đã xong), giá vốn cái mới = chi phí BH,
// tự TRỪ TỒN cái mới. (Cần bảng WarrantyPart của "việc 3".)
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { canAccessBranch } from "@/actions/branch"

/** Danh sách PHỤ KIỆN (không IMEI) khách đã mua — để tra + kiểm hạn BH */
export async function getCustomerAccessoryPurchases(customerId: string) {
  const session = await auth()
  if (!session?.user || !customerId) return []

  const items = await db.orderItem.findMany({
    where: {
      product: { hasImei: false },
      order: { customerId, type: "SALE", cancelledAt: null },
    },
    select: {
      id: true,
      qty: true,
      price: true,
      warrantyEnd: true,
      product: { select: { id: true, name: true, sku: true } },
      order: { select: { code: true, createdAt: true } },
    },
    orderBy: { order: { createdAt: "desc" } },
    take: 50,
  })

  const now = new Date()
  return items.map((it) => ({
    id: it.id,
    productId: it.product.id,
    productName: it.product.name,
    sku: it.product.sku,
    qty: it.qty,
    price: it.price,
    orderCode: it.order.code,
    orderDate: it.order.createdAt,
    warrantyEnd: it.warrantyEnd,
    inWarranty: it.warrantyEnd ? it.warrantyEnd >= now : false,
  }))
}

/** Tạo phiếu ĐỔI BẢO HÀNH phụ kiện — xuất 1 cái mới từ kho, miễn phí */
export async function createAccessoryExchange(input: {
  customerId: string
  branchId: string // chi nhánh trừ kho (shop đang đứng)
  replacementProductId: string // phụ kiện MỚI lấy từ kho
  name: string
  costPrice: number // giá vốn cái mới = chi phí bảo hành
  originalOrderCode?: string
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string

  if (!input.customerId) return { error: "Phải chọn khách hàng" }
  if (!input.replacementProductId)
    return { error: "Phải chọn phụ kiện thay thế từ kho" }
  if (!input.branchId) return { error: "Không xác định được chi nhánh" }
  if (!(await canAccessBranch(input.branchId)))
    return { error: "Không có quyền ở chi nhánh này" }

  const cost = Math.max(0, Math.floor(input.costPrice || 0))

  try {
    const w = await db.$transaction(async (tx) => {
      const prod = await tx.product.findUnique({
        where: { id: input.replacementProductId },
        select: { name: true },
      })
      if (!prod) throw new Error("Không tìm thấy phụ kiện trong kho")
      const name = (input.name || "").trim() || prod.name

      // Kiểm + trừ kho cái mới
      const bs = await tx.branchStock.findUnique({
        where: {
          productId_branchId: {
            productId: input.replacementProductId,
            branchId: input.branchId,
          },
        },
        select: { qty: true },
      })
      if (!bs || bs.qty < 1)
        throw new Error(`Kho không đủ để đổi (còn ${bs?.qty ?? 0})`)

      await tx.branchStock.update({
        where: {
          productId_branchId: {
            productId: input.replacementProductId,
            branchId: input.branchId,
          },
        },
        data: { qty: { decrement: 1 } },
      })
      await tx.product.update({
        where: { id: input.replacementProductId },
        data: { stockQty: { decrement: 1 } },
      })

      const issue =
        "Đổi bảo hành phụ kiện lỗi" +
        (input.originalOrderCode ? ` · đơn gốc ${input.originalOrderCode}` : "") +
        (input.note?.trim() ? ` · ${input.note.trim()}` : "")

      const warranty = await tx.warranty.create({
        data: {
          code: generateOrderCode("BH"),
          kind: "WARRANTY",
          unitId: null,
          deviceName: name,
          branchId: input.branchId,
          customerId: input.customerId,
          orderId: null,
          issue,
          cost: 0,
          partsCost: cost, // giá vốn cái mới = chi phí bảo hành
          status: "DONE",
          receivedAt: new Date(),
          returnedAt: new Date(), // đổi ngay tại chỗ
          staffId,
        },
      })

      await tx.warrantyPart.create({
        data: {
          warrantyId: warranty.id,
          productId: input.replacementProductId,
          name,
          qty: 1,
          costPrice: cost,
          branchId: input.branchId,
        },
      })

      return warranty
    })

    await logAction({
      action: "CREATE_WARRANTY",
      targetType: "Warranty",
      targetId: w.id,
      branchId: input.branchId,
      detail: `Đổi BH phụ kiện ${w.code} · ${w.deviceName} · giá vốn ${cost.toLocaleString(
        "vi-VN"
      )}đ`,
    })

    revalidatePath("/warranty")
    return { success: true, warrantyId: w.id, warrantyCode: w.code }
  } catch (e: any) {
    return { error: e.message || "Lỗi tạo phiếu đổi bảo hành" }
  }
}