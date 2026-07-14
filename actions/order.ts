"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { generateOrderCode } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { logAction } from "@/actions/audit"
import { checkDebtAllowed } from "@/actions/debt"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"

// ⬇️ CRM
import { normalizePhone, isValidVNPhone } from "@/lib/phone"
import { recalcCustomerStats } from "@/lib/crm-stats"
import { calcWarrantyEnd } from "@/lib/customer-segment"

const CreateOrderSchema = z.object({
  branchId: z.string().min(1, "Thiếu chi nhánh"),
  customerPhone: z.string().optional(),
  customerName: z.string().optional(),

  // ── CRM
  customerId: z.string().optional(),
  customerBirthday: z.string().optional(),
  customerBirthdayRefused: z.boolean().optional(),

  items: z
    .array(
      z.object({
        productId: z.string(),
        unitId: z.string().nullable(),
        qty: z.number().min(1),
        price: z.number().min(0),
        originalPrice: z.number().optional(),
        productName: z.string().optional(),
        warrantyMonths: z.number().default(12),
      })
    )
    .min(1),
  discount: z.number().default(0),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CARD", "MIXED"]),
  cashAmount: z.number().optional(),
  transferAmount: z.number().optional(),
  note: z.string().optional(),

  // ═══ 🆕 CÔNG NỢ KHÁCH HÀNG ═══
  paidAmount: z.number().min(0).optional(), // khách trả bao nhiêu (bỏ trống = trả đủ)
  dueDate: z.string().optional(), // hạn trả nốt (không bắt buộc)
  debtType: z.enum(["CREDIT", "INSTALLMENT", "FINANCE"]).optional(),
  financeCompany: z.string().optional(), // Home Credit, FE Credit... (chỉ FINANCE)
  debtNote: z.string().optional(), // LÝ DO cho nợ — BẮT BUỘC khi có nợ
})

/**
 * Tạo hoá đơn bán hàng — ĐA CHI NHÁNH + CRM + CÔNG NỢ KHÁCH
 *
 * 🆕 CÔNG NỢ KHÁCH HÀNG:
 *   TRƯỚC ĐÂY: MIXED bắt buộc cash + transfer === total → KHÔNG cho nợ 1 đồng.
 *     → Thực tế khách vẫn nợ, chỉ là ghi sổ tay / nhớ trong đầu.
 *     → Đúng cái bệnh ta vừa chữa xong cho công nợ NCC.
 *
 *   BÂY GIỜ: cho nợ, nhưng qua 4 RÀO CHẮN:
 *     1. Nợ ≤ 2.000.000₫/đơn      → hơn nữa phải MANAGER+ duyệt
 *     2. Nợ ≤ 30% giá trị đơn     → khách trả trước ít nhất 70%
 *     3. Khách ĐANG nợ QUÁ HẠN    → ⛔ CHẶN CỨNG, không ai bán nợ tiếp được
 *     4. Trả góp shop             → chỉ OWNER/ADMIN/MANAGER
 *   + BẮT BUỘC ghi lý do cho nợ, + log riêng SELL_ON_CREDIT
 */
