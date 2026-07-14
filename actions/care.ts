"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds } from "@/actions/branch"
import { UPGRADE_CYCLE } from "@/lib/customer-segment"

/**
 * ==========================================================================
 * CỖ MÁY NHẮC VIỆC CSKH — nơi CRM BẮT ĐẦU RA TIỀN
 * ==========================================================================
 *
 * Trước bước này, CRM chỉ THU THẬP dữ liệu — chưa kiếm được đồng nào.
 * Rất nhiều shop dừng ở đó, có danh sách khách đẹp, không bao giờ dùng tới,
 * rồi kết luận "CRM vô dụng".
 *
 * Cỗ máy này mỗi sáng tự quét DB và đẻ ra VIỆC PHẢI GỌI, kèm sẵn kịch bản.
 * Nhân viên CSKH không phải nghĩ — chỉ việc gọi.
 *
 * ─── NGUYÊN TẮC CHỐNG SINH TRÙNG ───────────────────────────────────────
 * dueDate của mỗi loại việc được TÍNH RA TỪ DỮ LIỆU (không phải "hôm nay"),
 * nên nó ỔN ĐỊNH. Cộng với @@unique([customerId, type, dueDate]) trong schema
 * → chạy generator 100 lần cũng chỉ ra 1 task. An toàn để cron chạy mỗi giờ.
 * ========================================================================== */

const CARE_ROLES = ["OWNER", "ADMIN", "MANAGER", "CSKH", "SALES"]
const DAY = 86_400_000

/** Cắt về 00:00 — để dueDate ổn định, không lệch theo giờ chạy cron */
function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return startOfDay(x)
}
function addMonths(d: Date, n: number): Date {
  const x = new Date(d)
  x.setMonth(x.getMonth() + n)
  return startOfDay(x)
}

/** Chỉ tạo task khi ngày gọi đã tới (hoặc sắp tới trong 3 ngày) */
const LOOKAHEAD_DAYS = 3

/* ==========================================================================
 * 1. SINH VIỆC — chạy bằng cron mỗi sáng
 * ========================================================================== */
