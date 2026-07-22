"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import {
  calcEarnedPoints,
  calcReferralPoints,
  pointExpiryDate,
  pointsToVnd,
  REFERRAL_HOLD_DAYS,
  REFERRAL_MAX_PER_MONTH,
} from "@/lib/points"
import type { Prisma } from "@prisma/client"

/**
 * ============================================================================
 * TÍCH ĐIỂM — TẦNG XỬ LÝ
 * ----------------------------------------------------------------------------
 * NGUYÊN TẮC SỐNG CÒN:
 *   Số dư điểm (customers.points) KHÔNG BAO GIỜ được sửa trực tiếp.
 *   Mọi thay đổi phải ghi một dòng vào SỔ CÁI (point_ledger) rồi gọi
 *   recalcPoints() cộng lại từ sổ. Điểm quy ra tiền — lệch một đồng cũng
 *   phải truy được lệch từ dòng nào.
 *
 * 3 CỬA CỘNG ĐIỂM:
 *   1. Bán hàng ở POS            → createOrder()
 *   2. Thu tiền sửa ở Care+      → collectRepairPayment()
 *   3. Giới thiệu khách mới      → awardReferral() (giữ 7 ngày mới cộng)
 *
 * 2 CỬA THU HỒI:
 *   1. Huỷ đơn        → thu hồi TOÀN BỘ
 *   2. Trả hàng       → thu hồi THEO TỶ LỆ tiền đã hoàn
 * ============================================================================
 */

type Tx = Prisma.TransactionClient

/* ══════════════════════════════════════════════════════════════════════════
 * 🔒 CHỐT CHẶN BẮT BUỘC — VÁ 21/07/2026
 *
 * LỖ HỔNG ĐÃ CÓ:
 *   Next.js biến MỌI hàm `export async` trong file "use server" thành một
 *   ĐIỂM GỌI CÔNG KHAI. Các hàm dưới đây em viết như hàm nội bộ (chỉ định
 *   gọi từ createOrder / cron), nhưng thực tế bất kỳ ai mở DevTools cũng gọi
 *   thẳng được — mà chúng GHI THẲNG vào sổ điểm.
 *
 *   Nguy hiểm nhất:
 *     • setReferrerByPhone → gán người giới thiệu tuỳ ý rồi ăn điểm thưởng
 *     • releaseHeldReferrals → mở khoá điểm sớm, vượt qua hạn giữ 7 ngày
 *     • revokePointsForOrder → xoá sạch điểm của khách khác
 *
 * CÁCH VÁ: mọi hàm ghi đều phải qua requireStaff(). Riêng 2 hàm chạy theo
 * lịch (cron chạy KHÔNG có phiên đăng nhập) thì cho phép kèm mã bí mật.
 * ══════════════════════════════════════════════════════════════════════════ */

async function requireStaff() {
  const session = await auth()
  if (!session?.user) throw new Error("Không có quyền thực hiện thao tác này")
  return session
}

/** Dành cho việc chạy theo lịch: hoặc có phiên đăng nhập, hoặc đúng mã cron */
async function requireStaffOrCron(cronSecret?: string) {
  if (cronSecret && cronSecret === process.env.CRON_SECRET) return true
  const session = await auth()
  if (!session?.user) throw new Error("Không có quyền thực hiện thao tác này")
  return true
}

/* ==========================================================================
 * 1. TÍNH LẠI SỐ DƯ TỪ SỔ CÁI — nguồn sự thật duy nhất
 * ========================================================================== */
export async function recalcPoints(customerId: string, tx?: Tx) {
  await requireStaff()
  const client: any = tx ?? db
  const now = new Date()

  // Điểm giới thiệu đang bị GIỮ (chưa qua 7 ngày) chưa được tính vào số dư
  const rows = await client.pointLedger.findMany({
    where: {
      customerId,
      OR: [{ holdUntil: null }, { holdUntil: { lte: now } }],
    },
    select: { points: true },
  })

  const balance = rows.reduce((s: number, r: any) => s + r.points, 0)

  await client.customer.update({
    where: { id: customerId },
    data: { points: Math.max(0, balance) },
  })

  return Math.max(0, balance)
}