export async function createOrder(input: z.infer<typeof CreateOrderSchema>) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id
  const role = (session.user as any).role as string

  const parsed = CreateOrderSchema.safeParse(input)
  if (!parsed.success) return { error: "Dữ liệu không hợp lệ" }
  const data = parsed.data

  const staffExists = await db.user.findUnique({
    where: { id: staffId },
    select: { id: true },
  })
  if (!staffExists) {
    return {
      error: "Phiên đăng nhập đã hết hạn. Hãy ĐĂNG XUẤT và đăng nhập lại.",
    }
  }

  // 🔒 ABAC: chỉ được bán tại chi nhánh mình được gán
  if (!(await canAccessBranch(data.branchId))) {
    return { error: "Bạn không có quyền bán hàng tại chi nhánh này" }
  }

  const subtotal = data.items.reduce((s, i) => s + i.price * i.qty, 0)
  const total = subtotal - data.discount

  if (total < 0) return { error: "Giảm giá lớn hơn tổng tiền hàng" }

  /* ═══════════════════════════════════════════════════════════════
   * 🆕 CÔNG NỢ — khách trả bao nhiêu, còn nợ bao nhiêu
   * ═══════════════════════════════════════════════════════════════ */
  const paid = data.paidAmount ?? total // không nhập = coi như trả đủ
  const debt = total - paid

  if (paid < 0) return { error: "Số tiền khách trả không được âm" }
  if (paid > total) {
    return {
      error: `Khách trả ${paid.toLocaleString(
        "vi-VN"
      )}₫ nhiều hơn tổng đơn ${total.toLocaleString("vi-VN")}₫`,
    }
  }

  // MIXED: 2 ô cộng lại phải bằng SỐ KHÁCH TRẢ (không phải bằng total nữa)
  if (data.paymentMethod === "MIXED") {
    const cash = data.cashAmount || 0
    const transfer = data.transferAmount || 0
    if (cash < 0 || transfer < 0) return { error: "Số tiền không được âm" }
    if (cash + transfer !== paid) {
      return {
        error: `Thanh toán hỗn hợp không khớp. Khách trả: ${paid.toLocaleString(
          "vi-VN"
        )}₫, nhập vào: ${(cash + transfer).toLocaleString("vi-VN")}₫`,
      }
    }
  }

  /* ═══ 🛡️ 4 RÀO CHẮN BÁN NỢ ═══ */
  let debtCustomerId: string | null = data.customerId ?? null

  if (debt > 0) {
    if (!data.debtNote?.trim()) {
      return {
        error:
          "Bán nợ BẮT BUỘC ghi lý do (VD: “Khách quen 3 năm, hẹn trả thứ 6”). " +
          "Không cho nợ khống — sau này thất thoát phải truy được trách nhiệm.",
      }
    }
    if (data.debtType === "FINANCE" && !data.financeCompany?.trim()) {
      return {
        error: "Trả góp qua công ty tài chính — phải ghi TÊN CÔNG TY",
      }
    }

    // Tìm khách theo SĐT nếu POS chưa gửi customerId
    if (!debtCustomerId && data.customerPhone) {
      const phone = normalizePhone(data.customerPhone)
      const existing = await db.customer.findUnique({
        where: { phone },
        select: { id: true },
      })
      debtCustomerId = existing?.id ?? null
    }

    if (debtCustomerId) {
      // Khách CŨ → kiểm tra đủ 4 rào chắn (gồm cả nợ quá hạn)
      const check: any = await checkDebtAllowed({
        customerId: debtCustomerId,
        total,
        paidAmount: paid,
        debtType: data.debtType ?? "CREDIT",
      })
      if (check.blocked) return { error: check.reason }
      if (check.needApproval) return { error: "⚠️ " + check.reason }
    } else {
      // Khách MỚI (chưa có trong DB) → chưa từng nợ, chỉ kiểm hạn mức
      const isApprover = ["OWNER", "ADMIN", "MANAGER"].includes(role)

      if (data.debtType === "INSTALLMENT" && !isApprover) {
        return {
          error:
            "⚠️ Trả góp shop là CHO VAY DÀI HẠN, không phải “thiếu chút đỉnh”. " +
            "Chỉ Chủ shop / Quản trị / Quản lý được duyệt.",
        }
      }
      if (data.debtType !== "FINANCE" && !isApprover) {
        if (debt > 2_000_000) {
          return {
            error:
              `⚠️ Nợ ${debt.toLocaleString("vi-VN")}₫ vượt hạn mức nhân viên bán hàng ` +
              `(2.000.000₫). Cần quản lý duyệt.`,
          }
        }
        if (debt / total > 0.3) {
          return {
            error:
              `⚠️ Khách mới trả ${Math.round(
                (paid / total) * 100
              )}% giá trị đơn (tối thiểu 70%). ` +
              `Trả trước càng ít → khả năng biến mất càng cao. Cần quản lý duyệt.`,
          }
        }
      }
      // Khách hoàn toàn mới mà cho nợ → cảnh báo trong log (xem SELL_ON_CREDIT)
    }
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        // ===== 1. Tách 2 loại item =====
        const imeiItems = data.items.filter((i) => i.unitId)
        const accessoryItems = data.items.filter((i) => !i.unitId)

        // ===== 2. Hàng IMEI: phải IN_STOCK + ĐÚNG CHI NHÁNH =====
        const unitIds = imeiItems.map((i) => i.unitId!)
        if (unitIds.length > 0) {
          const units = await tx.productUnit.findMany({
            where: { id: { in: unitIds } },
            include: { branch: { select: { name: true } } },
          })

          if (units.length !== unitIds.length) {
            throw new Error("Một số máy không tồn tại trong hệ thống")
          }

          for (const u of units) {
            if (u.status !== "IN_STOCK") {
              throw new Error(`Máy ${u.imei} đã ${u.status}, không bán được`)
            }
            if (u.branchId !== data.branchId) {
              throw new Error(
                `Máy ${u.imei} đang ở ${u.branch.name} — không bán được tại chi nhánh này. Hãy điều chuyển kho trước.`
              )
            }
          }
        }

        // ===== 3. Phụ kiện: gộp số lượng + kiểm tra tồn THEO CHI NHÁNH =====
        const accNeed = new Map<string, number>()
        for (const item of accessoryItems) {
          accNeed.set(
            item.productId,
            (accNeed.get(item.productId) || 0) + item.qty
          )
        }

        const accIds = Array.from(accNeed.keys())

        if (accIds.length > 0) {
          const accProducts = await tx.product.findMany({
            where: { id: { in: accIds } },
            select: { id: true, name: true, hasImei: true },
          })
          const accStocks = await tx.branchStock.findMany({
            where: { productId: { in: accIds }, branchId: data.branchId },
            select: { productId: true, qty: true },
          })

          const stockMap: any = {}
          for (const s of accStocks) stockMap[s.productId] = s.qty

          for (const p of accProducts) {
            if (p.hasImei) {
              throw new Error(`"${p.name}" là hàng IMEI, phải chọn máy cụ thể`)
            }
            const needQty = accNeed.get(p.id) || 0
            const available = stockMap[p.id] ?? 0
            if (available < needQty) {
              throw new Error(
                `"${p.name}" chi nhánh này chỉ còn ${available} cái, không đủ ${needQty}`
              )
            }
          }

          if (accProducts.length !== accIds.length) {
            throw new Error("Một số phụ kiện không tồn tại trong hệ thống")
          }
        }

        /* ==================================================================
         * ===== 4. KHÁCH HÀNG — KỶ LUẬT DỮ LIỆU =============================
         * ================================================================== */
        let customerId: string | null = data.customerId ?? null

        if (!customerId && data.customerPhone) {
          const phone = normalizePhone(data.customerPhone) // 🔑 LUẬT

          if (!isValidVNPhone(phone)) {
            throw new Error(
              `Số điện thoại "${data.customerPhone}" không hợp lệ. ` +
                `Phải là 10 số, đầu 03/05/07/08/09.`
            )
          }

          const name = (data.customerName || "").trim()
          if (!name) throw new Error("Phải nhập TÊN khách hàng")

          const bd = data.customerBirthday
            ? new Date(data.customerBirthday)
            : null
          const validBd =
            bd && !isNaN(bd.getTime()) && bd.getTime() < Date.now() ? bd : null

          const customer = await tx.customer.upsert({
            where: { phone },
            update: {
              name,
              ...(validBd ? { birthday: validBd, birthdayRefused: false } : {}),
              ...(!validBd && data.customerBirthdayRefused
                ? { birthdayRefused: true }
                : {}),
            },
            create: {
              phone,
              name,
              birthday: validBd,
              birthdayRefused: !validBd && !!data.customerBirthdayRefused,
              source: "walk-in",
              // ❌ KHÔNG nhét email:"" / address:"" — TRỐNG LÀ MỘT SỰ THẬT
            },
          })
          customerId = customer.id
        }

        // 🔒 Bán MÁY thì BẮT BUỘC có khách
        const hasDevice = data.items.some((i) => i.unitId)
        if (hasDevice && !customerId) {
          throw new Error(
            "Bán máy bắt buộc phải có thông tin khách hàng (SĐT + Tên)."
          )
        }

        // 🔒 BÁN NỢ thì BẮT BUỘC có khách — tuyệt đối không cho khách vãng lai nợ
        if (debt > 0 && !customerId) {
          throw new Error(
            "Bán nợ BẮT BUỘC phải có khách hàng (SĐT + Tên). " +
              "Không cho khách vãng lai nợ — không có gì để đòi."
          )
        }

        // ===== 5. Tạo hoá đơn + các dòng =====
        const soldAt = new Date()

        const order = await tx.order.create({
          data: {
            code: generateOrderCode("HD"),
            branchId: data.branchId,
            customerId,
            staffId,
            type: "SALE",
            subtotal,
            discount: data.discount,
            total,
            paymentMethod: data.paymentMethod,
            cashAmount:
              data.paymentMethod === "MIXED" ? data.cashAmount || 0 : null,
            transferAmount:
              data.paymentMethod === "MIXED" ? data.transferAmount || 0 : null,

            // ═══ 🆕 CÔNG NỢ ═══
            paidAmount: paid,
            dueDate: debt > 0 && data.dueDate ? new Date(data.dueDate) : null,
            debtType: debt > 0 ? data.debtType ?? "CREDIT" : null,
            financeCompany:
              debt > 0 && data.debtType === "FINANCE"
                ? data.financeCompany?.trim() || null
                : null,
            debtNote: debt > 0 ? data.debtNote?.trim() || null : null,
            // Quản lý tự bán nợ = tự duyệt. Dấu vân tay lưu vĩnh viễn trong đơn.
            debtApprovedBy:
              debt > 0 && ["OWNER", "ADMIN", "MANAGER"].includes(role)
                ? staffId
                : null,

            note: data.note,
            items: {
              create: data.items.map((i) => ({
                productId: i.productId,
                unitId: i.unitId,
                qty: i.qty,
                price: i.price,
                warrantyMonths: i.warrantyMonths,
                warrantyEnd: i.unitId
                  ? calcWarrantyEnd(soldAt, i.warrantyMonths)
                  : null,
              })),
            },
          },
        })

        // ===== 6. Hàng IMEI → SOLD =====
        if (unitIds.length > 0) {
          await tx.productUnit.updateMany({
            where: { id: { in: unitIds } },
            data: { status: "SOLD", soldDate: soldAt },
          })
        }

        // ===== 7. Phụ kiện: TRỪ ĐÚNG KHO CHI NHÁNH =====
        for (const [productId, needQty] of Array.from(accNeed.entries())) {
          await tx.branchStock.update({
            where: {
              productId_branchId: { productId, branchId: data.branchId },
            },
            data: { qty: { decrement: needQty } },
          })
          await tx.product.update({
            where: { id: productId },
            data: { stockQty: { decrement: needQty } },
          })
        }

        // ===== 8. Ghi log biến động kho =====
        await tx.stockMovement.createMany({
          data: data.items.map((item) => ({
            type: "OUT_SALE" as const,
            productId: item.productId,
            unitId: item.unitId,
            qty: item.qty,
            branchId: data.branchId,
            refId: order.id,
            note: `Bán đơn ${order.code}`,
          })),
        })

        /* ==================================================================
         * ===== 9. CẬP NHẬT CHỈ SỐ CRM + CÔNG NỢ — TRÁI TIM =================
         * recalcCustomerStats() nay gọi luôn recalcCustomerDebt() bên trong
         * → totalDebt / overdueDebt của khách luôn khớp với thực tế đơn hàng.
         * ================================================================== */
        if (customerId) {
          await recalcCustomerStats(customerId, tx)
        }

        return { order, customerId }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    // ===== AUDIT LOG =====
    await logAction({
      action: "CREATE_ORDER",
      targetType: "Order",
      targetId: result.order.id,
      branchId: data.branchId,
      detail: `Bán đơn ${result.order.code} · ${
        data.items.length
      } món · Tổng ${total.toLocaleString("vi-VN")}đ · ${data.paymentMethod}${
        debt > 0 ? ` · CÒN NỢ ${debt.toLocaleString("vi-VN")}đ` : ""
      }`,
    })

    /* ═══ 🆕 LOG RIÊNG CHO BÁN NỢ ═══
     * Bán nợ là SỰ KIỆN TÀI CHÍNH, không phải sự kiện bán hàng → tách log.
     * Sau này thất thoát, lọc audit log theo action = "SELL_ON_CREDIT" là ra ngay:
     * AI cho AI nợ · bao nhiêu · lý do gì · ai duyệt · có hạn trả không.
     */
    if (debt > 0) {
      await logAction({
        action: "SELL_ON_CREDIT",
        targetType: "Order",
        targetId: result.order.id,
        branchId: data.branchId,
        detail:
          `BÁN NỢ ${result.order.code} · ${data.customerName ?? "—"} ${
            data.customerPhone ?? ""
          } · ` +
          `Tổng ${total.toLocaleString("vi-VN")}đ · Trả ${paid.toLocaleString(
            "vi-VN"
          )}đ · CÒN NỢ ${debt.toLocaleString("vi-VN")}đ · ` +
          `${data.debtType ?? "CREDIT"}` +
          (data.financeCompany ? ` (${data.financeCompany})` : "") +
          (data.dueDate
            ? ` · hạn ${new Date(data.dueDate).toLocaleDateString("vi-VN")}`
            : " · ⚠️ KHÔNG CÓ HẠN TRẢ") +
          (debtCustomerId ? "" : " · ⚠️ KHÁCH MỚI HOÀN TOÀN") +
          ` · Lý do: ${data.debtNote}`,
      })
    }

    // Log RIÊNG từng món bị SỬA GIÁ (chống bán phá giá)
    for (const item of data.items) {
      if (
        item.originalPrice !== undefined &&
        item.originalPrice !== item.price
      ) {
        const diff = item.price - item.originalPrice
        const direction = diff < 0 ? "GIẢM" : "TĂNG"
        await logAction({
          action: "EDIT_PRICE",
          targetType: "OrderItem",
          targetId: result.order.id,
          branchId: data.branchId,
          detail: `${direction} giá "${
            item.productName || item.productId
          }" từ ${item.originalPrice.toLocaleString(
            "vi-VN"
          )}đ → ${item.price.toLocaleString("vi-VN")}đ (${
            direction === "GIẢM" ? "-" : "+"
          }${Math.abs(diff).toLocaleString("vi-VN")}đ) · Đơn ${
            result.order.code
          }`,
        })
      }
    }

    revalidatePath("/pos")
    revalidatePath("/products")
    revalidatePath("/inventory")
    revalidatePath("/orders")
    revalidatePath("/dashboard")
    revalidatePath("/customers")
    revalidatePath("/care")
    revalidatePath("/debts") // 🆕 sổ công nợ khách

    return {
      success: true,
      orderId: result.order.id,
      orderCode: result.order.code,
      debt, // 🆕 POS hiện "Còn nợ X₫"
      paidAmount: paid, // 🆕
    }
  } catch (error: any) {
    return { error: error.message || "Lỗi tạo hoá đơn" }
  }
}

