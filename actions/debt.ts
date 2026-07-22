"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode, formatDate } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds } from "@/actions/branch"
import { recalcCustomerDebt } from "@/lib/crm-stats"

/**
 * ==========================================================================
 * CÔNG NỢ KHÁCH HÀNG (phải thu)
 * ==========================================================================
 *
 * ⚠️ VÌ SAO NGUY HIỂM HƠN CÔNG NỢ NCC RẤT NHIỀU:
 *
 *   Nợ NCC   → ANH giữ tiền, ANH quyết khi nào trả. Quên = mất uy tín.
 *   Nợ KHÁCH → KHÁCH giữ máy, KHÁCH quyết khi nào trả. Quên = MẤT TRẮNG.
 *
 *   Điện thoại là hàng giá trị cao, thanh khoản cực nhanh. Khách cầm iPhone
 *   15 triệu đi rồi biến mất → hôm sau nó nằm ở tiệm cầm đồ. Anh mất 15 triệu
 *   TIỀN VỐN, không phải 15 triệu doanh thu.
 *
 *   Bán nợ là cách nhanh nhất để một shop di động chết — không phải vì bán ế,
 *   mà vì bán rất nhiều mà KHÔNG THU ĐƯỢC TIỀN.
 *
 * ─── LUẬT ĐÃ DUYỆT ─────────────────────────────────────────────────────
 *   ✅ SALES ĐƯỢC bán nợ  (không dồn hết về quản lý → shop tắc nghẽn)
 *   🛡️ NHƯNG có 4 rào chắn:
 *      1. Nợ ≤ 2.000.000₫/đơn        → hơn nữa phải MANAGER+ duyệt
 *      2. Nợ ≤ 30% giá trị đơn        → khách phải trả trước ít nhất 70%
 *      3. Khách ĐANG có nợ QUÁ HẠN    → CHẶN CỨNG, không ai bán nợ tiếp được
 *                                        (luật quan trọng nhất — chống nợ chồng nợ)
 *      4. Trả góp shop (INSTALLMENT)  → chỉ OWNER/ADMIN/MANAGER
 *   📝 Bắt buộc ghi LÝ DO cho nợ + lưu tên người duyệt vĩnh viễn
 * ========================================================================== */

/* ──────────────────────────────────────────────────────────────────
 * ⚙️ HẠN MỨC — sửa 3 số này là đổi được luật, không cần đụng code
 * ────────────────────────────────────────────────────────────────── */
import {
  DEBT_LIMITS,
  DEBT_APPROVER_ROLES,
  DEBT_MANAGER_ROLES,
  DEBT_COLLECTOR_ROLES,
} from "@/lib/debt-limits"

const DAY = 86_400_000

/* ==========================================================================
 * 1. KIỂM TRA TRƯỚC KHI BÁN NỢ — gọi từ createOrder VÀ từ POS (kiểm tra sớm)
 *
 *    Trả về { ok } hoặc { blocked, reason } hoặc { needApproval, reason }
 * ========================================================================== */