export async function generateCareTasks() {
  const today = startOfDay(new Date())
  const horizon = addDays(today, LOOKAHEAD_DAYS)
  const now = Date.now()

  type NewTask = {
    customerId: string
    branchId?: string | null
    unitId?: string | null
    orderId?: string | null // 🆕 đơn nợ liên quan (việc đòi nợ)
    type:
      | "DEBT_OVERDUE"
      | "DEBT_DUE_SOON" // 🆕 gọi TRƯỚC khi quá hạn
      | "WARRANTY_END"
      | "UPGRADE"
      | "BIRTHDAY"
      | "VIP_SILENT"
      | "ACCESSORY"
      | "FOLLOW_UP_3D"
      | "FOLLOW_UP_3M"
      | "FOLLOW_UP_9M"
    dueDate: Date
    priority: number
    context: string
  }
  const tasks: NewTask[] = []

  /* ────────────────────────────────────────────────────────────────
   * 💸 CỖ MÁY 0 — ĐÒI NỢ QUÁ HẠN   ⚠️ ƯU TIÊN TUYỆT ĐỐI (priority 0)
   *
   *   Vì sao đứng TRÊN CẢ đổi máy:
   *     Không gọi bán hàng → mất CƠ HỘI kiếm thêm.
   *     Không gọi đòi nợ   → mất TIỀN VỐN ĐÃ BỎ RA.
   *   Tiền đã mất đau hơn tiền chưa kiếm được.
   *
   *   ❌ KHÔNG lấy FINANCE — cty tài chính nợ shop, KHÔNG PHẢI khách.
   *      Gọi đòi nợ người không nợ gì = mất khách, mất mặt.
   * ──────────────────────────────────────────────────────────────── */
  /** Gọi TRƯỚC hạn bao nhiêu ngày. Một cuộc gọi nhắc nhẹ trước hạn
   *  thay được ba cuộc đòi nợ sau hạn. */
  const DEBT_REMIND_BEFORE = 2

  const debtOrders = await db.order.findMany({
    where: {
      type: "SALE",
      cancelledAt: null,
      customerId: { not: null },
      debtType: { in: ["CREDIT", "INSTALLMENT"] }, // ❌ KHÔNG lấy FINANCE
      // Quá hạn HOẶC sắp tới hạn trong DEBT_REMIND_BEFORE ngày
      dueDate: { not: null, lt: addDays(today, DEBT_REMIND_BEFORE + 1) },
    },
    include: {
      items: { include: { product: { select: { name: true } } } },
    },
    orderBy: { dueDate: "asc" },
  })

  for (const o of debtOrders) {
    const debt = o.total - o.paidAmount
    if (debt <= 0) continue // đã trả hết rồi

    const overdueDays = Math.floor((now - o.dueDate!.getTime()) / DAY)

    const deviceName =
      o.items.find((i) => i.unitId)?.product.name ??
      o.items[0]?.product.name ??
      "đơn hàng"

    const money =
      `${o.code} · ${deviceName} · ` +
      `đã trả ${o.paidAmount.toLocaleString("vi-VN")}/${o.total.toLocaleString(
        "vi-VN"
      )}₫` +
      (o.debtNote ? ` · lý do cho nợ: "${o.debtNote}"` : "")

    if (overdueDays > 0) {
      /* ── ĐÃ QUÁ HẠN ──
       * Cơ chế NHẮC LẠI MỖI 7 NGÀY: nếu chỉ sinh 1 việc lúc quá hạn, CSKH gọi
       * hụt 1 lần → khoản nợ rơi vào quên lãng vĩnh viễn. Nên cứ 7 ngày chưa thu
       * được thì dueDate nhích thêm 1 tuần → task MỚI ra đời. */
      const round = Math.floor(overdueDays / 7)
      const dueDate = addDays(o.dueDate!, round * 7)
      if (dueDate > horizon) continue

      tasks.push({
        customerId: o.customerId!,
        branchId: o.branchId,
        orderId: o.id,
        type: "DEBT_OVERDUE",
        dueDate,
        priority: 0, // 🔴 CAO NHẤT — trên cả đổi máy
        context:
          `💸 NỢ ${debt.toLocaleString("vi-VN")}₫ · QUÁ HẠN ${overdueDays} NGÀY · ` +
          money +
          (round > 0 ? ` · ĐÃ NHẮC ${round} LẦN` : ""),
      })
    } else {
      /* ── 🆕 CHƯA QUÁ HẠN, SẮP TỚI ──
       * Khách CHƯA sai hẹn. Gọi nhắc nhẹ, giọng khác hẳn cuộc đòi nợ. */
      const dueDate = addDays(o.dueDate!, -DEBT_REMIND_BEFORE)
      if (dueDate > horizon) continue

      tasks.push({
        customerId: o.customerId!,
        branchId: o.branchId,
        orderId: o.id,
        type: "DEBT_DUE_SOON",
        dueDate,
        priority: 0, // vẫn ưu tiên cao nhất — tiền vẫn đang ở ngoài đường
        context:
          `⏰ NỢ ${debt.toLocaleString("vi-VN")}₫ · TỚI HẠN SAU ${Math.abs(
            overdueDays
          )} NGÀY (${o.dueDate!.toLocaleDateString("vi-VN")}) · ` + money,
      })
    }
  }

  /* ────────────────────────────────────────────────────────────────
   * 🥈 CỖ MÁY 1 — SẮP HẾT BẢO HÀNH  (gọi trước 30 ngày)
   *    Bán: gia hạn BH · thay pin · dán màn · HOẶC chốt đổi máy luôn
   * ──────────────────────────────────────────────────────────────── */
  const warrantyItems = await db.orderItem.findMany({
    where: {
      warrantyEnd: { gte: today, lte: addDays(today, 30 + LOOKAHEAD_DAYS) },
      unitId: { not: null },
      order: { type: "SALE", cancelledAt: null, customerId: { not: null } },
    },
    include: {
      unit: { select: { id: true, imei: true, status: true } },
      product: { select: { name: true } },
      order: {
        select: { customerId: true, branchId: true, createdAt: true },
      },
    },
  })

  for (const it of warrantyItems) {
    if (!it.warrantyEnd || !it.order.customerId) continue
    // Máy đang nằm ở shop sửa chữa → không gọi làm phiền
    if (it.unit?.status === "WARRANTY") continue

    const dueDate = addDays(it.warrantyEnd, -30) // ngày BẮT ĐẦU gọi
    if (dueDate > horizon) continue

    const daysLeft = Math.ceil((it.warrantyEnd.getTime() - now) / DAY)

    tasks.push({
      customerId: it.order.customerId,
      branchId: it.order.branchId,
      unitId: it.unitId,
      type: "WARRANTY_END",
      dueDate,
      priority: 2,
      context: `${it.product.name} · hết BH sau ${daysLeft} ngày (${it.warrantyEnd.toLocaleDateString(
        "vi-VN"
      )}) · IMEI ${it.unit?.imei ?? "—"}`,
    })
  }

  /* ────────────────────────────────────────────────────────────────
   * 🥇 CỖ MÁY 2 — ĐẾN CHU KỲ ĐỔI MÁY  (18–30 tháng)
   *    Đơn giá LỚN NHẤT. Bán máy mới + thu máy cũ = LÃI 2 ĐẦU.
   *    Khách này nóng gấp nhiều lần người lạ thấy quảng cáo:
   *    ta biết tên, SĐT, họ đang dùng máy gì, ngân sách bao nhiêu.
   * ──────────────────────────────────────────────────────────────── */
  const upgradeItems = await db.orderItem.findMany({
    where: {
      unitId: { not: null },
      order: {
        type: "SALE",
        cancelledAt: null,
        customerId: { not: null },
        createdAt: {
          gte: addMonths(today, -UPGRADE_CYCLE.MAX_MONTHS), // ≤30 tháng
          lte: addMonths(today, -UPGRADE_CYCLE.MIN_MONTHS + 1), // ≥17 tháng
        },
      },
    },
    include: {
      unit: { select: { id: true, imei: true } },
      product: { select: { name: true } },
      order: { select: { customerId: true, branchId: true, createdAt: true } },
    },
  })

  // Khách vừa mua máy trong 6 tháng qua → KHÔNG gạ đổi máy (vô duyên)
  const recentBuyers = new Set(
    (
      await db.order.findMany({
        where: {
          type: "SALE",
          cancelledAt: null,
          createdAt: { gte: addMonths(today, -6) },
          items: { some: { unitId: { not: null } } },
        },
        select: { customerId: true },
      })
    )
      .map((o) => o.customerId)
      .filter(Boolean) as string[]
  )

  const upgradeSeen = new Set<string>()

  for (const it of upgradeItems) {
    const cid = it.order.customerId!
    if (recentBuyers.has(cid)) continue
    if (upgradeSeen.has(cid)) continue // mỗi khách 1 việc đổi máy thôi
    upgradeSeen.add(cid)

    const dueDate = addMonths(it.order.createdAt, UPGRADE_CYCLE.MIN_MONTHS)
    if (dueDate > horizon) continue

    const months = Math.floor((now - it.order.createdAt.getTime()) / (30 * DAY))

    tasks.push({
      customerId: cid,
      branchId: it.order.branchId,
      unitId: it.unitId,
      type: "UPGRADE",
      dueDate,
      priority: 1, // 🥇 cao nhất trong nhóm bán hàng
      context: `${it.product.name} · đã dùng ${months} tháng · mua ${it.order.createdAt.toLocaleDateString(
        "vi-VN"
      )} · IMEI ${it.unit?.imei ?? "—"}`,
    })
  }

  /* ────────────────────────────────────────────────────────────────
   * 🥉 CỖ MÁY 3 — SINH NHẬT  (nhắn trước 3 ngày)
   *    Tin nhắn khách VUI NHẤT trong năm. Cớ mời ghé shop tự nhiên nhất.
   *    Chỉ khả thi vì POS đã ép hỏi sinh nhật — trước đây cột này trống.
   * ──────────────────────────────────────────────────────────────── */
  const birthdayCustomers = await db.customer.findMany({
    where: { birthday: { not: null }, orderCount: { gt: 0 } },
    select: {
      id: true,
      name: true,
      birthday: true,
      segment: true,
      orderCount: true,
    },
  })

  for (const c of birthdayCustomers) {
    if (!c.birthday) continue

    // Sinh nhật NĂM NAY (bỏ qua năm sinh)
    const bd = new Date(c.birthday)
    let thisYear = startOfDay(
      new Date(today.getFullYear(), bd.getMonth(), bd.getDate())
    )
    if (thisYear < addDays(today, -1)) {
      thisYear = startOfDay(
        new Date(today.getFullYear() + 1, bd.getMonth(), bd.getDate())
      )
    }

    const dueDate = addDays(thisYear, -3) // nhắn trước 3 ngày
    if (dueDate > horizon) continue
    if (dueDate < addDays(today, -7)) continue // đã trôi qua quá lâu

    tasks.push({
      customerId: c.id,
      type: "BIRTHDAY",
      dueDate,
      priority: 2,
      context: `🎂 Sinh nhật ${thisYear.toLocaleDateString("vi-VN")} · đã mua ${
        c.orderCount
      } đơn`,
    })
  }

  /* ────────────────────────────────────────────────────────────────
   * CỖ MÁY 4 — VIP IM LẶNG  (>90 ngày không mua gì)
   *    KHÔNG BÁN GÌ. Chỉ hỏi thăm. Mục tiêu: GIỮ CHÂN.
   *    Mất 1 VIP = mất nhiều khách thường.
   * ──────────────────────────────────────────────────────────────── */
  const silentVips = await db.customer.findMany({
    where: {
      segment: "VIP",
      lastOrderAt: { not: null, lte: addDays(today, -90) },
    },
    select: {
      id: true,
      name: true,
      lastOrderAt: true,
      totalSpent: true,
      orderCount: true,
    },
  })

  for (const c of silentVips) {
    if (!c.lastOrderAt) continue

    const dueDate = addDays(c.lastOrderAt, 90)
    if (dueDate > horizon) continue

    const days = Math.floor((now - c.lastOrderAt.getTime()) / DAY)

    tasks.push({
      customerId: c.id,
      type: "VIP_SILENT",
      dueDate,
      priority: 1,
      context: `👑 VIP · ${c.orderCount} đơn · ${c.totalSpent.toLocaleString(
        "vi-VN"
      )}đ · im lặng ${days} ngày`,
    })
  }

  /* ────────────────────────────────────────────────────────────────
   * 🆕 CỖ MÁY 5 — CHUỖI HỎI THĂM SAU BÁN  (3 ngày · 3 tháng · 9 tháng)
   *
   *   📞 3 NGÀY  — CỬA SỔ PHÁT HIỆN MÁY LỖI. Quan trọng nhất cả bộ.
   *                Lỗi tìm ra ngày 3 → đổi máy, khách cảm kích.
   *                Lỗi tìm ra ngày 30 → khách đã bực, đã kể bạn bè, đã review 1 sao.
   *                Tiện thể chào phụ kiện (gộp luôn cỗ máy "phụ kiện" cũ,
   *                tránh gọi 2 lần trong 1 tuần → khách thấy phiền).
   *
   *   ⭐ 3 THÁNG — Máy đã ổn, khách hài lòng nhất. KHÔNG BÁN GÌ.
   *                Xin ĐÁNH GIÁ GOOGLE + KHÁCH GIỚI THIỆU.
   *                Đây là nguồn khách mới rẻ nhất tồn tại.
   *
   *   🔋 9 THÁNG — Pin bắt đầu chai. Mời kiểm tra pin MIỄN PHÍ.
   *                Cớ khác hẳn cuộc gọi "sắp hết BH" ở tháng 11 → không trùng lặp.
   *                Mục đích ngầm: gieo hạt cho việc đổi máy ở tháng 18.
   * ──────────────────────────────────────────────────────────────── */
  const followUpOrders = await db.order.findMany({
    where: {
      type: "SALE",
      cancelledAt: null,
      customerId: { not: null },
      items: { some: { unitId: { not: null } } }, // chỉ đơn CÓ MÁY
      createdAt: { gte: addMonths(today, -10) }, // trong 10 tháng đổ lại
    },
    include: {
      items: {
        include: { product: { select: { name: true } } },
      },
    },
  })

  const FOLLOW_UP_MILESTONES = [
    { days: 3, type: "FOLLOW_UP_3D" as const, priority: 1 },
    { days: 90, type: "FOLLOW_UP_3M" as const, priority: 3 },
    { days: 270, type: "FOLLOW_UP_9M" as const, priority: 2 },
  ]

  for (const o of followUpOrders) {
    const deviceItem = o.items.find((i) => i.unitId)
    if (!deviceItem) continue

    const hasAccessory = o.items.some((i) => !i.unitId)
    const deviceName = deviceItem.product.name

    for (const ms of FOLLOW_UP_MILESTONES) {
      const dueDate = addDays(o.createdAt, ms.days)

      if (dueDate > horizon) continue // chưa tới lúc
      if (dueDate < addDays(today, -14)) continue // đã trôi qua quá lâu → bỏ

      let context = ""
      if (ms.type === "FOLLOW_UP_3D") {
        context =
          `${deviceName} · mua ${o.createdAt.toLocaleDateString("vi-VN")} · ` +
          (hasAccessory
            ? "đã mua phụ kiện"
            : "⚠️ CHƯA mua ốp/cường lực — chào thêm")
      } else if (ms.type === "FOLLOW_UP_3M") {
        context = `${deviceName} · dùng 3 tháng · xin ĐÁNH GIÁ + GIỚI THIỆU`
      } else {
        context = `${deviceName} · dùng 9 tháng · mời kiểm tra PIN miễn phí`
      }

      tasks.push({
        customerId: o.customerId!,
        branchId: o.branchId,
        unitId: deviceItem.unitId,
        type: ms.type,
        dueDate,
        priority: ms.priority,
        context,
      })
    }
  }

  /* ────────────────────────────────────────────────────────────────
   * GHI VÀO DB — skipDuplicates dựa trên @@unique([customerId,type,dueDate])
   * ──────────────────────────────────────────────────────────────── */
  if (tasks.length === 0) {
    return { success: true, created: 0, scanned: 0 }
  }

  const result = await db.careTask.createMany({
    data: tasks,
    skipDuplicates: true, // 🔑 chạy 100 lần cũng không sinh trùng
  })

  // Dọn việc quá cũ chưa ai làm (>60 ngày) → tránh danh sách phình mãi
  // ⚠️ TRỪ việc ĐÒI NỢ — nợ không được phép "hết hạn" rồi biến mất.
  //    Tiền vẫn ở ngoài đường thì việc vẫn phải nằm đó.
  await db.careTask.updateMany({
    where: {
      status: "OPEN",
      dueDate: { lt: addDays(today, -60) },
      type: { not: "DEBT_OVERDUE" }, // 🆕
    },
    data: { status: "SKIPPED" },
  })

  return { success: true, created: result.count, scanned: tasks.length }
}