/* ==========================================================================
 * 2. TÁCH TIỀN MÁY / TIỀN PHỤ KIỆN CỦA MỘT ĐƠN
 *
 *    Máy và phụ kiện hưởng 2 tỷ lệ khác nhau (300k vs 100k một điểm) nên
 *    phải tách. Giảm giá và phần đổi điểm được PHÂN BỔ THEO TỶ LỆ, không
 *    trừ dồn vào một bên — trừ dồn vào máy thì khách mất điểm oan.
 * ========================================================================== */
async function splitOrderAmount(orderId: string, tx?: Tx) {
  const client: any = tx ?? db
  const order = await client.order.findUnique({
    where: { id: orderId },
    include: { items: { include: { product: { select: { hasImei: true } } } } },
  })
  if (!order) return null

  let device = 0
  let service = 0
  for (const it of order.items) {
    const line = it.price * it.qty
    if (it.product?.hasImei) device += line
    else service += line
  }

  const gross = device + service
  // Trừ giảm giá + phần khách trả bằng điểm. Không trừ thì khách đổi điểm
  // mua hàng rồi lại được cộng điểm — vòng lặp tự sinh.
  const deduction = (order.discount ?? 0) + (order.pointsValue ?? 0)

  if (gross <= 0) return { order, device: 0, service: 0 }

  const netDevice = Math.max(0, Math.round(device - (deduction * device) / gross))
  const netService = Math.max(0, Math.round(service - (deduction * service) / gross))

  return { order, device: netDevice, service: netService }
}

/* ==========================================================================
 * 3. CỘNG ĐIỂM CHO MỘT ĐƠN
 *    Gọi NGAY SAU khi tạo đơn, bên trong cùng giao dịch nếu có.
 * ========================================================================== */
export async function earnPointsForOrder(orderId: string, tx?: Tx) {
  await requireStaff()
  const client: any = tx ?? db

  const split = await splitOrderAmount(orderId, tx)
  if (!split) return { points: 0 }
  const { order, device, service } = split

  if (!order.customerId) return { points: 0 } // khách lẻ → không tích
  if (order.cancelledAt) return { points: 0 }
  if (order.type !== "SALE") return { points: 0 }
  if (order.pointsEarned > 0) return { points: order.pointsEarned } // đã cộng rồi

  const points = calcEarnedPoints({ deviceAmount: device, serviceAmount: service })
  if (points <= 0) return { points: 0 }

  await client.pointLedger.create({
    data: {
      customerId: order.customerId,
      type: "EARN",
      points,
      orderId: order.id,
      expiresAt: pointExpiryDate(order.createdAt ?? new Date()),
      staffId: order.staffId,
      note:
        `Đơn ${order.code}` +
        (device > 0 ? ` · máy ${device.toLocaleString("vi-VN")}đ` : "") +
        (service > 0 ? ` · phụ kiện/sửa ${service.toLocaleString("vi-VN")}đ` : ""),
    },
  })

  await client.order.update({
    where: { id: order.id },
    data: { pointsEarned: points },
  })

  await recalcPoints(order.customerId, tx)
  return { points }
}

/* ==========================================================================
 * 4. THU HỒI ĐIỂM
 *
 *    ratio = 1   → huỷ đơn, thu hồi sạch
 *    ratio < 1   → trả hàng một phần, thu hồi theo đúng tỷ lệ tiền đã hoàn
 * ========================================================================== */