export async function checkDebtAllowed(data: {
  customerId?: string | null
  total: number
  paidAmount: number
  debtType?: "CREDIT" | "INSTALLMENT" | "FINANCE" | null
}) {
  const session = await auth()
  if (!session?.user) return { blocked: true, reason: "Chưa đăng nhập" }
  const role = (session.user as any).role as string

  const debt = data.total - data.paidAmount
  if (debt <= 0) return { ok: true } // trả đủ → không cần kiểm gì

  if (!data.customerId) {
    return {
      blocked: true,
      reason: "Bán nợ BẮT BUỘC phải có khách hàng (SĐT + Tên). Không cho khách vãng lai nợ.",
    }
  }
  if (!data.debtType) {
    return { blocked: true, reason: "Phải chọn hình thức nợ" }
  }

  // ═══ Trả góp qua CTY TÀI CHÍNH — người nợ là CTY, không phải khách ═══
  // → không áp hạn mức khách, nhưng vẫn phải theo dõi
  if (data.debtType === "FINANCE") {
    return { ok: true, isFinance: true }
  }

  // ═══ RÀO CHẮN 3 (QUAN TRỌNG NHẤT) — khách đang có nợ QUÁ HẠN ═══
  const c = await db.customer.findUnique({
    where: { id: data.customerId },
    select: {
      name: true,
      phone: true,
      totalDebt: true,
      overdueDebt: true,
      oldestDueAt: true,
    },
  })
  if (!c) return { blocked: true, reason: "Không tìm thấy khách hàng" }

  if (c.overdueDebt > 0) {
    const days = c.oldestDueAt
      ? Math.floor((Date.now() - c.oldestDueAt.getTime()) / DAY)
      : 0
    return {
      blocked: true,
      reason:
        `⛔ KHÁCH ĐANG NỢ QUÁ HẠN ${c.overdueDebt.toLocaleString("vi-VN")}₫` +
        (days > 0 ? ` (quá hạn ${days} ngày)` : "") +
        `.\n\nKHÔNG cho nợ thêm. Thu nợ cũ xong mới bán nợ tiếp.\n` +
        `Nếu vẫn muốn bán, khách phải THANH TOÁN ĐỦ đơn này.`,
      overdueDebt: c.overdueDebt,
    }
  }

  // ═══ RÀO CHẮN 4 — trả góp shop = cho vay dài hạn ═══
  if (data.debtType === "INSTALLMENT" && !DEBT_APPROVER_ROLES.includes(role)) {
    return {
      needApproval: true,
      reason:
        "Trả góp shop là CHO VAY DÀI HẠN, không phải 'thiếu chút đỉnh'. " +
        "Chỉ Chủ shop / Quản trị / Quản lý được duyệt.",
    }
  }

  // ═══ RÀO CHẮN 2 — tỷ lệ nợ ═══
  const ratio = debt / data.total
  if (ratio > DEBT_LIMITS.MAX_DEBT_RATIO) {
    if (!DEBT_APPROVER_ROLES.includes(role)) {
      return {
        needApproval: true,
        reason:
          `Khách mới trả ${Math.round((1 - ratio) * 100)}% giá trị đơn ` +
          `(tối thiểu ${Math.round((1 - DEBT_LIMITS.MAX_DEBT_RATIO) * 100)}%). ` +
          `Trả trước càng ít → khả năng biến mất càng cao. Cần quản lý duyệt.`,
      }
    }
  }

  // ═══ RÀO CHẮN 1 — hạn mức tiền của SALES ═══
  if (debt > DEBT_LIMITS.SALES_MAX_DEBT && !DEBT_APPROVER_ROLES.includes(role)) {
    return {
      needApproval: true,
      reason:
        `Nợ ${debt.toLocaleString("vi-VN")}₫ vượt hạn mức của nhân viên bán hàng ` +
        `(${DEBT_LIMITS.SALES_MAX_DEBT.toLocaleString("vi-VN")}₫). Cần quản lý duyệt.`,
    }
  }

  return {
    ok: true,
    warning:
      c.totalDebt > 0
        ? `Khách này đã đang nợ ${c.totalDebt.toLocaleString("vi-VN")}₫ (chưa quá hạn).`
        : undefined,
  }
}

/* ==========================================================================
 * 2. GHI PHIẾU THU — khách trả tiền nợ
 * ========================================================================== */
