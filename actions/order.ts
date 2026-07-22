"use server"

import { db } from "@/lib/db"
import { matchWords } from "@/lib/search"
import { auth } from "@/auth"
import { generateOrderCode, formatDate } from "@/lib/utils"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { logAction } from "@/actions/audit"
import { checkDebtAllowed } from "@/actions/debt"
import { getScopedBranchIds, canAccessBranch } from "@/actions/branch"

// ⬇️ CRM
import { normalizePhone, isValidVNPhone } from "@/lib/phone"
import { recalcCustomerStats } from "@/lib/crm-stats"
import { createTradeInInOrder } from "@/actions/trade-in"
import {
  earnPointsForOrder,
  awardReferral,
  revokePointsForOrder,
  redeemPointsForOrder,
  setReferrerByPhone,
} from "@/actions/points"
import { pointsToVnd, maxRedeemVnd, MIN_REDEEM_POINTS } from "@/lib/points"
import { calcWarrantyEnd } from "@/lib/customer-segment"

const CreateOrderSchema = z.object({
  branchId: z.string().min(1, "Thiếu chi nhánh"),
  invoiceKind: z.enum(["NEW_SALE", "REPAIR", "WARRANTY"], {
    required_error: "Phải chọn loại hoá đơn",
  }),
  customerPhone: z.string().optional(),
  customerName: z.string().optional(),

  // ── CRM
  customerId: z.string().optional(),
  customerBirthday: z.string().optional(),
  customerBirthdayRefused: z.boolean().optional(),
  // 🆕 Đơn Bảo hành/Sửa chữa: máy khách mang tới (KHÔNG bỏ vào giỏ)
  serviceImei: z.string().optional(),
  serviceIssue: z.string().optional(), // mô tả lỗi khách báo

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
  // 🆕 TÍCH ĐIỂM — khách trả một phần bằng điểm
  pointsUsed: z.number().min(0).optional(),
  pointsValue: z.number().min(0).optional(),
  /** 🆕 SĐT người giới thiệu khách này (chỉ ghi nhận lần đầu) */
  referrerPhone: z.string().optional(),
  /** 🆕 Áp tiền cọc của đơn đặt trước vào đơn này */
  reservationId: z.string().optional(),
  /** 🆕 THU CŨ ĐỔI MỚI — máy cũ khách đưa để trừ vào đơn */
  tradeIn: z
    .object({
      deviceName: z.string().min(1),
      imei: z.string().min(6),
      condition: z.string().optional(),
      quotedPrice: z.number().min(1),
      customerIdCard: z.string().min(9),
      /** Để trống nếu chưa có model — kỹ thuật xếp lúc kiểm */
      productId: z.string().optional(),
      /** Hình thức trả lại tiền dư cho khách */
      cashBackMethod: z.enum(["CASH", "TRANSFER"]).optional(),
    })
    .optional(),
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

  /* 🔒 VÁ 21/07 — CHẶN BÁN MÁY GIÁ 0đ.
   *
   * Máy có IMEI mà giá 0 gần như chắc chắn là NHẦM: nhân viên quên nhập giá,
   * hoặc chọn nhầm máy chưa đặt giá bán. Một con máy 20 triệu ghi 0đ là mất
   * trắng cả vốn lẫn lãi, mà báo cáo vẫn xanh nên không ai phát hiện.
   *
   * PHỤ KIỆN thì VẪN CHO 0đ — shop có mã "QUÀ TẶNG · Mũ bảo hiểm" tặng kèm
   * thật, chặn cứng là hỏng luồng đang dùng. */
  const zeroDevice = data.items.find((i) => i.unitId && i.price <= 0)
  if (zeroDevice) {
    return {
      error:
        "Máy trong giỏ đang để giá 0đ — kiểm tra lại giá bán trước khi thanh toán. " +
        "(Nếu tặng máy thật thì nhập 1đ và ghi lý do vào ghi chú đơn.)",
    }
  }

  const subtotal = data.items.reduce((s, i) => s + i.price * i.qty, 0)
  /* 🆕 KHÁCH TRẢ MỘT PHẦN BẰNG ĐIỂM.
   * KIỂM LẠI Ở MÁY CHỦ, không tin số từ trình duyệt — người dùng sửa được dữ
   * liệu gửi lên, mà đây là thứ quy ra tiền thật. */
  let usePoints = Math.max(0, Math.round(data.pointsUsed ?? 0))
  let useValue = Math.max(0, Math.round(data.pointsValue ?? 0))

  if (usePoints > 0) {
    if (!data.customerId) {
      return { error: "Phải chọn khách hàng thì mới dùng được điểm" }
    }
    const cus: any = await db.customer.findUnique({
      where: { id: data.customerId },
      select: { points: true } ,
    })
    const co = cus?.points ?? 0
    if (usePoints > co) {
      return { error: `Khách chỉ có ${co} điểm, không đủ ${usePoints} điểm` }
    }
    if (usePoints < MIN_REDEEM_POINTS) {
      return { error: `Tối thiểu ${MIN_REDEEM_POINTS} điểm mỗi lần đổi` }
    }
    // Giá trị quy đổi tính LẠI ở máy chủ, bỏ qua số client gửi lên
    useValue = pointsToVnd(usePoints)

    // Trần theo loại hàng
    const dev = data.items.reduce(
      (s, i) => s + (i.unitId ? i.price * i.qty : 0),
      0
    )
    const svc = subtotal - dev
    const cap = maxRedeemVnd({ deviceAmount: dev, serviceAmount: svc })
    if (useValue > cap) {
      return {
        error: `Đơn này chỉ được đổi tối đa ${cap.toLocaleString("vi-VN")}đ bằng điểm`,
      }
    }
  } else {
    useValue = 0
  }

  const goodsTotal = subtotal - data.discount - useValue
  if (goodsTotal < 0) return { error: "Giảm giá + điểm lớn hơn tổng tiền hàng" }

  /* 🆕 ÁP TIỀN CỌC TỪ ĐƠN ĐẶT TRƯỚC.
   *
   * ⚠️ ĐIỂM KẾ TOÁN QUAN TRỌNG NHẤT CỦA CẢ TÍNH NĂNG NÀY:
   *    `total` KHÔNG bị trừ đi tiền cọc. Khách mua máy 21,5tr thì doanh thu
   *    vẫn là 21,5tr — cọc chỉ là một HÌNH THỨC THANH TOÁN, giống tiền mặt
   *    hay chuyển khoản. Trừ vào total là doanh thu bị thiếu hụt vĩnh viễn.
   *
   *    Thứ cần trừ nằm ở BÁO CÁO DÒNG TIỀN: 2 triệu đó đã vào két từ hôm
   *    khách cọc rồi, hôm nay chỉ thu thêm 19,5tr. Xem getPaymentMethodReport.
   */
  let depositApplied = 0
  let resv: any = null
  if (data.reservationId) {
    resv = await db.reservation.findUnique({
      where: { id: data.reservationId },
      select: {
        id: true, code: true, status: true, customerId: true,
        depositTotal: true, refundTotal: true,
      },
    })
    if (!resv) return { error: "Không tìm thấy đơn đặt" }
    if (["COMPLETED", "CANCELLED"].includes(resv.status)) {
      return { error: `Đơn đặt ${resv.code} đã đóng, không dùng cọc được nữa` }
    }
    if (data.customerId && resv.customerId !== data.customerId) {
      return { error: "Đơn đặt này không phải của khách đang mua" }
    }
    const con = resv.depositTotal - resv.refundTotal
    if (con <= 0) return { error: `Đơn đặt ${resv.code} không còn tiền cọc` }
    // Cọc nhiều hơn tiền hàng thì chỉ dùng phần vừa đủ, phần dư giữ nguyên
    depositApplied = Math.min(con, goodsTotal)
  }

  /* 🆕 THU CŨ ĐỔI MỚI.
   *
   * ⚠️ GIỐNG HỆT TIỀN CỌC — `total` KHÔNG bị trừ.
   *    Khách mua máy 20tr, đưa máy cũ 5tr, trả thêm 15tr thì DOANH THU vẫn
   *    là 20tr. Máy cũ là HÌNH THỨC THANH TOÁN bằng hiện vật, đồng thời là
   *    một lần shop MUA HÀNG. Trừ vào total là doanh thu thiếu vĩnh viễn,
   *    và máy cũ vào kho không có giá vốn.
   */
  let tradeInValue = 0
  /* 🆕 TIỀN TRẢ LẠI KHÁCH khi máy cũ ĐẮT HƠN đơn hàng.
   *
   * 🔴 LỖ HỔNG ĐÃ CÓ: bản cũ cắt cụt bằng Math.min() rồi thôi — khách đưa máy
   *    11,3tr mà chỉ mua 2,48tr thì 8,82tr BIẾN MẤT khỏi hệ thống. Tiền của
   *    khách, shop nợ mà sổ không ghi.
   */
  let tradeInCashBack = 0
  if (data.tradeIn) {
    if (!data.customerId && !data.customerPhone) {
      return { error: "Thu cũ đổi mới bắt buộc có thông tin khách hàng" }
    }
    const giaThu = Math.round(data.tradeIn.quotedPrice)
    if (giaThu <= 0) return { error: "Giá thu máy cũ phải lớn hơn 0" }

    tradeInValue = Math.min(giaThu, goodsTotal)
    tradeInCashBack = Math.max(0, giaThu - goodsTotal)
  }

  const total = goodsTotal

  /* ═══════════════════════════════════════════════════════════════
   * 🆕 CÔNG NỢ — khách trả bao nhiêu, còn nợ bao nhiêu
   * ═══════════════════════════════════════════════════════════════ */
  /* Tiền khách trả HÔM NAY (chưa gồm cọc đã đưa trước đó) */
  const paidToday =
    data.paidAmount ?? Math.max(0, total - depositApplied - tradeInValue)
  /* Tổng đã trả = cọc cũ + tiền hôm nay. Cọc là một hình thức thanh toán. */
  const paid = Math.min(total, paidToday + depositApplied + tradeInValue)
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
            invoiceKind: data.invoiceKind,
            discount: data.discount,
            total,
            pointsUsed: usePoints, // 🆕
            pointsValue: useValue, // 🆕
            depositApplied, // 🆕 cọc dùng cho đơn này
            tradeInValue, // 🆕 máy cũ trừ vào đơn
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
          /* 🔴 VÁ 21/07 — CHỐNG BÁN TRÙNG MỘT MÁY CHO HAI KHÁCH.
           *
           * Đoạn kiểm tra IN_STOCK ở trên là ĐỌC RỒI MỚI GHI. Postgres chạy
           * mức READ COMMITTED nên hai giao dịch song song đều đọc thấy
           * "còn hàng" rồi cùng ghi SOLD — một con máy bán cho hai khách,
           * hai hoá đơn hợp lệ, kho âm. Với shop 2 chi nhánh cùng bán online
           * thì đây không phải giả thuyết.
           *
           * Cách vá: đưa điều kiện status vào CHÍNH câu UPDATE. Postgres khoá
           * dòng và kiểm lại điều kiện ngay lúc ghi — người thứ hai sẽ ghi
           * được 0 dòng, và ta huỷ luôn giao dịch. */
          const sold = await tx.productUnit.updateMany({
            where: { id: { in: unitIds }, status: "IN_STOCK" },
            data: { status: "SOLD", soldDate: soldAt },
          })
          if (sold.count !== unitIds.length) {
            throw new Error(
              "Có máy vừa được bán ở nơi khác trong lúc bạn thao tác. " +
                "Vui lòng quét lại IMEI và kiểm tra tồn kho."
            )
          }
        }

        // ===== 7. Phụ kiện: TRỪ ĐÚNG KHO CHI NHÁNH =====
        for (const [productId, needQty] of Array.from(accNeed.entries())) {
          /* 🔴 VÁ 21/07 — CHỐNG TỒN PHỤ KIỆN ÂM.
           * `decrement` trừ vô điều kiện: hai máy cùng bán cái ốp cuối cùng
           * thì tồn kho xuống -1 mà không ai biết. Đưa điều kiện qty >= needQty
           * vào câu UPDATE để Postgres tự chặn. */
          const dec = await tx.branchStock.updateMany({
            where: {
              productId,
              branchId: data.branchId,
              qty: { gte: needQty },
            },
            data: { qty: { decrement: needQty } },
          })
          if (dec.count === 0) {
            const p = await tx.product.findUnique({
              where: { id: productId },
              select: { name: true },
            })
            throw new Error(
              `"${p?.name ?? "Phụ kiện"}" không đủ hàng ở chi nhánh này ` +
                "(có thể vừa bán hết). Vui lòng kiểm tra lại tồn kho."
            )
          }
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
// ===== 🆕 ĐƠN BẢO HÀNH/SỬA CHỮA → TỰ TẠO PHIẾU BH =====
        if (
          (data.invoiceKind === "WARRANTY" || data.invoiceKind === "REPAIR") &&
          data.serviceImei?.trim()
        ) {
          const svcUnit = await tx.productUnit.findUnique({
            where: { imei: data.serviceImei.trim() },
            select: { id: true, status: true },
          })
          if (!svcUnit) {
            throw new Error(
              `Không tìm thấy máy IMEI ${data.serviceImei.trim()} trong hệ thống. ` +
                `Máy bảo hành/sửa chữa phải là máy đã bán tại shop.`
            )
          }
          if (svcUnit.status === "WARRANTY") {
            throw new Error(
              `Máy ${data.serviceImei.trim()} đang có phiếu bảo hành mở — ` +
                `hãy xử lý phiếu cũ trong menu Bảo hành.`
            )
          }
          if (!customerId) {
            throw new Error(
              "Đơn bảo hành/sửa chữa phải có thông tin khách hàng (SĐT + Tên)."
            )
          }

          await tx.warranty.create({
            data: {
              code: generateOrderCode("BH"),
              unitId: svcUnit.id,
              customerId,
              orderId: order.id,
              issue:
                data.serviceIssue?.trim() ||
                data.note?.trim() ||
                (data.invoiceKind === "REPAIR"
                  ? "Tiếp nhận sửa chữa"
                  : "Tiếp nhận bảo hành"),
              status: "ACTIVE",
              staffId,
            },
          })

          // Máy vào shop xử lý → đổi trạng thái, khớp findUnitForWarranty
          await tx.productUnit.update({
            where: { id: svcUnit.id },
            data: { status: "WARRANTY" },
          })
        }

        /* 🆕 THU CŨ ĐỔI MỚI — tạo phiếu thu cũ + nhập máy vào kho.
         * Chạy BÊN TRONG cùng giao dịch bán hàng: nếu tách ra thì có lúc bán
         * được máy mới mà máy cũ không vào kho, hoặc ngược lại. */
        if (data.tradeIn && customerId) {
          await createTradeInInOrder(tx, {
            customerId,
            branchId: data.branchId,
            staffId,
            orderId: order.id,
            deviceName: data.tradeIn.deviceName,
            imei: data.tradeIn.imei,
            condition: data.tradeIn.condition,
            // 🔴 GIÁ THU ĐẦY ĐỦ, không phải phần đã trừ — đây là số tiền
            //    shop thực sự mua con máy đó, dùng làm giá vốn.
            quotedPrice: tradeInValue + tradeInCashBack,
            cashBack: tradeInCashBack,
            cashBackMethod: data.tradeIn.cashBackMethod ?? "CASH",
            customerIdCard: data.tradeIn.customerIdCard,
            productId: data.tradeIn.productId,
          })
        }

        return { order, customerId }
      },
      { maxWait: 15000, timeout: 30000 }
    )

    /* 🆕 TÍCH ĐIỂM — chạy NGOÀI giao dịch tạo đơn.
     * Cố ý tách ra: điểm lỗi thì đơn hàng vẫn phải bán được. Không bao giờ
     * để một tính năng khuyến mãi chặn mất doanh thu. */
    /* 🆕 ĐÓNG ĐƠN ĐẶT — khách đã đến mua thật.
     * Chạy NGOÀI giao dịch bán hàng: đơn đặt có lỗi thì hoá đơn vẫn phải
     * đứng vững, chỉ ghi log để xử lại sau. */
    if (resv && depositApplied > 0) {
      try {
        await db.reservation.update({
          where: { id: resv.id },
          data: {
            status: "COMPLETED",
            orderId: result.order.id,
            completedAt: new Date(),
            unitId: null, // nhả máy, khách cầm về rồi
          },
        })
        await logAction({
          action: "COMPLETE_RESERVATION",
          targetType: "Reservation",
          targetId: resv.id,
          detail:
            `Đơn đặt ${resv.code} → đã mua · hoá đơn ${result.order.code} · ` +
            `dùng cọc ${depositApplied.toLocaleString("vi-VN")}đ`,
        })
      } catch (e) {
        console.error("Đóng đơn đặt lỗi (hoá đơn vẫn hợp lệ):", e)
      }
    }

    try {
      // ① TRỪ điểm khách vừa dùng (ghi sổ cái, không sửa số dư trực tiếp)
      if (usePoints > 0 && result.customerId) {
        await redeemPointsForOrder({
          customerId: result.customerId,
          orderId: result.order.id,
          points: usePoints,
          value: useValue,
        })
      }
      // ② CỘNG điểm cho đơn này (tính trên tiền THỰC TRẢ, đã trừ điểm)
      await earnPointsForOrder(result.order.id)
      // ③ Ghi nhận người giới thiệu (nếu nhân viên có hỏi được)
      if (data.referrerPhone?.trim() && result.customerId) {
        await setReferrerByPhone(result.customerId, data.referrerPhone.trim())
      }
      // ④ Xét thưởng — 4 hàng rào nằm trong awardReferral
      await awardReferral(result.order.id)
    } catch (e) {
      console.error("Tích điểm lỗi (đơn vẫn hợp lệ):", e)
    }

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
            ? ` · hạn ${formatDate(new Date(data.dueDate))}`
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
    revalidatePath("/warranty") // 🆕 phiếu BH vừa tạo hiện ngay trong menu Bảo hành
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
  /** today | 7d | 30d | month | all — mặc định 30d */
  range?: string
  from?: string
  to?: string
  kind?: string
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
// 🆕 LỌC THEO THỜI GIAN.
  // Trước đây getOrdersList lấy take: 100 đơn gần nhất, KHÔNG lọc ngày.
  // Bán 3 năm rồi thì 100 đơn ≈ 2 tuần — mọi đơn cũ hơn KHÔNG TÌM ĐƯỢC.
  const nowD = new Date()
  let gte: Date | undefined
  let lte: Date | undefined

  if (params?.from) gte = new Date(params.from + "T00:00:00")
  if (params?.to) lte = new Date(params.to + "T23:59:59")

  if (!gte && !lte) {
    const r = params?.range || "30d"
    if (r === "today") {
      gte = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate())
    } else if (r === "7d") {
      gte = new Date(Date.now() - 7 * 86_400_000)
    } else if (r === "30d") {
      gte = new Date(Date.now() - 30 * 86_400_000)
    } else if (r === "month") {
      gte = new Date(nowD.getFullYear(), nowD.getMonth(), 1)
    }
    // "all" → không lọc ngày
  }

  const dateFilter = gte || lte ? { createdAt: { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) } } : {}
  const orders = await db.order.findMany({
    where: {
      ...branchFilter,
      ...dateFilter,
      ...(params?.kind ? { invoiceKind: params.kind as any } : {}),
      /* 🔄 SỬA 21/07 — TÌM KIẾM CHUYỂN SANG LỌC TRONG BỘ NHỚ.
       *
       * Trước đây lọc bằng SQL, gặp 2 giới hạn:
       *   • Postgres của Supabase chưa bật extension unaccent → gõ "mai phuong"
       *     không ra "Mai Phượng"
       *   • Không tìm được theo IMEI của máy trong đơn
       *
       * Giờ lấy đơn theo thời gian/chi nhánh rồi lọc trong bộ nhớ bằng
       * matchWords() — cùng một luật với mọi ô tìm khác trong app: bỏ dấu,
       * tách từ, không cần đúng thứ tự. Trần 500 đơn nên hoàn toàn nhẹ.
       */
    },
    select: {
      id: true,
      code: true,
      type: true,
      total: true,
      invoiceKind: true,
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
      // 🆕 IMEI của máy trong đơn — để quét máy ra được đơn đã bán
      items: { select: { unit: { select: { imei: true } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  })

  const now = Date.now()

  /* 🆕 LỌC TRONG BỘ NHỚ — một luật với mọi ô tìm khác trong app.
   * Tìm được: mã đơn · tên khách · SĐT · IMEI máy trong đơn.
   * Bỏ dấu tiếng Việt, tách từ, không cần đúng thứ tự. */
  const rows = q
    ? orders.filter((o: any) => {
        const imeis = (o.items ?? [])
          .map((i: any) => i.unit?.imei ?? "")
          .filter(Boolean)
          .join(" ")
        return matchWords(
          `${o.code} ${o.customer?.name ?? ""} ${o.customer?.phone ?? ""} ${imeis}`,
          q
        )
      })
    : orders

  return rows.map((o) => {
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
      invoiceKind: o.invoiceKind,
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
      warranties: {
        select: { id: true, code: true, status: true, issue: true, receivedAt: true },
        orderBy: { receivedAt: "desc" },
      },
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
 *   - Máy IMEI: về IN_STOCK, giữ nguyên tình trạng lúc nhập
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

    /* 🆕 HUỶ ĐƠN → THU HỒI SẠCH ĐIỂM.
     * Không thu hồi thì mua → nhận điểm → huỷ đơn là moi được điểm miễn phí. */
    try {
      await revokePointsForOrder(data.orderId, `Huỷ đơn: ${data.reason.trim()}`, 1)
    } catch (e) {
      console.error("Thu hồi điểm lỗi:", e)
    }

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