export async function revokePointsForOrder(
  orderId: string,
  reason: string,
  ratio = 1,
  tx?: Tx
) {
  await requireStaff()
  const client: any = tx ?? db

  const order = await client.order.findUnique({
    where: { id: orderId },
    select: { id: true, code: true, customerId: true, pointsEarned: true },
  })
  if (!order?.customerId || order.pointsEarned <= 0) return { revoked: 0 }

  // Đã thu hồi bao nhiêu rồi — tránh thu hồi 2 lần khi trả hàng nhiều đợt
  const done = await client.pointLedger.aggregate({
    where: { orderId, type: "REVOKE" },
    _sum: { points: true },
  })
  const revokedSoFar = Math.abs(done._sum.points ?? 0)

  const target = Math.round(order.pointsEarned * Math.min(1, Math.max(0, ratio)))
  const toRevoke = Math.max(0, target - revokedSoFar)
  if (toRevoke <= 0) return { revoked: 0 }

  await client.pointLedger.create({
    data: {
      customerId: order.customerId,
      type: "REVOKE",
      points: -toRevoke,
      orderId,
      note: `Thu hồi điểm đơn ${order.code} · ${reason}`,
    },
  })

  await recalcPoints(order.customerId, tx)
  return { revoked: toRevoke }
}

/* ==========================================================================
 * 5. THƯỞNG GIỚI THIỆU
 *
 *    Luật: người giới thiệu nhận ĐÚNG BẰNG điểm phần MÁY trong đơn của người
 *    được giới thiệu, trần 50. Mua phụ kiện → 0 điểm.
 *
 *    4 HÀNG RÀO (theo đúng thứ tự kiểm):
 *      ① Chỉ tính ở ĐƠN ĐẦU TIÊN của người được giới thiệu
 *      ② Tiền MÁY trong đơn phải ≥ 3 triệu
 *      ③ Không được tự giới thiệu chính mình
 *      ④ Tối đa 5 lượt / người / tháng
 *    Cộng thêm: điểm bị GIỮ 7 ngày mới vào số dư (chống mua xong trả hàng).
 * ========================================================================== */
export async function awardReferral(orderId: string, tx?: Tx) {
  await requireStaff()
  const client: any = tx ?? db

  const split = await splitOrderAmount(orderId, tx)
  if (!split) return { awarded: 0 }
  const { order, device } = split

  if (!order.customerId || order.type !== "SALE" || order.cancelledAt) {
    return { awarded: 0, reason: "Đơn không hợp lệ" }
  }

  const buyer = await client.customer.findUnique({
    where: { id: order.customerId },
    select: { id: true, name: true, phone: true, referredById: true },
  })
  if (!buyer?.referredById) return { awarded: 0 } // không ai giới thiệu

  // ③ Không tự giới thiệu
  if (buyer.referredById === buyer.id) {
    return { awarded: 0, reason: "Không thể tự giới thiệu chính mình" }
  }

  // ① Chỉ đơn ĐẦU TIÊN — đã thưởng lượt nào cho khách này chưa?
  const already = await client.pointLedger.findFirst({
    where: { type: "REFERRAL", refCustomerId: buyer.id },
    select: { id: true },
  })
  if (already) return { awarded: 0, reason: "Đã thưởng giới thiệu khách này rồi" }

  // ② Tiền máy đủ lớn — hàm calcReferralPoints tự kiểm ngưỡng 3 triệu
  const points = calcReferralPoints(device)
  if (points <= 0) {
    return { awarded: 0, reason: "Đơn không có hàng máy đủ điều kiện" }
  }

  // ④ Trần số lượt trong tháng
  const monthAgo = new Date()
  monthAgo.setMonth(monthAgo.getMonth() - 1)
  const inMonth = await client.pointLedger.count({
    where: {
      customerId: buyer.referredById,
      type: "REFERRAL",
      createdAt: { gte: monthAgo },
    },
  })
  if (inMonth >= REFERRAL_MAX_PER_MONTH) {
    return {
      awarded: 0,
      reason: `Người giới thiệu đã đạt trần ${REFERRAL_MAX_PER_MONTH} lượt/tháng`,
    }
  }

  const hold = new Date()
  hold.setDate(hold.getDate() + REFERRAL_HOLD_DAYS)

  await client.pointLedger.create({
    data: {
      customerId: buyer.referredById,
      type: "REFERRAL",
      points,
      orderId: order.id,
      refCustomerId: buyer.id,
      holdUntil: hold, // giữ 7 ngày — mua xong trả hàng thì không kịp lấy điểm
      expiresAt: pointExpiryDate(),
      note:
        `Giới thiệu ${buyer.name ?? "khách"} ${buyer.phone} · đơn ${order.code} · ` +
        `máy ${device.toLocaleString("vi-VN")}đ`,
    },
  })

  // Chưa recalc — điểm còn bị giữ, chưa vào số dư. Cron sẽ mở khoá sau 7 ngày.
  return { awarded: points, holdUntil: hold }
}

