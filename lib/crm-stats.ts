/**
 * lib/crm-stats.ts  —  BẢN ĐẦY ĐỦ (dán đè file cũ)
 * ─────────────────────────────────────────────────────────────
 * ⚠️ FILE NÀY CỐ Ý KHÔNG CÓ "use server".
 *
 * Mọi hàm export từ file "use server" đều thành ENDPOINT HTTP CÔNG KHAI.
 * Các hàm dưới đây không có auth() (chúng chạy bên trong transaction của hàm
 * đã xác thực rồi) và nhận Prisma TransactionClient (không serialize được)
 * → KHÔNG được là Server Action. Chúng phải nằm ở lib/.
 * ─────────────────────────────────────────────────────────────
 */

import { db } from "@/lib/db"
import { calcProfileScore } from "@/lib/customer-profile"
import { calcSegment } from "@/lib/customer-segment"
import type { Prisma } from "@prisma/client"

const DAY = 86_400_000

/* ==========================================================================
 * TRÁI TIM CRM — gọi SAU MỖI thay đổi hoá đơn (tạo · huỷ · trả hàng · thu nợ)
 *
 * Không gọi hàm này thì:
 *   · totalSpent / orderCount / lastOrderAt đứng yên mãi mãi
 *   · không ai lên VIP, không ai bị đánh dấu rời bỏ
 *   · CareTask không sinh ra
 *   → giai đoạn 5 thành một cuốn danh bạ đắt tiền.
 * ========================================================================== */
export async function recalcCustomerStats(
  customerId: string,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? db

  const c = await client.customer.findUnique({ where: { id: customerId } })
  if (!c) return null

  // Chỉ tính đơn BÁN và CHƯA HUỶ. Đơn huỷ = giao dịch không có thật.
  const orders = await client.order.findMany({
    where: { customerId, type: "SALE", cancelledAt: null },
    select: { total: true, createdAt: true },
  })

  /* 🔴 SỬA 20/07 — TRỪ TIỀN ĐÃ HOÀN KHI TRẢ HÀNG.
   *
   * Bản cũ chỉ cộng đơn SALE, KHÔNG trừ đơn RETURN. Khách mua máy 20 triệu
   * rồi trả lại thì hồ sơ vẫn ghi "đã chi 20 triệu" — sai phân khúc VIP, sai
   * cả danh sách khách đáng chăm.
   *
   * Với CRM đó là sai lệch nhỏ. Nhưng khi có TÍCH ĐIỂM thì thành lỗ moi tiền:
   * mua → nhận điểm → trả máy → giữ nguyên điểm. Phải vá trước khi chạy điểm.
   */
  const returns = await client.order.findMany({
    where: { customerId, type: "RETURN" },
    select: { total: true },
  })
  const refunded = returns.reduce((s, o) => s + o.total, 0)

  const totalSpent = Math.max(0, orders.reduce((s, o) => s + o.total, 0) - refunded)
  const orderCount = orders.length
  const lastOrderAt =
    orders.length > 0
      ? orders.reduce<Date>(
          (m, o) => (o.createdAt > m ? o.createdAt : m),
          orders[0].createdAt
        )
      : null

  const segment = calcSegment({ totalSpent, orderCount, lastOrderAt })
  const profileScore = calcProfileScore(c)

  await client.customer.update({
    where: { id: customerId },
    data: { totalSpent, orderCount, lastOrderAt, segment, profileScore },
  })

  // Tính lại công nợ luôn — 2 con số này phải luôn đi cùng nhau
  await recalcCustomerDebt(customerId, client)

  return { totalSpent, orderCount, lastOrderAt, segment, profileScore }
}

/* ==========================================================================
 * 🆕 TÍNH LẠI CÔNG NỢ KHÁCH — gọi sau mỗi lần: bán nợ · thu nợ · huỷ đơn
 *
 * ⚠️ ĐIỂM SỐNG CÒN: KHÔNG tính khoản FINANCE (trả góp qua cty tài chính).
 *
 *    Với FINANCE, người nợ shop là HOME CREDIT / FE CREDIT — KHÔNG PHẢI KHÁCH.
 *    Khách đã "trả đủ" theo nghĩa của họ (họ nợ cty tài chính, không nợ shop).
 *
 *    Nếu tính nhầm vào totalDebt:
 *      → POS sẽ hiện "khách đang nợ 15 triệu"
 *      → Rào chắn sẽ CHẶN không cho khách mua tiếp
 *      → Cỗ máy CSKH sẽ sinh việc GỌI ĐÒI NỢ một người KHÔNG NỢ GÌ
 *      → Khách nổi giận, shop mất mặt, mất khách.
 * ========================================================================== */
export async function recalcCustomerDebt(
  customerId: string,
  tx?: Prisma.TransactionClient
) {
  const client = tx ?? db

  const orders = await client.order.findMany({
    where: {
      customerId,
      type: "SALE",
      cancelledAt: null,
      debtType: { in: ["CREDIT", "INSTALLMENT"] }, // ❌ KHÔNG lấy FINANCE
    },
    select: { total: true, paidAmount: true, dueDate: true },
  })

  const now = Date.now()
  let totalDebt = 0
  let overdueDebt = 0
  let oldestDueAt: Date | null = null

  for (const o of orders) {
    const debt = o.total - o.paidAmount
    if (debt <= 0) continue

    totalDebt += debt

    if (o.dueDate && o.dueDate.getTime() < now) {
      overdueDebt += debt
      if (!oldestDueAt || o.dueDate < oldestDueAt) oldestDueAt = o.dueDate
    }
  }

  await client.customer.update({
    where: { id: customerId },
    data: { totalDebt, overdueDebt, oldestDueAt },
  })

  return { totalDebt, overdueDebt, oldestDueAt }
}