/* ==========================================================================
 * 2. DANH SÁCH VIỆC HÔM NAY — màn hình chính của CSKH
 * ========================================================================== */
export async function getCareTasks(params?: { type?: string }) {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return []

  const scoped = await getScopedBranchIds()
  const today = startOfDay(new Date())

  const list = await db.careTask.findMany({
    where: {
      status: "OPEN",
      dueDate: { lte: today }, // chỉ việc ĐÃ ĐẾN HẠN GỌI
      ...(params?.type ? { type: params.type as any } : {}),
      ...(scoped !== null
        ? { OR: [{ branchId: { in: scoped } }, { branchId: null }] }
        : {}),
    },
    include: {
      customer: {
        select: {
          id: true,
          name: true,
          phone: true,
          segment: true,
          totalSpent: true,
          orderCount: true,
          facebook: true,
          note: true,
          totalDebt: true, // 🆕 CSKH thấy ngay khách đang nợ bao nhiêu
          overdueDebt: true, // 🆕
        },
      },
    },
    orderBy: [{ priority: "asc" }, { dueDate: "asc" }], // priority 0 = đòi nợ lên đầu
    take: 100,
  })

  const now = Date.now()
  return list.map((t) => ({
    id: t.id,
    type: t.type,
    priority: t.priority,
    context: t.context,
    dueDate: t.dueDate,
    orderId: t.orderId, // 🆕 để CSKH bấm thẳng vào đơn nợ
    daysWaiting: Math.floor((now - t.dueDate.getTime()) / DAY),
    customer: t.customer,
  }))
}

