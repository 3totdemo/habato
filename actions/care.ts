"use server"

import { db } from "@/lib/db"
import { formatDate } from "@/lib/utils"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { parseRange } from "@/lib/date-range"
import {
  EXPIRE_WARN_DAYS,
  MIN_REDEEM_POINTS,
  pointsToVnd,
} from "@/lib/points"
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
/** 🆕 00:00 HÔM NAY THEO GIỜ VIỆT NAM (trả về mốc UTC tương ứng).
 *
 *  Máy chủ Vercel chạy giờ UTC. setHours(0,0,0,0) ở trên cắt theo giờ MÁY CHỦ,
 *  nên "hôm nay" của nó bắt đầu lúc 7h sáng giờ VN — mọi việc nhân viên làm
 *  từ 0h đến 7h sáng bị tính sang HÔM QUA, thanh tiến độ đứng im.
 *  Hàm này cắt đúng theo ngày Việt Nam. */
function startOfDayVN(now: Date = new Date()): Date {
  const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000) // dời sang giờ VN
  vn.setUTCHours(0, 0, 0, 0) // cắt về 00:00 giờ VN
  return new Date(vn.getTime() - 7 * 60 * 60 * 1000) // đổi lại mốc UTC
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
export async function generateCareTasks(cronSecret?: string) {
  /* 🔒 VÁ 21/07 — hàm này quét TOÀN BỘ đơn hàng, phiếu, khách (rất nặng)
   * và GHI hàng loạt việc mới. Không chặn thì ai cũng gọi liên tục được,
   * database sập trong vài phút. Cron chạy không có phiên nên cho mã bí mật. */
  if (!cronSecret || cronSecret !== process.env.CRON_SECRET) {
    const session = await auth()
    if (!session?.user) return { created: 0, error: "Không có quyền" }
  }
  const today = startOfDay(new Date())
  const horizon = addDays(today, LOOKAHEAD_DAYS)
  const now = Date.now()

  type NewTask = {
    customerId: string
    branchId?: string | null
    unitId?: string | null
    orderId?: string | null // 🆕 đơn nợ liên quan (việc đòi nợ)
    invoiceKind?: any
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
          )} NGÀY (${formatDate(o.dueDate!)}) · ` + money,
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
      context: `${it.product.name} · hết BH sau ${daysLeft} ngày (${formatDate(it.warrantyEnd)}) · IMEI ${it.unit?.imei ?? "—"}`,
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
      context: `${it.product.name} · đã dùng ${months} tháng · mua ${formatDate(it.order.createdAt)} · IMEI ${it.unit?.imei ?? "—"}`,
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

    // Trích ngày & tháng sinh theo GIỜ VIỆT NAM (server Vercel chạy UTC)
    const p = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
    }).formatToParts(new Date(c.birthday))
    const bMonth = Number(p.find((x) => x.type === "month")!.value) - 1
    const bDay = Number(p.find((x) => x.type === "day")!.value)

    let thisYear = startOfDay(new Date(today.getFullYear(), bMonth, bDay))
    if (thisYear < addDays(today, -1)) {
      thisYear = startOfDay(new Date(today.getFullYear() + 1, bMonth, bDay))
    }

    const dueDate = addDays(thisYear, -3) // nhắn trước 3 ngày
    if (dueDate > horizon) continue
    if (dueDate < addDays(today, -7)) continue // đã trôi qua quá lâu

    tasks.push({
      customerId: c.id,
      type: "BIRTHDAY",
      dueDate,
      priority: 2,
      context: `🎂 Sinh nhật ${formatDate(thisYear)} · đã mua ${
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
      createdAt: { gte: addMonths(today, -10) }, // trong 10 tháng đổ lại
      // 🔴 SỬA 20/07: bản cũ ép "items có unitId" → hoá đơn SỬA CHỮA xuất từ
      //    Care+ bị loại sạch, vì dòng hàng của nó là DỊCH VỤ (unitId = null),
      //    nhất là máy lạ khách mang tới thì không có ProductUnit nào cả.
      //    Hậu quả: khách sửa xong KHÔNG AI GỌI HỎI THĂM.
      OR: [
        { items: { some: { unitId: { not: null } } } }, // đơn có máy
        { invoiceKind: { in: ["REPAIR", "WARRANTY"] } }, // đơn sửa / bảo hành
      ],
    },
    include: {
      items: {
        include: { product: { select: { name: true } } },
      },
      warranties: {
        select: { returnedAt: true },
        orderBy: { receivedAt: "desc" },
      },
    },
  })

  /* 🆕 PHIẾU CARE+ GẮN VỚI HOÁ ĐƠN THU TIỀN.
   *    collectRepairPayment() nối phiếu với hoá đơn qua cột `paidOrderId`,
   *    KHÔNG phải `orderId` (cột đó đang giữ đơn bán máy gốc — ghi đè là mất
   *    lịch sử ai bán con máy này). Nên phải tra riêng ở đây.
   *    Lấy luôn tên máy để đặt câu hỏi cho đúng: máy lạ không có trong kho. */
  const paidOrderIds = followUpOrders.map((o) => o.id)
  const paidWarranties = paidOrderIds.length
    ? await db.warranty.findMany({
        where: { paidOrderId: { in: paidOrderIds } } ,
        select: {
          paidOrderId: true,
          returnedAt: true,
          unitId: true,
          deviceName: true,
          solution: true,
          unit: { select: { product: { select: { name: true } } } },
        } ,
      })
    : []
  const wByOrder = new Map<string, any>(
    paidWarranties.map((w: any) => [w.paidOrderId as string, w])
  )

  // priority 1 = gọi trước. Việc 3 ngày luôn ưu tiên — bắt lỗi sớm còn cứu được.
    const FOLLOW_UP_MILESTONES = [
    { days: 3, type: "FOLLOW_UP_3D" as const, priority: 1 },
    { days: 90, type: "FOLLOW_UP_3M" as const, priority: 3 },
    { days: 270, type: "FOLLOW_UP_9M" as const, priority: 2 },
  ]

 for (const o of followUpOrders) {
    const deviceItem = o.items.find((i) => i.unitId)
    const careW = wByOrder.get(o.id) // phiếu Care+ đã thu tiền qua đơn này

    // 🔴 SỬA 20/07: bản cũ `if (!deviceItem) continue` → loại sạch hoá đơn
    //    sửa chữa. Giờ chỉ bỏ qua khi KHÔNG có máy VÀ cũng KHÔNG có phiếu Care+.
    if (!deviceItem && !careW) continue

    const hasAccessory = o.items.some((i) => !i.unitId && i.unitId !== undefined)
    // Tên máy: ưu tiên máy trong đơn → máy của phiếu Care+ → tên máy lạ
    const deviceName =
      deviceItem?.product.name ??
      careW?.unit?.product?.name ??
      careW?.deviceName ??
      "máy khách mang tới"

    // 🆕 LOẠI HOÁ ĐƠN — thứ quyết định nhân viên nói CÂU GÌ khi khách nhấc máy.
    //    Không có nó, CSKH hỏi "máy mới dùng ổn không ạ" với người vừa đi SỬA MÀN.
    const kind = (o as any).invoiceKind ?? "NEW_SALE"
    // 🆕 Đơn Bảo hành/Sửa chữa: mốc hỏi thăm tính từ NGÀY TRẢ MÁY, không phải ngày tạo đơn.
    //    Máy chưa trả (còn đang sửa) → chưa gọi hỏi thăm.
    let anchorDate = o.createdAt
    if (kind === "WARRANTY" || kind === "REPAIR") {
      // Tra 2 đường: phiếu nối qua orderId (luồng POS cũ) HOẶC qua
      // paidOrderId (luồng thu tiền khi trả máy ở Care+).
      const returned =
        o.warranties.find((w) => w.returnedAt)?.returnedAt ??
        careW?.returnedAt ??
        null
      if (!returned) continue // máy chưa trả → chưa gọi hỏi thăm
      anchorDate = returned
    }
    const kindTag =
      kind === "REPAIR"
        ? "🔧 SỬA CHỮA"
        : kind === "WARRANTY"
        ? "🛡️ BẢO HÀNH"
        : "🛍️ MUA MỚI"

    for (const ms of FOLLOW_UP_MILESTONES) {
      const dueDate = addDays(anchorDate, ms.days)

      if (dueDate > horizon) continue // chưa tới lúc
      if (dueDate < addDays(today, -14)) continue // đã trôi qua quá lâu → bỏ

      let context = ""
      if (ms.type === "FOLLOW_UP_3D") {
        if (kind === "REPAIR") {
          // 🆕 Nhét NỘI DUNG ĐÃ SỬA vào kịch bản. Hỏi "máy có ổn không" chung
          //    chung thì khách không nhớ; hỏi "màn thay hôm trước còn ngon
          //    không" thì khách biết ngay shop có theo dõi thật.
          const daSua = careW?.solution?.trim()
          context =
            `${kindTag} · ${deviceName} · sửa ${anchorDate.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · ` +
            (daSua ? `ĐÃ LÀM: ${daSua} · ` : "") +
            `HỎI: chỗ đã sửa có bị lại không? · ⛔ KHÔNG chào máy mới`
        } else if (kind === "WARRANTY") {
          context =
            `${kindTag} · ${deviceName} · bảo hành ${formatDate(o.createdAt)} · ` +
            `⚠️ KHÁCH DỄ MẤT NHẤT — họ đã có trải nghiệm xấu · ⛔ KHÔNG bán gì`
        } else {
          context =
            `${kindTag} · ${deviceName} · mua ${formatDate(o.createdAt)} · ` +
            (hasAccessory ? "đã mua phụ kiện" : "⚠️ CHƯA mua ốp/cường lực — chào thêm")
        }
      } else if (ms.type === "FOLLOW_UP_3M") {
        context =
          kind === "NEW_SALE"
            ? `${kindTag} · ${deviceName} · dùng 3 tháng · xin ĐÁNH GIÁ + GIỚI THIỆU`
            : `${kindTag} · ${deviceName} · 3 tháng sau khi ${
                kind === "REPAIR" ? "sửa" : "bảo hành"
              } · hỏi máy còn ổn không`
      } else {
        context = `${kindTag} · ${deviceName} · dùng 9 tháng · mời kiểm tra PIN miễn phí`
      }

      tasks.push({
        customerId: o.customerId!,
        branchId: o.branchId,
        unitId: deviceItem?.unitId ?? careW?.unitId ?? null,
        orderId: o.id,
        invoiceKind: kind as any, 
        type: ms.type,
        dueDate,
        priority: ms.priority,
        context,
      })
    }
  }

  /* ────────────────────────────────────────────────────────────────
   * 🆕 HỎI THĂM SAU SỬA — QUÉT THẲNG TỪ PHIẾU CARE+
   *
   * Vì sao cần thêm nhánh này dù đã có nhánh quét theo ĐƠN HÀNG ở trên:
   *   Phiếu Care+ đóng TRƯỚC khi có chức năng "Thu tiền khi trả máy" thì
   *   KHÔNG có hoá đơn nào cả — nhánh trên không nhìn thấy, khách sửa xong
   *   không ai gọi hỏi thăm. Và về bản chất, mốc hỏi thăm phải tính từ
   *   "ĐÃ TRẢ MÁY CHO KHÁCH", không phải từ "có hoá đơn".
   *
   * Trùng lặp với nhánh trên KHÔNG sao: cùng khách + cùng loại việc + cùng
   * ngày hẹn → @@unique([customerId,type,dueDate]) tự loại, skipDuplicates lo.
   * ──────────────────────────────────────────────────────────────── */
  try {
    const doneRepairs = await db.warranty.findMany({
      where: {
        returnedAt: { not: null, gte: addMonths(today, -10) },
        customerId: { not: undefined },
      },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        unitId: true,
        kind: true,
        returnedAt: true,
        deviceName: true,
        solution: true,
        unit: { select: { product: { select: { name: true } } } },
      },
    })

    for (const w of doneRepairs) {
      if (!w.customerId || !w.returnedAt) continue
      const ten =
        w.unit?.product?.name ?? w.deviceName ?? "máy khách mang tới"
      const laBH = w.kind === "WARRANTY"
      const tag = laBH ? "🛡️ BẢO HÀNH" : "🔧 SỬA CHỮA"
      const ngay = w.returnedAt.toLocaleDateString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      })
      const daLam = w.solution?.trim()

      for (const ms of [
        { days: 3, type: "FOLLOW_UP_3D" as const, priority: 1 },
        { days: 90, type: "FOLLOW_UP_3M" as const, priority: 3 },
      ]) {
        const dueDate = addDays(w.returnedAt, ms.days)
        if (dueDate > horizon) continue
        if (dueDate < addDays(today, -14)) continue

        tasks.push({
          customerId: w.customerId,
          branchId: w.branchId,
          unitId: w.unitId,
          orderId: null,
          invoiceKind: (laBH ? "WARRANTY" : "REPAIR") as any,
          type: ms.type,
          dueDate,
          priority: ms.priority,
          context:
            ms.days === 3
              ? `${tag} · ${ten} · trả máy ${ngay} · ` +
                (daLam ? `ĐÃ LÀM: ${daLam} · ` : "") +
                `HỎI: chỗ đã sửa có bị lại không? · ⛔ KHÔNG chào máy mới`
              : `${tag} · ${ten} · 3 tháng sau khi ${laBH ? "bảo hành" : "sửa"} · hỏi máy còn ổn không`,
        })
      }
    }
  } catch (e) {
    console.error("Sinh việc hỏi thăm sau sửa lỗi:", e)
  }

  /* ────────────────────────────────────────────────────────────────
   * 🆕 ĐƠN ĐẶT TRƯỚC — 4 mốc bám sát khách
   *
   * Khách nhắn tin hỏi → cọc → chờ hàng → đến lấy. Mỗi chặng có một lý do
   * để liên hệ. Không có hệ thống đẩy việc thì nhân viên chỉ nhớ được vài
   * khách, số còn lại rơi rụng — mà đó là những khách ĐÃ ĐƯA TIỀN.
   * ──────────────────────────────────────────────────────────────── */
  try {
    const resList = await db.reservation.findMany({
      where: {
        status: { in: ["CONSULTING", "DEPOSITED", "READY", "EXPIRED"] },
      },
      select: {
        id: true,
        code: true,
        customerId: true,
        branchId: true,
        status: true,
        wantNote: true,
        quotedPrice: true,
        depositTotal: true,
        refundTotal: true,
        holdUntil: true,
        createdAt: true,
      },
    })

    for (const r of resList) {
      const conCoc = r.depositTotal - r.refundTotal
      const tien = conCoc > 0 ? ` · đã cọc ${conCoc.toLocaleString("vi-VN")}đ` : ""
      const base = `📅 ĐƠN ĐẶT ${r.code} · ${r.wantNote}${tien}`

      // ① HÀNG VỀ RỒI — việc gấp nhất, hẹn NGAY hôm nay
      if (r.status === "READY") {
        tasks.push({
          customerId: r.customerId,
          branchId: r.branchId,
          unitId: null,
          orderId: null,
          invoiceKind: null,
          type: "RES_READY" as any,
          dueDate: today,
          priority: 1, // ngang mức đòi nợ — khách đã trả tiền trước
          context: `${base} · HÀNG ĐÃ VỀ — MỜI KHÁCH ĐẾN LẤY NGAY`,
        })
        continue // đã có việc gấp thì thôi các việc khác
      }

      // ② SẮP HẾT HẠN GIỮ — nhắc trước 2 ngày
      if (r.holdUntil && conCoc > 0) {
        const nhac = addDays(r.holdUntil, -2)
        if (nhac <= horizon && nhac >= addDays(today, -14)) {
          tasks.push({
            customerId: r.customerId,
            branchId: r.branchId,
            unitId: null,
            orderId: null,
            invoiceKind: null,
            type: "RES_EXPIRING" as any,
            dueDate: nhac < today ? today : nhac,
            priority: 2,
            context:
              `${base} · GIỮ TỚI ${r.holdUntil.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` +
              ` · nhắc khách ghé hoặc xin gia hạn`,
          })
        }
      }

      // ③ ĐÃ CỌC, ĐANG TÌM HÀNG — báo tiến độ mỗi 3 ngày
      if (r.status === "DEPOSITED") {
        const soNgay = Math.floor(
          (today.getTime() - startOfDay(r.createdAt).getTime()) / DAY
        )
        if (soNgay >= 3 && soNgay % 3 === 0) {
          tasks.push({
            customerId: r.customerId,
            branchId: r.branchId,
            unitId: null,
            orderId: null,
            invoiceKind: null,
            type: "RES_PROGRESS" as any,
            dueDate: today,
            priority: 4,
            context: `${base} · đặt ${soNgay} ngày trước · BÁO TIẾN ĐỘ để khách yên tâm`,
          })
        }
      }

      // ④ TƯ VẤN 2 NGÀY CHƯA CHỐT — gọi lại một lần
      if (r.status === "CONSULTING") {
        const nhac = addDays(startOfDay(r.createdAt), 2)
        if (nhac <= horizon && nhac >= addDays(today, -14)) {
          tasks.push({
            customerId: r.customerId,
            branchId: r.branchId,
            unitId: null,
            orderId: null,
            invoiceKind: null,
            type: "RES_NO_DEPOSIT" as any,
            dueDate: nhac,
            priority: 5,
            context:
              `${base} · CHƯA CỌC` +
              (r.quotedPrice > 0
                ? ` · đã báo giá ${r.quotedPrice.toLocaleString("vi-VN")}đ`
                : "") +
              ` · gọi chốt hoặc mời cọc giữ máy`,
          })
        }
      }
    }
  } catch (e) {
    console.error("Sinh việc bám đơn đặt lỗi:", e)
  }

  /* ────────────────────────────────────────────────────────────────
   * 🆕 ĐIỂM SẮP HẾT HẠN — cớ gọi điện tự nhiên nhất
   *
   * Khách có điểm mà không biết là điểm sắp mất. Gọi báo họ = TẶNG QUÀ,
   * không phải chào hàng. Vào shop lấy quà thì thường mua thêm.
   * Chỉ nhắc khách còn đủ điểm để đổi (≥ mức tối thiểu).
   * ──────────────────────────────────────────────────────────────── */
  try {
    const warnFrom = new Date()
    const warnTo = addDays(today, EXPIRE_WARN_DAYS)

    const soon = await db.pointLedger.groupBy({
      by: ["customerId"],
      where: {
        type: "EARN",
        expiresAt: { gt: warnFrom, lte: warnTo },
      },
      _sum: { points: true },
    })

    if (soon.length > 0) {
      const ids = soon.map((r: any) => r.customerId as string)
      const cs = await db.customer.findMany({
        where: { id: { in: ids }, points: { gte: MIN_REDEEM_POINTS } } ,
        select: { id: true, name: true, points: true } ,
      })
      const balance = new Map(cs.map((c: any) => [c.id, c]))

      for (const r of soon) {
        const c: any = balance.get(r.customerId)
        if (!c) continue // số dư không đủ đổi → khỏi làm phiền khách
        const sapMat = r._sum.points ?? 0
        if (sapMat <= 0) continue

        tasks.push({
          customerId: r.customerId,
          branchId: null,
          unitId: null,
          orderId: null,
          invoiceKind: null,
          type: "POINTS_EXPIRING" as any,
          dueDate: today,
          priority: 3,
          context:
            `🎁 ĐIỂM SẮP HẾT HẠN · ${sapMat} điểm ≈ ` +
            `${pointsToVnd(sapMat).toLocaleString("vi-VN")}đ sắp mất trong ` +
            `${EXPIRE_WARN_DAYS} ngày · tổng còn ${c.points} điểm · ` +
            `⛔ ĐÂY LÀ CUỘC GỌI TẶNG QUÀ, KHÔNG PHẢI BÁN HÀNG`,
        })
      }
    }
  } catch (e) {
    console.error("Sinh việc nhắc điểm hết hạn lỗi:", e)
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
export async function getCareTasks(params?: { type?: string; kind?: string })  {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return []

  const scoped = await getScopedBranchIds()
  const today = startOfDay(new Date())

  const isBirthday = params?.type === "BIRTHDAY"

  const list = await db.careTask.findMany({
    where: {
      status: "OPEN",
      // 🎂 Sinh nhật: giữ HÔM QUA (đã qua 1 ngày) → tới 3 ngày tới.
      //    -4 vì ngày nhắc = sinh nhật - 3, nên hôm qua có ngày nhắc = today-4.
      dueDate: isBirthday
        ? { gte: addDays(today, -4), lte: today }
        : { lte: today },
      ...(params?.type ? { type: params.type as any } : {}),
      ...(params?.kind ? { invoiceKind: params.kind as any } : {}),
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
          totalDebt: true,
          overdueDebt: true,
        },
      },
    },
    orderBy: isBirthday
      ? [{ dueDate: "asc" }]
      : [{ priority: "asc" }, { dueDate: "asc" }],
    // Cửa sổ sinh nhật 5 ngày — lấy rộng để sắp xếp đúng, không bị cắt nhầm
    take: isBirthday ? 300 : 100,
  })

  const now = Date.now()
  const todayMs = today.getTime()

  const mapped = list.map((t) => ({
    id: t.id,
    type: t.type,
    priority: t.priority,
    context: t.context,
    dueDate: t.dueDate,
    orderId: t.orderId,
    daysWaiting: Math.floor((now - t.dueDate.getTime()) / DAY),
    customer: t.customer,
  }))

  // 🎂 HÔM NAY lên đầu → sắp tới → sinh nhật HÔM QUA xuống cuối
  if (isBirthday) {
    const rank = (t: (typeof mapped)[number]) => {
      const birthdayMs = t.dueDate.getTime() + 3 * DAY // sinh nhật = ngày nhắc + 3
      const d = Math.round((birthdayMs - todayMs) / DAY) // số ngày tới sinh nhật (âm = đã qua)
      return d >= 0 ? d : 1000 - d // đã qua → đẩy xuống cuối
    }
    mapped.sort((a, b) => rank(a) - rank(b))
  }

  return mapped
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
    revalidatePath("/reports/care") 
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
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/care.ts  ⬇️⬇️⬇️
 *
 * VÌ SAO CẦN:
 *   Anh viết trên giấy: "CSKH — chưa có bộ lọc: sinh nhật · sau 3 ngày ·
 *   sau 3 tháng · sau 9 tháng".
 *
 *   Sự thật: TẤT CẢ ĐÃ CÓ SẴN trong database từ lâu.
 *     • enum CareTaskType đã có: BIRTHDAY · FOLLOW_UP_3D · FOLLOW_UP_3M
 *       · FOLLOW_UP_9M · WARRANTY_END · UPGRADE · VIP_SILENT · DEBT_OVERDUE...
 *     • getCareTasks({ type }) ĐÃ NHẬN THAM SỐ LỌC.
 *
 *   Nhưng trang /care gọi getCareTasks() TRỐNG — không truyền gì.
 *   Dữ liệu nằm đó suốt, không ai lôi ra.
 *
 *   3 hàm dưới đây bù nốt phần còn thiếu:
 *     • getCareTaskCounts()  → đếm việc theo từng loại (để hiện số trên nút lọc)
 *     • getCareReport()      → BÁO CÁO công việc: cuộc gọi · kết quả · VẤN ĐỀ GẶP PHẢI
 *     • findCustomerCare()   → TÌM KHÁCH THEO SĐT ngay trong màn CSKH
 * ========================================================================== */