/* ==========================================================================
 * 6. MỞ KHOÁ ĐIỂM GIỚI THIỆU ĐÃ QUA 7 NGÀY  (chạy trong cron mỗi sáng)
 * ========================================================================== */
export async function releaseHeldReferrals(cronSecret?: string) {
  await requireStaffOrCron(cronSecret)
  const now = new Date()
  const due = await db.pointLedger.findMany({
    where: { type: "REFERRAL", holdUntil: { lte: now, not: null } },
    select: { id: true, customerId: true },
  })
  if (due.length === 0) return { released: 0 }

  await db.pointLedger.updateMany({
    where: { id: { in: due.map((d: any) => d.id) } },
    data: { holdUntil: null },
  })

  const ids: string[] = Array.from(
    new Set(due.map((d: any) => String(d.customerId)))
  )
  for (const id of ids) await recalcPoints(id)

  return { released: due.length, customers: ids.length }
}

/* ==========================================================================
 * 7. HẾT HẠN ĐIỂM  (chạy trong cron mỗi sáng)
 *
 *    Không xoá dòng cũ. Ghi thêm một dòng EXPIRE âm — sổ cái phải giữ nguyên
 *    lịch sử, nhìn lại vẫn biết lô điểm nào hết hạn ngày nào.
 * ========================================================================== */
export async function expireOldPoints(cronSecret?: string) {
  await requireStaffOrCron(cronSecret)
  const now = new Date()

  const expired = await db.pointLedger.findMany({
    where: { type: "EARN", expiresAt: { lte: now, not: null } },
    select: { id: true, customerId: true, points: true, expiresAt: true },
  })
  if (expired.length === 0) return { expired: 0 }

  // Lô nào đã ghi EXPIRE rồi thì bỏ qua
  const doneNotes = new Set(
    (
      await db.pointLedger.findMany({
        where: { type: "EXPIRE" },
        select: { note: true },
      })
    ).map((r: any) => r.note)
  )

  let count = 0
  const touched = new Set<string>()
  for (const e of expired) {
    const key = `EXPIRE:${e.id}`
    if (doneNotes.has(key)) continue

    await db.pointLedger.create({
      data: {
        customerId: e.customerId,
        type: "EXPIRE",
        points: -e.points,
        note: key, // khoá chống ghi trùng, đồng thời truy được lô gốc
      },
    })
    touched.add(e.customerId)
    count++
  }

  for (const id of Array.from(touched) as string[]) await recalcPoints(id)
  return { expired: count, customers: touched.size }
}

/* ==========================================================================
 * 8. ĐỌC ĐIỂM CỦA MỘT KHÁCH — dùng ở POS và hồ sơ khách
 * ========================================================================== */
