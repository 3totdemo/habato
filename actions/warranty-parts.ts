"use server"
// actions/warranty-parts.ts  (FILE MỚI)
// Linh kiện dùng trong phiếu Care+: lấy từ kho (tự trừ tồn) hoặc lẻ (nhập tay).
// partsCost của phiếu = TỰ CỘNG DỒN theo linh kiện (không đụng ô nhập tay cũ).
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"

/** Linh kiện còn trong kho (không IMEI) tại 1 chi nhánh — cho ô chọn */
export async function getStockParts(branchId: string) {
  const session = await auth()
  if (!session?.user || !branchId) return []
  const rows = await db.product.findMany({
    where: {
      active: true,
      hasImei: false,
      branchStocks: { some: { branchId, qty: { gt: 0 } } },
    },
    select: {
      id: true,
      name: true,
      sku: true,
      branchStocks: { where: { branchId }, select: { qty: true } },
    },
    orderBy: { name: "asc" },
    take: 300,
  })
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    qty: p.branchStocks[0]?.qty ?? 0,
  }))
}

export async function addWarrantyPart(input: {
  warrantyId: string
  productId?: string // có = TỪ KHO (trừ tồn); không = LẺ
  name: string
  qty: number
  costPrice: number
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const qty = Math.max(1, Math.floor(input.qty || 1))
  const cost = Math.max(0, Math.floor(input.costPrice || 0))

  try {
    await db.$transaction(async (tx) => {
      const w = await tx.warranty.findUnique({
        where: { id: input.warrantyId },
        select: { id: true, branchId: true, unit: { select: { branchId: true } } },
      })
      if (!w) throw new Error("Không tìm thấy phiếu")
      const branchId = w.branchId ?? w.unit?.branchId ?? null

      let name = (input.name || "").trim()

      if (input.productId) {
        // ===== TỪ KHO → TRỪ TỒN =====
        if (!branchId) throw new Error("Phiếu chưa gắn chi nhánh, không trừ kho được")
        const prod = await tx.product.findUnique({
          where: { id: input.productId },
          select: { name: true },
        })
        if (!prod) throw new Error("Không tìm thấy linh kiện trong kho")
        if (!name) name = prod.name

        const bs = await tx.branchStock.findUnique({
          where: {
            productId_branchId: { productId: input.productId, branchId },
          },
          select: { qty: true },
        })
        if (!bs || bs.qty < qty)
          throw new Error(`Kho không đủ (còn ${bs?.qty ?? 0})`)

        await tx.branchStock.update({
          where: {
            productId_branchId: { productId: input.productId, branchId },
          },
          data: { qty: { decrement: qty } },
        })
        await tx.product.update({
          where: { id: input.productId },
          data: { stockQty: { decrement: qty } },
        })
      }

      if (!name) throw new Error("Thiếu tên linh kiện")

      await tx.warrantyPart.create({
        data: {
          warrantyId: input.warrantyId,
          productId: input.productId || null,
          name,
          qty,
          costPrice: cost,
          branchId: input.productId ? branchId : null,
        },
      })

      // 💰 Tự cộng dồn vào partsCost
      await tx.warranty.update({
        where: { id: input.warrantyId },
        data: { partsCost: { increment: cost * qty } },
      })
    })
    revalidatePath(`/warranty/${input.warrantyId}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message || "Lỗi thêm linh kiện" }
  }
}

export async function removeWarrantyPart(partId: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  try {
    let wid = ""
    await db.$transaction(async (tx) => {
      const part = await tx.warrantyPart.findUnique({ where: { id: partId } })
      if (!part) throw new Error("Không tìm thấy linh kiện")
      wid = part.warrantyId

      // Hoàn kho nếu là linh kiện từ kho
      if (part.productId && part.branchId) {
        await tx.branchStock.upsert({
          where: {
            productId_branchId: {
              productId: part.productId,
              branchId: part.branchId,
            },
          },
          create: {
            productId: part.productId,
            branchId: part.branchId,
            qty: part.qty,
          },
          update: { qty: { increment: part.qty } },
        })
        await tx.product.update({
          where: { id: part.productId },
          data: { stockQty: { increment: part.qty } },
        })
      }

      await tx.warrantyPart.delete({ where: { id: partId } })

      // 💰 Trừ lại partsCost (không âm)
      const w = await tx.warranty.findUnique({
        where: { id: part.warrantyId },
        select: { partsCost: true },
      })
      const next = Math.max(0, (w?.partsCost ?? 0) - part.costPrice * part.qty)
      await tx.warranty.update({
        where: { id: part.warrantyId },
        data: { partsCost: next },
      })
    })
    revalidatePath(`/warranty/${wid}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message || "Lỗi xoá linh kiện" }
  }
}