/* ==========================================================================
 * 10. ĐẾM VIỆC THEO TỪNG LOẠI — để nút lọc hiện số
 * ========================================================================== */
export async function getCareTaskCounts() {
  const session = await auth()
  if (!session?.user) return {}
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return {}

  const scoped = await getScopedBranchIds()
  const today = startOfDay(new Date())

  const rows = await db.careTask.groupBy({
    by: ["type"],
    where: {
      status: "OPEN",
      dueDate: { lte: today },
      ...(scoped !== null
        ? { OR: [{ branchId: { in: scoped } }, { branchId: null }] }
        : {}),
    },
    _count: { _all: true },
  })

  const out: Record<string, number> = {}
  for (const r of rows) out[r.type as string] = r._count._all
  // Đếm thêm theo LOẠI HOÁ ĐƠN
  const kindRows = await db.careTask.groupBy({
    by: ["invoiceKind"],
    where: {
      status: "OPEN",
      dueDate: { lte: today },
      invoiceKind: { not: null },
      ...(scoped !== null
        ? { OR: [{ branchId: { in: scoped } }, { branchId: null }] }
        : {}),
    },
    _count: { _all: true },
  })
  for (const r of kindRows) {
    if (r.invoiceKind) out["KIND_" + r.invoiceKind] = r._count._all
  }
  return out
}