export async function collectPayment(data: {
  customerId: string
  orderId?: string | null // thu cho đơn cụ thể, hoặc null = thu vào đơn cũ nhất
  amount: number
  method?: "CASH" | "TRANSFER" | "CARD"
  note?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string

  // SALES cũng được THU nợ (khách ghé quầy trả tiền — không lẽ bắt chờ kế toán)
  if (![...DEBT_MANAGER_ROLES, "SALES"].includes(role)) {
    return { error: "Bạn không có quyền thu tiền" }
  }
  if (data.amount <= 0) return { error: "Số tiền phải lớn hơn 0" }

  try {
    const result = await db.$transaction(
      async (tx) => {
        const c = await tx.customer.findUnique({
          where: { id: data.customerId },
          select: { id: true, name: true, phone: true },
        })
        if (!c) throw new Error("Không tìm thấy khách hàng")

        /* CÁC ĐƠN CÒN NỢ
         *
         * 🔴 SỬA 21/07/2026 — TRƯỚC ĐÂY LOẠI HẲN NỢ CÔNG TY TÀI CHÍNH.
         *
         *   Ý ban đầu đúng: khách mua trả góp qua Home Credit / Mirae Asset thì
         *   KHÁCH KHÔNG NỢ SHOP — công ty tài chính mới là bên phải trả. Nên
         *   khi thu nợ CHUNG cho một khách, không được gom đơn FINANCE vào.
         *
         *   NHƯNG shop VẪN ĐANG ĐỢI công ty tài chính giải ngân, và đó là tiền
         *   thật phải theo dõi. Trang Nợ khách vẫn hiện những đơn đó kèm nút
         *   thu tiền — bấm vào thì báo "Khách này không còn khoản nợ nào",
         *   tiền không vào đâu cả.
         *
         *   CÁCH SỬA: thu CHUNG cho khách thì vẫn bỏ qua FINANCE như cũ.
         *   Nhưng khi CHỈ ĐÍCH DANH MỘT ĐƠN (có orderId) thì cho phép — đó
         *   chính là lúc ghi nhận công ty tài chính đã giải ngân.
         */
        const debtOrders = await tx.order.findMany({
          where: {
            customerId: data.customerId,
            type: "SALE",
            cancelledAt: null,
            debtType: data.orderId
              ? { in: ["CREDIT", "INSTALLMENT", "FINANCE"] }
              : { in: ["CREDIT", "INSTALLMENT"] },
            ...(data.orderId ? { id: data.orderId } : {}),
          },
          orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }], // trả đơn CŨ NHẤT trước
          select: {
            id: true,
            code: true,
            total: true,
            paidAmount: true,
            dueDate: true,
            debtType: true,
            financeCompany: true,
          },
        })

        const open = debtOrders.filter((o) => o.total - o.paidAmount > 0)
        if (open.length === 0) {
          // Nói rõ vì sao, thay vì câu chung chung khó hiểu
          throw new Error(
            data.orderId
              ? "Đơn này đã thu đủ tiền rồi"
              : "Khách này không còn khoản nợ nào (đơn trả góp qua công ty tài chính phải thu riêng từng đơn)"
          )
        }

        const totalDebt = open.reduce(
          (s, o) => s + (o.total - o.paidAmount),
          0
        )
        if (data.amount > totalDebt) {
          throw new Error(
            `Khách chỉ còn nợ ${totalDebt.toLocaleString(
              "vi-VN"
            )}₫ — không thể thu ${data.amount.toLocaleString("vi-VN")}₫`
          )
        }

        // Phân bổ tiền vào các đơn, CŨ NHẤT TRƯỚC
        let left = data.amount
        const applied: { code: string; amount: number; cleared: boolean }[] = []

        for (const o of open) {
          if (left <= 0) break
          const remaining = o.total - o.paidAmount
          const pay = Math.min(left, remaining)

          await tx.order.update({
            where: { id: o.id },
            data: { paidAmount: { increment: pay } },
          })

          applied.push({
            code: o.code,
            amount: pay,
            cleared: pay === remaining,
          })
          left -= pay
        }

        const payment = await tx.customerPayment.create({
          data: {
            code: generateOrderCode("PT"), // PT = Phiếu Thu
            customerId: data.customerId,
            orderId: data.orderId ?? open[0].id,
            amount: data.amount,
            method: data.method || "CASH",
            staffId,
            /* 🆕 Đơn trả góp thì ghi rõ đây là GIẢI NGÂN từ công ty tài
             * chính, không phải khách trả — đọc sổ sau này khỏi hiểu nhầm. */
            note:
              open[0].debtType === "FINANCE"
                ? [
                    `Giải ngân từ ${open[0].financeCompany ?? "công ty tài chính"}`,
                    data.note?.trim(),
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : data.note?.trim() || null,
          },
        })

        // Cập nhật lại công nợ của khách
        await recalcCustomerDebt(data.customerId, tx)

        return { payment, customer: c, applied }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    await logAction({
      action: "COLLECT_PAYMENT",
      targetType: "CustomerPayment",
      targetId: result.payment.id,
      detail:
        `THU NỢ ${result.payment.code} · ${result.customer.name ?? "—"} ` +
        `${result.customer.phone} · ${data.amount.toLocaleString("vi-VN")}₫ · ` +
        `${data.method || "CASH"} · ` +
        result.applied
          .map(
            (a) =>
              `${a.code}: ${a.amount.toLocaleString("vi-VN")}₫${
                a.cleared ? " (tất toán)" : ""
              }`
          )
          .join(" · "),
    })

    // Thu xong → đóng việc đòi nợ nếu đã hết nợ
    const still = await db.customer.findUnique({
      where: { id: data.customerId },
      select: { totalDebt: true },
    })
    if (still && still.totalDebt <= 0) {
      await db.careTask.updateMany({
        where: {
          customerId: data.customerId,
          type: { in: ["DEBT_OVERDUE", "DEBT_DUE_SOON"] },
          status: "OPEN",
        },
        data: { status: "DONE", doneAt: new Date(), doneById: staffId },
      })
    }

    revalidatePath("/debts")
    revalidatePath("/care")
    revalidatePath(`/customers/${data.customerId}`)
    revalidatePath("/dashboard")

    return {
      success: true,
      paymentCode: result.payment.code,
      amount: data.amount,
      applied: result.applied,
    }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 3. SỔ CÔNG NỢ KHÁCH — khu quản lý, giục nợ, chống thất thoát
 * ========================================================================== */
export async function getCustomerDebts(params?: {
  filter?: "all" | "overdue" | "duesoon" | "finance"
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập", rows: [], summary: null }
  const role = (session.user as any).role as string
  if (!DEBT_COLLECTOR_ROLES.includes(role)) {
    return {
      error: "Bạn không có quyền xem sổ công nợ khách hàng",
      rows: [],
      summary: null,
    }
  }

  const scoped = await getScopedBranchIds()
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const orders = await db.order.findMany({
    where: {
      ...branchFilter,
      type: "SALE",
      cancelledAt: null,
      debtType: { not: null },
    },
    include: {
      customer: {
        select: {
          id: true,
          name: true,
          phone: true,
          segment: true,
          totalDebt: true,
        },
      },
      staff: { select: { name: true } },
      approver: { select: { name: true } },
      branch: { select: { name: true } },
      items: { include: { product: { select: { name: true } } } },
    },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
    take: 300,
  })

  const now = Date.now()

  const rows = orders
    .map((o) => {
      const debt = o.total - o.paidAmount
      const daysLeft = o.dueDate
        ? Math.ceil((o.dueDate.getTime() - now) / DAY)
        : null
      const isFinance = o.debtType === "FINANCE"

      return {
        id: o.id,
        code: o.code,
        customerId: o.customerId,
        customerName: o.customer?.name ?? "—",
        customerPhone: o.customer?.phone ?? "",
        customerSegment: o.customer?.segment ?? "NEW",
        branchName: o.branch.name,
        staffName: o.staff.name,
        approverName: o.approver?.name ?? null,
        debtType: o.debtType,
        financeCompany: o.financeCompany,
        debtNote: o.debtNote,
        total: o.total,
        paidAmount: o.paidAmount,
        debt,
        dueDate: o.dueDate,
        daysLeft,
        isPaid: debt <= 0,
        isFinance,
        // Nợ của CTY TÀI CHÍNH — không phải khách nợ, KHÔNG đòi khách
        isOverdue: !isFinance && debt > 0 && daysLeft !== null && daysLeft < 0,
        isDueSoon:
          !isFinance &&
          debt > 0 &&
          daysLeft !== null &&
          daysLeft >= 0 &&
          daysLeft <= 3,
        products: o.items
          .map((i) => i.product.name)
          .slice(0, 2)
          .join(", "),
        createdAt: o.createdAt,
        daysSinceSale: Math.floor((now - o.createdAt.getTime()) / DAY),
      }
    })
    .filter((r) => !r.isPaid)

  const filtered =
    params?.filter === "overdue"
      ? rows.filter((r) => r.isOverdue)
      : params?.filter === "duesoon"
      ? rows.filter((r) => r.isDueSoon)
      : params?.filter === "finance"
      ? rows.filter((r) => r.isFinance)
      : rows

  const customerRows = rows.filter((r) => !r.isFinance)

  return {
    success: true,
    rows: filtered,
    summary: {
      // Nợ KHÁCH thật sự (rủi ro mất trắng)
      totalDebt: customerRows.reduce((s, r) => s + r.debt, 0),
      overdueDebt: customerRows
        .filter((r) => r.isOverdue)
        .reduce((s, r) => s + r.debt, 0),
      dueSoonDebt: customerRows
        .filter((r) => r.isDueSoon)
        .reduce((s, r) => s + r.debt, 0),
      overdueCount: customerRows.filter((r) => r.isOverdue).length,
      debtorCount: new Set(customerRows.map((r) => r.customerId)).size,
      // Nợ CTY TÀI CHÍNH (rủi ro thấp, nhưng vẫn phải theo dõi)
      financeDebt: rows
        .filter((r) => r.isFinance)
        .reduce((s, r) => s + r.debt, 0),
      financeCount: rows.filter((r) => r.isFinance).length,
      noDueDateCount: customerRows.filter(
        (r) => r.dueDate === null && r.debt > 0
      ).length,
    },
  }
}

/* ==========================================================================
 * 4. CẢNH BÁO NỢ KHÁCH — cho banner Dashboard
 * ========================================================================== */
export async function getCustomerDebtAlerts() {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!DEBT_MANAGER_ROLES.includes(role)) return []

  const now = Date.now()
  const soon = new Date(now + 3 * DAY)

  const orders = await db.order.findMany({
    where: {
      type: "SALE",
      cancelledAt: null,
      debtType: { in: ["CREDIT", "INSTALLMENT"] }, // ❌ KHÔNG lấy FINANCE
      dueDate: { not: null, lte: soon },
    },
    include: {
      customer: { select: { id: true, name: true, phone: true } },
    },
    orderBy: { dueDate: "asc" },
    take: 50,
  })

  return orders
    .map((o) => {
      const debt = o.total - o.paidAmount
      const daysLeft = Math.ceil((o.dueDate!.getTime() - now) / DAY)
      return {
        id: o.id,
        code: o.code,
        customerId: o.customerId,
        customerName: o.customer?.name ?? "—",
        customerPhone: o.customer?.phone ?? "",
        debt,
        dueDate: o.dueDate,
        daysLeft,
        level: daysLeft < 0 ? "OVERDUE" : "DUE_SOON",
      }
    })
    .filter((o) => o.debt > 0)
}

/* ==========================================================================
 * 5. SỬA HẠN TRẢ — khách xin gia hạn
 * ========================================================================== */
export async function updateDebtDueDate(
  orderId: string,
  dueDate: string | null,
  reason: string
) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string

  // Gia hạn nợ = nới lỏng kỷ luật → chỉ quản lý
  if (!DEBT_APPROVER_ROLES.includes(role) && role !== "ACCOUNTING") {
    return { error: "Chỉ Quản lý / Kế toán được gia hạn nợ" }
  }
  if (!reason?.trim()) {
    return { error: "Phải ghi lý do gia hạn — để sau này truy được trách nhiệm" }
  }

  const o = await db.order.update({
    where: { id: orderId },
    data: {
      dueDate: dueDate ? new Date(dueDate) : null,
      debtNote: reason.trim(),
    },
    select: { code: true, customerId: true },
  })

  if (o.customerId) await recalcCustomerDebt(o.customerId)

  await logAction({
    action: "UPDATE_DEBT_DUE",
    targetType: "Order",
    targetId: orderId,
    detail: `Gia hạn nợ đơn ${o.code} → ${
      dueDate ?formatDate(new Date(dueDate)) : "không hạn"
    } · Lý do: ${reason.trim()}`,
  })

  revalidatePath("/debts")
  return { success: true }
}