/* ==========================================================================
 * 3. GHI NHẬN ĐÃ GỌI — không ghi = không đo được = không cải thiện được
 * ========================================================================== */
export async function completeCareTask(data: {
  taskId: string
  channel: "CALL" | "ZALO" | "SMS" | "IN_STORE"
  outcome:
    | "NO_ANSWER"
    | "INTERESTED"
    | "NOT_NOW"
    | "REFUSED"
    | "CONVERTED"
  content: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return { error: "Không có quyền" }

  try {
    const task = await db.careTask.findUnique({
      where: { id: data.taskId },
      include: { customer: { select: { name: true, phone: true } } },
    })
    if (!task) return { error: "Không tìm thấy việc này" }
    if (task.status !== "OPEN") return { error: "Việc này đã xử lý rồi" }

    await db.$transaction(async (tx) => {
      await tx.interaction.create({
        data: {
          customerId: task.customerId,
          careTaskId: task.id,
          staffId,
          channel: data.channel,
          purpose: task.type,
          content: data.content?.trim() || "(không ghi chú)",
          outcome: data.outcome,
        },
      })

      // KHÔNG NGHE MÁY → không đóng việc, hẹn gọi lại sau 2 ngày
      if (data.outcome === "NO_ANSWER") {
        await tx.careTask.update({
          where: { id: task.id },
          data: { dueDate: addDays(new Date(), 2) },
        })
      } else {
        await tx.careTask.update({
          where: { id: task.id },
          data: { status: "DONE", doneAt: new Date(), doneById: staffId },
        })
      }
    })

    await logAction({
      action: "CARE_CALL",
      targetType: "CareTask",
      targetId: task.id,
      detail: `${task.type} · ${task.customer.name ?? "—"} ${
        task.customer.phone
      } · ${data.channel} · ${data.outcome}`,
    })

    revalidatePath("/care")
    revalidatePath(`/customers/${task.customerId}`)
    return { success: true, outcome: data.outcome }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. BỎ QUA VIỆC
 *
 * ⚠️ KHÔNG cho bỏ qua việc ĐÒI NỢ.
 *    Bỏ qua = khoản nợ biến mất khỏi tầm mắt vĩnh viễn. Tiền mất, không ai biết.
 *    Muốn nó biến mất thì chỉ có 1 cách: THU ĐƯỢC TIỀN (qua /debts).
 * ========================================================================== */
export async function skipCareTask(taskId: string, reason?: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string

  const task = await db.careTask.findUnique({
    where: { id: taskId },
    select: { type: true },
  })
  if (!task) return { error: "Không tìm thấy việc này" }

  // 🆕 CHỐT CHẶN
  if (task.type === "DEBT_OVERDUE") {
    return {
      error:
        "Không thể bỏ qua việc ĐÒI NỢ. Khoản nợ chỉ biến mất khi THU ĐƯỢC TIỀN. " +
        "Nếu khách không nghe máy, hãy chọn '📵 Không nghe' — hệ thống sẽ nhắc lại sau 2 ngày.",
    }
  }

  await db.careTask.update({
    where: { id: taskId },
    data: { status: "SKIPPED", doneAt: new Date(), doneById: staffId },
  })

  await logAction({
    action: "CARE_SKIP",
    targetType: "CareTask",
    targetId: taskId,
    detail: `Bỏ qua việc CSKH${reason ? " · " + reason : ""}`,
  })

  revalidatePath("/care")
  return { success: true }
}

/* ==========================================================================
 * 5. BÁO CÁO CSKH — con số DUY NHẤT chứng minh CRM đáng tiền
 * ========================================================================== */
export async function getCareStats(days = 30) {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER", "CSKH"].includes(role)) return null

  const from = addDays(startOfDay(new Date()), -days)

  const interactions = await db.interaction.findMany({
    where: { createdAt: { gte: from } },
    include: { staff: { select: { id: true, name: true } } },
  })

  const openCount = await db.careTask.count({
    where: { status: "OPEN", dueDate: { lte: startOfDay(new Date()) } },
  })

  const byStaff = new Map<
    string,
    { name: string; calls: number; converted: number; interested: number }
  >()

  for (const i of interactions) {
    const s = byStaff.get(i.staff.id) ?? {
      name: i.staff.name,
      calls: 0,
      converted: 0,
      interested: 0,
    }
    s.calls++
    if (i.outcome === "CONVERTED") s.converted++
    if (i.outcome === "INTERESTED") s.interested++
    byStaff.set(i.staff.id, s)
  }

  const totalCalls = interactions.length
  const converted = interactions.filter((i) => i.outcome === "CONVERTED").length

  // 🆕 Riêng đòi nợ: CONVERTED = THU ĐƯỢC TIỀN, không phải chốt đơn
  const debtCalls = interactions.filter(
    (i) => i.purpose === "DEBT_OVERDUE" || i.purpose === "DEBT_DUE_SOON"
  )
  const debtCollected = debtCalls.filter((i) => i.outcome === "CONVERTED").length

  return {
    days,
    openCount,
    totalCalls,
    converted,
    conversionRate:
      totalCalls > 0 ? Math.round((converted / totalCalls) * 100) : 0,
    // 🆕 hiệu quả đòi nợ
    debtCalls: debtCalls.length,
    debtCollected,
    debtRate:
      debtCalls.length > 0
        ? Math.round((debtCollected / debtCalls.length) * 100)
        : 0,
    staff: Array.from(byStaff.entries())
      .map(([id, s]) => ({
        staffId: id,
        ...s,
        rate: s.calls > 0 ? Math.round((s.converted / s.calls) * 100) : 0,
      }))
      .sort((a, b) => b.converted - a.converted),
  }
}

/* ==========================================================================
 * 6. GHI NHẬN LIÊN HỆ TỰ PHÁT — không gắn với CareTask nào
 *
 *    Vì sao cần: khách gọi ĐẾN hỏi giá, hoặc CSKH chủ động gọi ngoài
 *    danh sách việc. Nếu không ghi lại được, những cuộc này biến mất khỏi
 *    lịch sử — và lần sau người khác gọi lại hỏi đúng câu đã hỏi rồi.
 * ========================================================================== */
export async function logManualInteraction(data: {
  customerId: string
  channel: "CALL" | "ZALO" | "SMS" | "IN_STORE"
  outcome: "NO_ANSWER" | "INTERESTED" | "NOT_NOW" | "REFUSED" | "CONVERTED"
  content: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return { error: "Không có quyền" }

  if (!data.content?.trim()) {
    return { error: "Phải ghi nội dung đã trao đổi với khách" }
  }

  try {
    await db.interaction.create({
      data: {
        customerId: data.customerId,
        careTaskId: null,
        staffId,
        channel: data.channel,
        purpose: "MANUAL",
        content: data.content.trim(),
        outcome: data.outcome,
      },
    })

    await logAction({
      action: "CARE_CALL",
      targetType: "Customer",
      targetId: data.customerId,
      detail: `Liên hệ tự phát · ${data.channel} · ${data.outcome} · ${data.content.trim()}`,
    })

    revalidatePath(`/customers/${data.customerId}`)
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 7. GHI CHÚ VỀ KHÁCH — thứ nhân viên hay cần nhất mà CRM hay quên làm
 *    "Khách khó tính, thích trả giá" · "Chỉ dùng Samsung" · "Con hay làm rơi máy"
 * ========================================================================== */
export async function updateCustomerNote(customerId: string, note: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return { error: "Không có quyền" }

  await db.customer.update({
    where: { id: customerId },
    data: { note: note.trim() || null },
  })

  revalidatePath(`/customers/${customerId}`)
  return { success: true }
}

/* ==========================================================================
 * 8. 🆕 QUÉT VIỆC BẰNG TAY — nút bấm cho chủ shop
 *
 *    Cron chạy 7h sáng. Nhưng vừa bán nợ xong, hoặc vừa sửa hạn trả,
 *    chủ shop muốn thấy việc NGAY — không đợi tới mai.
 *
 *    ⚠️ generateCareTasks() bản thân nó KHÔNG kiểm tra quyền (vì cron gọi vào
 *    không có session). Nên phải bọc lại bằng hàm có kiểm tra quyền này.
 *    Đừng gọi thẳng generateCareTasks() từ giao diện.
 * ========================================================================== */
export async function runCareScan() {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string

  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) {
    return { error: "Chỉ Chủ shop / Quản trị / Quản lý được quét việc" }
  }

  const result = await generateCareTasks()

  await logAction({
    action: "CARE_SCAN",
    targetType: "CareTask",
    detail: `Quét việc bằng tay · sinh ${result.created} việc mới`,
  })

  revalidatePath("/care")
  revalidatePath("/dashboard")
  return { success: true, created: result.created, scanned: result.scanned }
}