/**
 * Lấy danh sách đơn hàng (có tìm kiếm + lọc theo chi nhánh)
 */
export async function getOrdersList(params?: {
  query?: string
  branchId?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []
  if (params?.branchId && scoped !== null && !scoped.includes(params.branchId)) {
    return []
  }

  const branchFilter: any = params?.branchId
    ? { branchId: params.branchId }
    : scoped !== null
    ? { branchId: { in: scoped } }
    : {}

  const q = params?.query?.trim()

  const orders = await db.order.findMany({
    where: {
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
              { customer: { phone: { contains: normalizePhone(q) || q } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      code: true,
      type: true,
      total: true,
      paidAmount: true, // 🆕
      debtType: true, // 🆕
      dueDate: true, // 🆕
      paymentMethod: true,
      createdAt: true,
      cancelledAt: true,
      cancelReason: true,
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  })

  const now = Date.now()

  return orders.map((o) => {
    const debt = o.total - o.paidAmount
    const daysLeft = o.dueDate
      ? Math.ceil((o.dueDate.getTime() - now) / 86_400_000)
      : null

    return {
      id: o.id,
      code: o.code,
      type: o.type,
      total: o.total,
      paymentMethod: o.paymentMethod,
      createdAt: o.createdAt,
      isCancelled: !!o.cancelledAt,
      cancelReason: o.cancelReason || "",
      customerName: o.customer?.name || "Khách lẻ",
      customerPhone: o.customer?.phone || "",
      staffName: o.staff?.name || "—",
      branchName: o.branch?.name || "—",
      itemCount: o._count.items,
      // 🆕 CÔNG NỢ
      paidAmount: o.paidAmount,
      debt,
      hasDebt: debt > 0 && !o.cancelledAt,
      debtType: o.debtType,
      dueDate: o.dueDate,
      isOverdue:
        debt > 0 &&
        !o.cancelledAt &&
        o.debtType !== "FINANCE" &&
        daysLeft !== null &&
        daysLeft < 0,
    }
  })
}

/**
 * Chi tiết 1 đơn hàng
 * 🔒 ĐÃ VÁ: trước đây thiếu auth() + ABAC → ai biết orderId là đọc được
 *    toàn bộ thông tin khách (tên, SĐT, địa chỉ, IMEI, giá) mà không cần đăng nhập.
 */
export async function getOrderDetail(orderId: string) {
  const session = await auth()
  if (!session?.user) return null

  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      customer: true,
      staff: { select: { name: true } },
      branch: { select: { name: true } },
      approver: { select: { name: true } }, // 🆕 ai duyệt bán nợ
      payments: {
        // 🆕 lịch sử thu nợ
        include: { staff: { select: { name: true } } },
        orderBy: { paidAt: "desc" },
      },
      returns: { select: { id: true, code: true } },
      items: {
        include: {
          product: { select: { name: true, sku: true } },
          unit: { select: { imei: true } },
        },
      },
    },
  })

  if (!order) return null

  // 🔒 ABAC: chỉ xem được đơn của chi nhánh mình được gán
  const scoped = await getScopedBranchIds()
  if (scoped !== null && !scoped.includes(order.branchId)) return null

  return order
}

/* ==========================================================================
 * HUỶ HOÁ ĐƠN (xuất sai / xuất nhầm)
 *
 * NGUYÊN TẮC KẾ TOÁN: KHÔNG XOÁ ĐƠN — chỉ đánh dấu huỷ.
 *
 * QUY TẮC:
 *   - Chỉ OWNER / ADMIN được huỷ · trong 7 ngày · bắt buộc ghi lý do
 *   - Đơn đã có phiếu trả hàng → KHÔNG cho huỷ
 *   - 🆕 Đơn ĐÃ THU TIỀN NỢ → KHÔNG cho huỷ (phải hoàn tiền trước)
 *   - Máy IMEI: về IN_STOCK, giữ nguyên loại A/B/C
 *   - 🆕 Tính lại chỉ số CRM + CÔNG NỢ của khách
 * ========================================================================== */

const CANCEL_ROLES = ["OWNER", "ADMIN"]
const CANCEL_DAYS_LIMIT = 7

export async function cancelOrder(data: { orderId: string; reason: string }) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const userId = (session.user as any).id as string
  const role = (session.user as any).role as string

  if (!CANCEL_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop hoặc Quản trị tổng mới được huỷ hoá đơn" }
  }
  if (!data.reason?.trim()) {
    return { error: "Phải ghi lý do huỷ hoá đơn" }
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: data.orderId },
          include: {
            items: {
              include: {
                product: { select: { name: true, hasImei: true } },
                unit: { select: { id: true, imei: true, status: true } },
              },
            },
            returns: { select: { id: true, code: true } },
            payments: { select: { id: true, code: true, amount: true } }, // 🆕
          },
        })

        if (!order) throw new Error("Không tìm thấy hoá đơn")
        if (order.type !== "SALE") {
          throw new Error("Chỉ huỷ được hoá đơn BÁN HÀNG")
        }
        if (order.cancelledAt) {
          throw new Error("Hoá đơn này đã bị huỷ trước đó")
        }

        if (order.returns.length > 0) {
          throw new Error(
            `Hoá đơn này đã có phiếu trả hàng (${order.returns
              .map((r) => r.code)
              .join(", ")}) — không thể huỷ. Hãy xử lý qua nghiệp vụ trả hàng.`
          )
        }

        // 🆕 Đã thu tiền nợ rồi thì KHÔNG cho huỷ — huỷ đơn mà tiền đã vào két
        //    = két thừa tiền không rõ nguồn gốc → sổ quỹ sai.
        if (order.payments.length > 0) {
          const totalPaid = order.payments.reduce((s, p) => s + p.amount, 0)
          throw new Error(
            `Đơn này đã THU NỢ ${totalPaid.toLocaleString("vi-VN")}đ ` +
              `(${order.payments.map((p) => p.code).join(", ")}) — không thể huỷ. ` +
              `Phải hoàn tiền cho khách trước, hoặc dùng nghiệp vụ TRẢ HÀNG.`
          )
        }

        const days = Math.floor(
          (Date.now() - order.createdAt.getTime()) / (1000 * 60 * 60 * 24)
        )
        if (days > CANCEL_DAYS_LIMIT) {
          throw new Error(
            `Hoá đơn đã tạo ${days} ngày — chỉ huỷ được trong ${CANCEL_DAYS_LIMIT} ngày. Hãy dùng nghiệp vụ trả hàng.`
          )
        }

        // ===== Hoàn kho =====
        const unitIds: string[] = []

        for (const item of order.items) {
          if (item.unitId && item.unit) {
            if (item.unit.status !== "SOLD") {
              throw new Error(
                `Máy ${item.unit.imei} đang ở trạng thái ${item.unit.status} — không thể huỷ đơn. Hãy xử lý thủ công.`
              )
            }
            unitIds.push(item.unitId)
          } else {
            await tx.branchStock.upsert({
              where: {
                productId_branchId: {
                  productId: item.productId,
                  branchId: order.branchId,
                },
              },
              update: { qty: { increment: item.qty } },
              create: {
                productId: item.productId,
                branchId: order.branchId,
                qty: item.qty,
              },
            })
            await tx.product.update({
              where: { id: item.productId },
              data: { stockQty: { increment: item.qty } },
            })
          }
        }

        if (unitIds.length > 0) {
          await tx.productUnit.updateMany({
            where: { id: { in: unitIds } },
            data: {
              status: "IN_STOCK",
              branchId: order.branchId,
              soldDate: null,
            },
          })
        }

        await tx.stockMovement.createMany({
          data: order.items.map((item) => ({
            type: "ADJUST" as const,
            productId: item.productId,
            unitId: item.unitId,
            qty: item.qty,
            branchId: order.branchId,
            refId: order.id,
            note: `HUỶ hoá đơn ${order.code} · ${data.reason.trim()}`,
          })),
        })

        const cancelled = await tx.order.update({
          where: { id: order.id },
          data: {
            cancelledAt: new Date(),
            cancelledById: userId,
            cancelReason: data.reason.trim(),
          },
        })

        // 🆕 Đơn huỷ → khách không còn nợ khoản này, cũng không giữ doanh số ảo
        if (order.customerId) {
          await recalcCustomerStats(order.customerId, tx)
        }

        return {
          order: cancelled,
          itemCount: order.items.length,
          hadDebt: order.total - order.paidAmount,
        }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    await logAction({
      action: "CANCEL_ORDER",
      targetType: "Order",
      targetId: data.orderId,
      branchId: result.order.branchId,
      detail:
        `HUỶ hoá đơn ${result.order.code} · ${result.itemCount} món · ` +
        `${result.order.total.toLocaleString("vi-VN")}đ` +
        (result.hadDebt > 0
          ? ` · Xoá luôn khoản nợ ${result.hadDebt.toLocaleString("vi-VN")}đ`
          : "") +
        ` · Lý do: ${data.reason.trim()}`,
    })

    revalidatePath("/orders")
    revalidatePath(`/orders/${data.orderId}`)
    revalidatePath("/inventory")
    revalidatePath("/pos")
    revalidatePath("/reports")
    revalidatePath("/dashboard")
    revalidatePath("/customers")
    revalidatePath("/debts") // 🆕
    return { success: true, orderCode: result.order.code }
  } catch (e: any) {
    return { error: e.message }
  }
}