export async function getCustomerPoints(customerId: string) {
  const session = await auth()
  if (!session?.user) return null

  const c = await db.customer.findUnique({
    where: { id: customerId },
    select: { id: true, name: true, phone: true, points: true } ,
  })
  if (!c) return null

  const now = new Date()

  const [history, soonest, held] = await Promise.all([
    db.pointLedger.findMany({
      where: { customerId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    // Lô điểm sắp hết hạn gần nhất — cớ để gọi mời khách ghé
    db.pointLedger.findFirst({
      where: { customerId, type: "EARN", expiresAt: { gt: now } },
      orderBy: { expiresAt: "asc" },
      select: { points: true, expiresAt: true },
    }),
    db.pointLedger.aggregate({
      where: { customerId, holdUntil: { gt: now } },
      _sum: { points: true },
    }),
  ])

  return {
    points: (c as any).points ?? 0,
    vnd: pointsToVnd((c as any).points ?? 0),
    heldPoints: held._sum.points ?? 0, // điểm giới thiệu đang chờ đủ 7 ngày
    soonestExpiry: soonest
      ? { points: soonest.points, at: soonest.expiresAt }
      : null,
    history,
  }
}

/* ==========================================================================
 * 9. CHỈNH ĐIỂM THỦ CÔNG — chỉ chủ shop, BẮT BUỘC ghi lý do
 * ========================================================================== */
export async function adjustPoints(data: {
  customerId: string
  points: number // dương = cộng, âm = trừ
  reason: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN"].includes(role)) {
    return { error: "Chỉ Chủ shop hoặc Quản trị được chỉnh điểm tay" }
  }
  if (!data.reason?.trim()) return { error: "Bắt buộc ghi lý do chỉnh điểm" }
  if (!data.points) return { error: "Số điểm phải khác 0" }

  try {
    await db.pointLedger.create({
      data: {
        customerId: data.customerId,
        type: "ADJUST",
        points: Math.round(data.points),
        staffId: (session.user as any).id,
        note: data.reason.trim(),
        ...(data.points > 0 ? { expiresAt: pointExpiryDate() } : {}),
      },
    })
    const balance = await recalcPoints(data.customerId)

    await logAction({
      action: "ADJUST_POINTS",
      targetType: "Customer",
      targetId: data.customerId,
      detail: `Chỉnh ${data.points > 0 ? "+" : ""}${data.points} điểm · ${data.reason.trim()} · số dư mới ${balance}`,
    })

    revalidatePath(`/customers/${data.customerId}`)
    return { success: true, balance }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 10. TRỪ ĐIỂM KHÁCH VỪA DÙNG
 *     Gọi ngay sau khi tạo đơn. Ghi một dòng REDEEM âm vào sổ cái rồi tính
 *     lại số dư — KHÔNG BAO GIỜ sửa cột points trực tiếp.
 * ========================================================================== */
export async function redeemPointsForOrder(data: {
  customerId: string
  orderId: string
  points: number
  value: number
}) {
  await requireStaff()
  if (data.points <= 0) return { redeemed: 0 }

  // Chống ghi trùng nếu hàm bị gọi 2 lần cho cùng một đơn
  const existed = await db.pointLedger.findFirst({
    where: { orderId: data.orderId, type: "REDEEM" },
    select: { id: true },
  })
  if (existed) return { redeemed: 0 }

  await db.pointLedger.create({
    data: {
      customerId: data.customerId,
      type: "REDEEM",
      points: -Math.round(data.points),
      orderId: data.orderId,
      note: `Đổi ${data.points} điểm = ${data.value.toLocaleString("vi-VN")}đ`,
    },
  })

  const balance = await recalcPoints(data.customerId)
  return { redeemed: data.points, balance }
}

/* ==========================================================================
 * 11. GHI NHẬN NGƯỜI GIỚI THIỆU
 *
 *     Gọi lúc tạo đơn. Chỉ ghi được MỘT LẦN cho mỗi khách — ai đã có người
 *     giới thiệu rồi thì không đổi được nữa, tránh sửa qua sửa lại để trục lợi.
 * ========================================================================== */
export async function setReferrerByPhone(
  customerId: string,
  referrerPhone: string,
  tx?: Tx
) {
  await requireStaff()
  const client: any = tx ?? db
  const phone = (referrerPhone || "").replace(/\D/g, "")
  if (!phone || phone.length < 9) return { ok: false, reason: "SĐT không hợp lệ" }

  const me = await client.customer.findUnique({
    where: { id: customerId },
    select: { id: true, phone: true, referredById: true } ,
  })
  if (!me) return { ok: false, reason: "Không tìm thấy khách" }
  if ((me as any).referredById) {
    return { ok: false, reason: "Khách này đã có người giới thiệu" }
  }
  if ((me as any).phone?.replace(/\D/g, "") === phone) {
    return { ok: false, reason: "Không thể tự giới thiệu chính mình" }
  }

  const ref = await client.customer.findFirst({
    where: { phone: { contains: phone.slice(-9) } },
    select: { id: true, name: true, phone: true },
  })
  if (!ref) return { ok: false, reason: `Không tìm thấy khách có SĐT ${phone}` }
  if (ref.id === customerId) {
    return { ok: false, reason: "Không thể tự giới thiệu chính mình" }
  }

  await client.customer.update({
    where: { id: customerId },
    data: { referredById: ref.id },
  })
  return { ok: true, referrer: ref }
}

/* ==========================================================================
 * 12. BÁO CÁO ĐIỂM TỒN ĐỌNG — khoản nợ tiềm ẩn của shop
 *
 *     Điểm chưa dùng là tiền shop ĐANG NỢ khách. Không nhìn con số này thì
 *     một ngày khách kéo nhau đi đổi, shop mới biết mình nợ bao nhiêu.
 * ========================================================================== */
export async function getPointsLiability() {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "ACCOUNTING"].includes(role)) return null

  const now = new Date()
  const in30 = new Date()
  in30.setDate(in30.getDate() + 30)

  const [agg, khachCoDiem, sapHetHan, theoLoai] = await Promise.all([
    db.customer.aggregate({ _sum: { points: true }  }),
    db.customer.count({ where: { points: { gt: 0 } }  }),
    db.pointLedger.aggregate({
      where: { type: "EARN", expiresAt: { gt: now, lte: in30 } },
      _sum: { points: true },
      _count: { _all: true },
    }),
    db.pointLedger.groupBy({
      by: ["type"],
      _sum: { points: true },
      _count: { _all: true },
    }),
  ])

  const tonDong = (agg as any)._sum?.points ?? 0

  return {
    tonDong,
    quyRaTien: pointsToVnd(tonDong),
    khachCoDiem,
    sapHetHan: sapHetHan._sum.points ?? 0,
    sapHetHanTien: pointsToVnd(sapHetHan._sum.points ?? 0),
    theoLoai: theoLoai.map((r: any) => ({
      type: r.type,
      points: r._sum.points ?? 0,
      count: r._count._all,
    })),
  }
}

/* ==========================================================================
 * 13. NẠP ĐIỂM BAN ĐẦU CHO KHÁCH ĐANG HOẠT ĐỘNG
 *
 *     Chủ shop chốt: CHỈ nạp cho khách có lần mua gần nhất trong 3 tháng.
 *     Đúng hướng — khách im lặng 2 năm mà tặng điểm thì vừa tốn tiền vừa
 *     không kéo được ai quay lại. Nạp cho người còn nóng mới có tác dụng.
 *
 *     Công thức: điểm = tổng chi tiêu / 300.000, TRẦN theo tham số.
 *     Phải có trần vì dữ liệu cũ là tổng chi tiêu CẢ ĐỜI, không tách được
 *     từng đơn — không chặn thì một khách VIP mua 200 triệu sẽ nhận 666 điểm
 *     (= 1 triệu đồng) chỉ vì lịch sử.
 *
 *     CHẠY 2 BƯỚC: xem trước → chạy thật. Không bao giờ cho bấm một phát.
 * ========================================================================== */

/** Ghi chú đánh dấu — dùng để nhận ra lô nạp và chống chạy 2 lần */
const SEED_MARK = "NẠP ĐIỂM BAN ĐẦU"

export async function previewSeedPoints(params?: {
  months?: number
  cap?: number
}) {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN"].includes(role)) return null

  const months = params?.months ?? 3
  const cap = params?.cap ?? 100

  const from = new Date()
  from.setMonth(from.getMonth() - months)

  const rows: any[] = await db.customer.findMany({
    where: { lastOrderAt: { gte: from }, totalSpent: { gt: 0 } },
    select: {
      id: true,
      name: true,
      phone: true,
      totalSpent: true,
      orderCount: true,
      lastOrderAt: true,
    },
    orderBy: { totalSpent: "desc" },
  })

  // Ai đã được nạp rồi thì không tính lại
  const done = await db.pointLedger.findMany({
    where: { type: "ADJUST", note: { startsWith: SEED_MARK } },
    select: { customerId: true },
  })
  const doneSet = new Set(done.map((d: any) => d.customerId as string))

  let totalPoints = 0
  let chamTran = 0
  const list = rows
    .filter((c) => !doneSet.has(c.id))
    .map((c) => {
      const raw = Math.floor(c.totalSpent / 300_000)
      const pts = Math.min(cap, raw)
      if (raw > cap) chamTran++
      totalPoints += pts
      return { ...c, rawPoints: raw, points: pts }
    })
    .filter((c) => c.points > 0)

  return {
    months,
    cap,
    soKhach: list.length,
    daNapTruocDo: doneSet.size,
    tongDiem: totalPoints,
    quyRaTien: pointsToVnd(totalPoints),
    chamTran,
    trungBinh: list.length > 0 ? Math.round(totalPoints / list.length) : 0,
    top10: list.slice(0, 10).map((c) => ({
      name: c.name ?? "—",
      phone: c.phone,
      totalSpent: c.totalSpent,
      orderCount: c.orderCount,
      points: c.points,
      rawPoints: c.rawPoints,
    })),
  }
}

export async function runSeedPoints(params: {
  months?: number
  cap?: number
  /** Bắt gõ đúng chuỗi này để tránh bấm nhầm */
  confirm: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (role !== "OWNER") {
    return { error: "Chỉ Chủ shop được nạp điểm hàng loạt" }
  }
  if (params.confirm !== "NAP DIEM") {
    return { error: 'Gõ đúng chữ "NAP DIEM" để xác nhận' }
  }

  const preview = await previewSeedPoints({
    months: params.months,
    cap: params.cap,
  })
  if (!preview) return { error: "Không lấy được dữ liệu" }

  const months = preview.months
  const cap = preview.cap
  const from = new Date()
  from.setMonth(from.getMonth() - months)

  const rows: any[] = await db.customer.findMany({
    where: { lastOrderAt: { gte: from }, totalSpent: { gt: 0 } },
    select: { id: true, totalSpent: true },
  })
  const done = await db.pointLedger.findMany({
    where: { type: "ADJUST", note: { startsWith: SEED_MARK } },
    select: { customerId: true },
  })
  const doneSet = new Set(done.map((d: any) => d.customerId as string))

  const expiresAt = pointExpiryDate()
  const staffId = (session.user as any).id as string

  const data = rows
    .filter((c) => !doneSet.has(c.id))
    .map((c) => ({
      customerId: c.id,
      points: Math.min(cap, Math.floor(c.totalSpent / 300_000)),
    }))
    .filter((x) => x.points > 0)
    .map((x) => ({
      customerId: x.customerId,
      type: "ADJUST" as const,
      points: x.points,
      expiresAt,
      staffId,
      note: `${SEED_MARK} · mua trong ${months} tháng gần nhất · trần ${cap} điểm`,
    }))

  if (data.length === 0) return { success: true, seeded: 0 }

  // Ghi theo lô 500 dòng — tránh gói tin quá lớn
  for (let i = 0; i < data.length; i += 500) {
    await db.pointLedger.createMany({ data: data.slice(i, i + 500) })
  }

  // Tính lại số dư từng khách
  for (const d of data) await recalcPoints(d.customerId)

  await logAction({
    action: "SEED_POINTS",
    targetType: "Customer",
    detail:
      `Nạp điểm ban đầu cho ${data.length} khách · tổng ` +
      `${data.reduce((s, d) => s + d.points, 0).toLocaleString("vi-VN")} điểm · ` +
      `điều kiện: mua trong ${months} tháng · trần ${cap} điểm/khách`,
  })

  revalidatePath("/customers")
  return {
    success: true,
    seeded: data.length,
    points: data.reduce((s, d) => s + d.points, 0),
  }
}