/* ==========================================================================
 * 11. BÁO CÁO CÔNG VIỆC CSKH
 *
 *     Trả lời 3 câu hỏi của chủ shop:
 *       1. Nhân viên gọi bao nhiêu cuộc, chốt được bao nhiêu?
 *       2. LOẠI VIỆC NÀO hiệu quả nhất? (gọi sinh nhật hay gọi đổi máy chốt cao hơn?)
 *       3. 🔴 KHÁCH ĐANG PHÀN NÀN GÌ? — "vấn đề gặp phải"
 *
 *     Câu 3 là câu đắt nhất. Nhân viên gõ nội dung cuộc gọi vào ô "content"
 *     mỗi ngày. Chưa ai từng đọc lại chúng. Đó là tiếng nói của khách hàng
 *     đang nằm chết trong database.
 * ========================================================================== */
export async function getCareReport(params?: { from?: string; to?: string }) {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  // 🆕 CSKH cũng được xem báo cáo công việc của chính mình và cả nhóm
  if (!["OWNER", "ADMIN", "MANAGER", "CSKH"].includes(role)) return null

  // 🆕 Khoảng thời gian do người dùng chọn (?from=&to=).
  //    Không chọn gì → mặc định 30 ngày gần nhất, giữ nguyên hành vi cũ.
  const { from, to, label, isDefault } = parseRange(params?.from, params?.to, 30)

  const list = await db.interaction.findMany({
    where: { createdAt: { gte: from, lte: to } },
    include: {
      staff: { select: { id: true, name: true } },
      customer: { select: { id: true, name: true, phone: true, segment: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  })

  /* ---------- Theo LOẠI VIỆC — loại nào chốt cao nhất? ---------- */
  const byType = new Map<
    string,
    { calls: number; converted: number; interested: number; noAnswer: number }
  >()
  for (const i of list) {
    const k = i.purpose
    const s = byType.get(k) ?? { calls: 0, converted: 0, interested: 0, noAnswer: 0 }
    s.calls++
    if (i.outcome === "CONVERTED") s.converted++
    if (i.outcome === "INTERESTED") s.interested++
    if (i.outcome === "NO_ANSWER") s.noAnswer++
    byType.set(k, s)
  }

  const typeRows = Array.from(byType.entries())
    .map(([type, s]) => ({
      type,
      ...s,
      rate: s.calls > 0 ? Math.round((s.converted / s.calls) * 100) : 0,
      answerRate:
        s.calls > 0 ? Math.round(((s.calls - s.noAnswer) / s.calls) * 100) : 0,
    }))
    .sort((a, b) => b.calls - a.calls)

  /* ---------- 🔴 VẤN ĐỀ GẶP PHẢI — tiếng nói khách hàng ---------- */
  // Cuộc gọi KHÔNG thành công + nhân viên CÓ ghi nội dung.
  // Đây là chỗ khách nói thật: máy lỗi gì, chê giá, đã mua chỗ khác...
  const problems = list
    .filter(
      (i) =>
        ["REFUSED", "NOT_NOW"].includes(i.outcome as string) &&
        i.content &&
        i.content.trim() !== "(không ghi chú)" &&
        i.content.trim().length > 3
    )
    .slice(0, 60)
    .map((i) => ({
      id: i.id,
      customerId: i.customer.id,
      customerName: i.customer.name ?? "—",
      phone: i.customer.phone,
      segment: i.customer.segment as string,
      purpose: i.purpose,
      outcome: i.outcome as string,
      content: i.content,
      staffName: i.staff.name,
      createdAt: i.createdAt,
    }))

  /* ---------- 🟢 CHỐT ĐƠN — nhân viên nói gì mà chốt được? ---------- */
  const wins = list
    .filter((i) => i.outcome === "CONVERTED" && i.content?.trim().length > 3)
    .slice(0, 20)
    .map((i) => ({
      id: i.id,
      customerName: i.customer.name ?? "—",
      phone: i.customer.phone,
      purpose: i.purpose,
      content: i.content,
      staffName: i.staff.name,
      createdAt: i.createdAt,
    }))

  const total = list.length
  const converted = list.filter((i) => i.outcome === "CONVERTED").length
  const noAnswer = list.filter((i) => i.outcome === "NO_ANSWER").length

  /* ---------- 🆕 THEO NHÂN VIÊN — ai gọi nhiều, ai chốt giỏi ---------- */
  const byStaff = new Map<
    string,
    { name: string; calls: number; converted: number; interested: number; noAnswer: number }
  >()
  for (const i of list) {
    const k = i.staff.id
    const v = byStaff.get(k) ?? {
      name: i.staff.name,
      calls: 0,
      converted: 0,
      interested: 0,
      noAnswer: 0,
    }
    v.calls++
    if (i.outcome === "CONVERTED") v.converted++
    if (i.outcome === "INTERESTED") v.interested++
    if (i.outcome === "NO_ANSWER") v.noAnswer++
    byStaff.set(k, v)
  }
  const staffRows = Array.from(byStaff.entries())
    .map(([staffId, v]) => ({
      staffId,
      ...v,
      rate: v.calls > 0 ? Math.round((v.converted / v.calls) * 100) : 0,
      answerRate:
        v.calls > 0 ? Math.round(((v.calls - v.noAnswer) / v.calls) * 100) : 0,
    }))
    .sort((a, b) => b.converted - a.converted || b.calls - a.calls)

  return {
    rangeLabel: isDefault ? "30 ngày qua" : label, // 🆕 hiện đúng khoảng đang xem
    total,
    converted,
    noAnswer,
    conversionRate: total > 0 ? Math.round((converted / total) * 100) : 0,
    answerRate: total > 0 ? Math.round(((total - noAnswer) / total) * 100) : 0,
    typeRows,
    staffRows, // 🆕
    problems,
    wins,
  }
}

/* ==========================================================================
 * 12. TÌM KHÁCH THEO SĐT — ngay trong màn CSKH
 *
 *     Khách gọi vào: "alo em vừa gọi cho anh à?"
 *     Nhân viên gõ SĐT → thấy ngay: khách là ai, mua gì, nợ bao nhiêu,
 *     lần trước ai gọi và nói gì.
 * ========================================================================== */
export async function findCustomerCare(phone: string) {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return null

  const digits = (phone || "").replace(/\D/g, "")
  if (digits.length < 4) return null

  const c = await db.customer.findFirst({
    where: { phone: { contains: digits } },
    select: {
      id: true,
      name: true,
      phone: true,
      birthday: true,
      segment: true,
      totalSpent: true,
      orderCount: true,
      lastOrderAt: true,
      totalDebt: true,
      overdueDebt: true,
      profileScore: true,
      note: true,
    },
  })
  if (!c) return { notFound: true, phone: digits }

  const [openTasks, history] = await Promise.all([
    db.careTask.findMany({
      where: { customerId: c.id, status: "OPEN" },
      orderBy: { dueDate: "asc" },
    }),
    db.interaction.findMany({
      where: { customerId: c.id },
      include: { staff: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ])

  return {
    found: true,
    customer: c,
    openTasks: openTasks.map((t) => ({
      id: t.id,
      type: t.type as string,
      context: t.context,
      dueDate: t.dueDate,
    })),
    history: history.map((h) => ({
      id: h.id,
      channel: h.channel as string,
      purpose: h.purpose,
      outcome: h.outcome as string,
      content: h.content,
      staffName: h.staff.name,
      createdAt: h.createdAt,
    })),
  }
}
/* ==========================================================================
 *  ⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE  actions/care.ts  ⬇️
 *
 *  9. TIẾN ĐỘ HÔM NAY CỦA TÔI — cho "Xong việc hôm nay"
 *
 *  Vì sao cần: sau khi bấm "đã liên hệ", việc chuyển DONE và BIẾN MẤT khỏi
 *  danh sách. Nhân viên không thấy mình vừa làm được gì → mất cảm giác hoàn
 *  thành. Hàm này đếm số RIÊNG của từng người: hôm nay đã xong bao nhiêu,
 *  còn bao nhiêu, gọi mấy cuộc, chốt/thu mấy.
 * ========================================================================== */
export async function getMyCareProgress() {
  const session = await auth()
  if (!session?.user) return null
  const staffId = (session.user as any).id as string
  const role = (session.user as any).role as string
  if (!CARE_ROLES.includes(role)) return null

  const today = startOfDay(new Date())
  // 🆕 Mốc "hôm nay" cho phần ĐO CÔNG NHÂN VIÊN — cắt theo NGÀY VIỆT NAM.
  //    (today ở trên vẫn giữ nguyên vì dueDate được sinh bằng startOfDay,
  //     đổi nó sẽ làm lệch toàn bộ việc đã tạo.)
  const todayVN = startOfDayVN()
  const scoped = await getScopedBranchIds()
  const branchWhere =
    scoped !== null
      ? { OR: [{ branchId: { in: scoped } }, { branchId: null }] }
      : {}

  const [doneToday, remaining, interactionsToday] = await Promise.all([
    // Việc TÔI đã đóng hôm nay (DONE hoặc SKIPPED)
    db.careTask.count({
      where: {
        doneById: staffId,
        doneAt: { gte: todayVN },
        status: { in: ["DONE", "SKIPPED"] },
      },
    }),
    // Việc còn phải làm — đến hạn hôm nay, trong chi nhánh của tôi
    db.careTask.count({
      where: { status: "OPEN", dueDate: { lte: today }, ...branchWhere },
    }),
    // Cuộc TÔI liên hệ hôm nay + kết quả
    db.interaction.findMany({
      where: { staffId, createdAt: { gte: todayVN } },
      select: { outcome: true, purpose: true },
    }),
  ])

  const calls = interactionsToday.length
  const converted = interactionsToday.filter((i) => i.outcome === "CONVERTED").length
  const debtCollected = interactionsToday.filter(
    (i) =>
      i.outcome === "CONVERTED" &&
      (i.purpose === "DEBT_OVERDUE" || i.purpose === "DEBT_DUE_SOON")
  ).length

  const total = doneToday + remaining
  return {
    doneToday,
    remaining,
    total,
    percent: total > 0 ? Math.round((doneToday / total) * 100) : 100,
    allDone: remaining === 0,
    calls,
    converted,
    debtCollected,
  }
}
