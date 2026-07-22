"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"
import { getScopedBranchIds } from "@/actions/branch"
import { normalizePhone, isValidVNPhone } from "@/lib/phone"
import { calcProfileScore, missingFields } from "@/lib/customer-profile"
import { calcWarrantyEnd, UPGRADE_CYCLE } from "@/lib/customer-segment"
// ⚠️ recalcCustomerStats nằm ở lib/, KHÔNG ở actions/ — xem chú thích trong file đó.
//    (hàm không có auth() + nhận Prisma tx → không được là Server Action công khai)
import { recalcCustomerStats } from "@/lib/crm-stats"

/**
 * ==========================================================================
 * CRM — KHÁCH HÀNG
 * ==========================================================================
 *
 * NGHIỆP VỤ THẬT:
 *   Khách mua iPhone 15 hôm nay → 6 tháng sau gọi hỏi thăm → 11 tháng sau
 *   nhắc sắp hết bảo hành → 20 tháng sau gợi ý đổi máy → bán được máy thứ 2.
 *   Không có CRM: 3 cơ hội trên = 0đ. Khách đi mua chỗ khác, ta không hề biết.
 *
 * KỶ LUẬT DỮ LIỆU (đã duyệt):
 *   - ÉP ở POS: SĐT + Tên + Sinh nhật
 *   - Sinh nhật có VAN XẢ: nút "Khách từ chối" → birthdayRefused = true
 *     (chặn cứng → nhân viên gõ đại 01/01/1990 → data giả, tệ hơn data trống)
 *   - Mọi SĐT PHẢI qua normalizePhone() trước khi chạm DB
 *   - profileScore + segment tính SAU MỖI THAY ĐỔI, không tính lúc đọc
 */

/** Vai được xem / sửa khách hàng */
const CUSTOMER_ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"]
/** 🆕 Vai được xem TIỀN của khách (tổng chi tiêu · tổng doanh thu).
 *  CSKH và SALES xem được DANH SÁCH để chăm sóc, nhưng KHÔNG xem tiền —
 *  nghỉ việc mà cầm cả tệp khách kèm mức chi tiêu là mang sang shop đối thủ. */
const MONEY_ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"]

/** Vai được gộp / xoá khách (phá dữ liệu → chặt) */
const CUSTOMER_ADMIN_ROLES = ["OWNER", "ADMIN"]

/* ==========================================================================
 * 1. TÌM KHÁCH THEO SĐT — dùng ở POS
 *    Hàm ROI cao nhất cả hệ thống: nhân viên biết đang đứng trước ai
 *    TRƯỚC KHI báo giá.
 * ========================================================================== */
export async function findCustomerByPhone(rawPhone: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }

  const phone = normalizePhone(rawPhone)
  if (!isValidVNPhone(phone)) return { notFound: true, phone }

  const c = await db.customer.findUnique({ where: { phone } })
  if (!c) return { notFound: true, phone }

  // Máy khách ĐANG DÙNG — dựng thẳng từ hoá đơn.
  // KHÔNG tạo bảng CustomerDevice riêng: một sự thật, một chỗ lưu.
  const items = await db.orderItem.findMany({
    where: {
      order: { customerId: c.id, type: "SALE", cancelledAt: null },
      unitId: { not: null },
    },
    include: {
      unit: { select: { id: true, imei: true, status: true } },
      product: { select: { name: true } },
      order: { select: { createdAt: true, code: true } },
    },
    orderBy: { order: { createdAt: "desc" } },
    take: 10,
  })

  const now = Date.now()
  const devices = items.map((it) => {
    const soldAt = it.order.createdAt
    const wEnd = it.warrantyEnd ?? calcWarrantyEnd(soldAt, it.warrantyMonths)
    const daysLeftWarranty = Math.ceil((wEnd.getTime() - now) / 86_400_000)
    const monthsOwned = Math.floor((now - soldAt.getTime()) / (30 * 86_400_000))

    return {
      imei: it.unit?.imei ?? "",
      productName: it.product.name,
      soldAt,
      orderCode: it.order.code,
      warrantyEnd: wEnd,
      daysLeftWarranty,
      inWarranty: daysLeftWarranty > 0,
      monthsOwned,
      dueForUpgrade: monthsOwned >= UPGRADE_CYCLE.MIN_MONTHS,
    }
  })

  return {
    found: true,
    customer: {
      id: c.id,
      phone: c.phone,
      name: c.name,
      birthday: c.birthday,
      birthdayRefused: c.birthdayRefused,
      address: c.address,
      facebook: c.facebook,
      email: c.email,
      note: c.note,
      segment: c.segment,
      totalSpent: c.totalSpent,
      orderCount: c.orderCount,
      lastOrderAt: c.lastOrderAt,
      profileScore: c.profileScore,
      missing: missingFields(c),
    },
    devices,
  }
}

/* ==========================================================================
 * 2. TẠO / SỬA KHÁCH — nơi áp KỶ LUẬT DỮ LIỆU
 * ========================================================================== */
export async function upsertCustomer(data: {
  id?: string
  phone: string
  name: string
  birthday?: string | null
  birthdayRefused?: boolean
  address?: string
  email?: string
  facebook?: string
  gender?: string
  cccd?: string
  note?: string
  source?: string
  /** false = sửa hồ sơ (nới lỏng). Mặc định true = áp kỷ luật đầy đủ ở POS */
  strict?: boolean
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string

  if (!CUSTOMER_ROLES.includes(role)) {
    return { error: "Bạn không có quyền quản lý khách hàng" }
  }

  // ===== KỶ LUẬT 1 — Số điện thoại =====
  const phone = normalizePhone(data.phone)
  if (!phone) return { error: "Phải nhập số điện thoại khách hàng" }
  if (!isValidVNPhone(phone)) {
    return { error: "Số điện thoại không hợp lệ (10 số, đầu 03/05/07/08/09)" }
  }

  // ===== KỶ LUẬT 2 — Tên =====
  const name = (data.name || "").trim()
  if (!name) return { error: "Phải nhập tên khách hàng" }
  if (name.length < 2) return { error: "Tên khách quá ngắn" }

  // ===== KỶ LUẬT 3 — Sinh nhật (hỏi, hoặc ghi nhận khách từ chối) =====
  const refused = Boolean(data.birthdayRefused)
  let birthday: Date | null = null

  if (data.birthday) {
    const d = new Date(data.birthday)
    if (isNaN(d.getTime())) return { error: "Ngày sinh không hợp lệ" }
    if (d.getTime() > Date.now()) {
      return { error: "Ngày sinh không thể ở tương lai" }
    }
    const y = d.getFullYear()
    const thisYear = new Date().getFullYear()
    if (y < 1920 || y > thisYear - 10) return { error: "Năm sinh không hợp lý" }
    birthday = d
  }

  if (data.strict !== false && !birthday && !refused) {
    return {
      error:
        'Phải hỏi sinh nhật khách. Nếu khách không cho, bấm nút "Khách từ chối".',
    }
  }

  // Đã có sinh nhật thì không còn là "từ chối"
  const finalRefused = birthday ? false : refused

  const payload = {
    phone,
    name,
    birthday,
    birthdayRefused: finalRefused,
    address: data.address?.trim() || null,
    email: data.email?.trim() || null,
    facebook: data.facebook?.trim() || null,
    gender: data.gender?.trim() || null,
    cccd: data.cccd?.trim() || null,
    note: data.note?.trim() || null,
    source: data.source?.trim() || null,
  }

  const profileScore = calcProfileScore(payload)

  try {
    // ===== SỬA =====
    if (data.id) {
      const old = await db.customer.findUnique({ where: { id: data.id } })
      if (!old) return { error: "Không tìm thấy khách hàng" }

      if (old.phone !== phone) {
        const dup = await db.customer.findUnique({ where: { phone } })
        if (dup) {
          return {
            error: `Số ${phone} đã thuộc về khách "${
              dup.name ?? "—"
            }". Không thể trùng.`,
          }
        }
      }

      const c = await db.customer.update({
        where: { id: data.id },
        data: { ...payload, profileScore },
      })

      await logAction({
        action: "UPDATE_CUSTOMER",
        targetType: "Customer",
        targetId: c.id,
        detail: `Sửa khách ${c.name} · ${c.phone} · hồ sơ ${profileScore}%`,
      })

      revalidatePath("/customers")
      revalidatePath(`/customers/${c.id}`)
      return { success: true, customerId: c.id, profileScore }
    }

    // ===== TẠO MỚI — SĐT đã có thì BỔ SUNG, tuyệt đối không tạo trùng =====
    const existing = await db.customer.findUnique({ where: { phone } })

    if (existing) {
      // Không ghi đè dữ liệu cũ bằng ô trống — chỉ lấp chỗ còn thiếu
      const merged = {
        phone,
        name: name || existing.name,
        birthday: birthday ?? existing.birthday,
        birthdayRefused: birthday
          ? false
          : finalRefused || existing.birthdayRefused,
        address: payload.address ?? existing.address,
        email: payload.email ?? existing.email,
        facebook: payload.facebook ?? existing.facebook,
        gender: payload.gender ?? existing.gender,
        cccd: payload.cccd ?? existing.cccd,
        note: payload.note ?? existing.note,
        source: existing.source ?? payload.source,
      }

      const c = await db.customer.update({
        where: { id: existing.id },
        data: { ...merged, profileScore: calcProfileScore(merged) },
      })

      revalidatePath("/customers")
      return {
        success: true,
        customerId: c.id,
        existed: true,
        profileScore: c.profileScore,
      }
    }

    const c = await db.customer.create({
      data: { ...payload, profileScore, segment: "NEW" },
    })

    await logAction({
      action: "CREATE_CUSTOMER",
      targetType: "Customer",
      targetId: c.id,
      detail: `Thêm khách ${c.name} · ${c.phone} · hồ sơ ${profileScore}%${
        finalRefused ? " · khách từ chối cho sinh nhật" : ""
      }`,
    })

    revalidatePath("/customers")
    return { success: true, customerId: c.id, profileScore }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * 4. DANH SÁCH KHÁCH — tìm kiếm + lọc phân khúc
 * ========================================================================== */
export async function getCustomersList(params?: {
  q?: string
  segment?: string
  incompleteOnly?: boolean
  take?: number
}) {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) return []

  const q = (params?.q || "").trim()
  const where: any = {}

  if (q) {
    const asPhone = normalizePhone(q)
    where.OR = [
      { phone: { contains: asPhone.length >= 3 ? asPhone : q } },
      { AND: q.split(/\s+/).filter(Boolean).map((w: string) => ({ name: { contains: w, mode: "insensitive" as const } })) },
    ]
  }
  if (params?.segment) where.segment = params.segment
  if (params?.incompleteOnly) where.profileScore = { lt: 75 }

  const list = await db.customer.findMany({
    where,
    orderBy: [{ totalSpent: "desc" }, { createdAt: "desc" }],
    take: params?.take ?? 100,
    select: {
      id: true,
      phone: true,
      name: true,
      birthday: true,
      birthdayRefused: true,
      address: true,
      segment: true,
      totalSpent: true,
      orderCount: true,
      lastOrderAt: true,
      profileScore: true,
      createdAt: true,
    },
  })

  const now = Date.now()
  return list.map((c) => ({
    ...c,
    daysSinceLastOrder: c.lastOrderAt
      ? Math.floor((now - c.lastOrderAt.getTime()) / 86_400_000)
      : null,
  }))
}

/* ==========================================================================
 * 5. HỒ SƠ KHÁCH 360°
 * ========================================================================== */
export async function getCustomer360(id: string) {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) return null

  const c = await db.customer.findUnique({
    where: { id },
    include: {
      orders: {
        where: { cancelledAt: null },
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            include: {
              product: { select: { name: true, sku: true } },
              unit: { select: { imei: true } },
            },
          },
          branch: { select: { name: true } },
          staff: { select: { name: true } },
        },
      },
      warranties: {
        orderBy: { receivedAt: "desc" },
        include: {
          unit: { select: { imei: true, product: { select: { name: true } } } },
        },
      },
      interactions: {
        orderBy: { createdAt: "desc" },
        take: 30,
        include: { staff: { select: { name: true } } },
      },
      careTasks: {
        where: { status: "OPEN" },
        orderBy: { dueDate: "asc" },
      },
    },
  })

  if (!c) return null

  const now = Date.now()

  const devices = c.orders
    .filter((o) => o.type === "SALE")
    .flatMap((o) =>
      o.items
        .filter((it) => it.unit?.imei)
        .map((it) => {
          const soldAt = o.createdAt
          const wEnd =
            it.warrantyEnd ?? calcWarrantyEnd(soldAt, it.warrantyMonths)
          const daysLeftWarranty = Math.ceil(
            (wEnd.getTime() - now) / 86_400_000
          )
          const monthsOwned = Math.floor(
            (now - soldAt.getTime()) / (30 * 86_400_000)
          )
          return {
            imei: it.unit!.imei,
            productName: it.product.name,
            price: it.price,
            soldAt,
            orderCode: o.code,
            warrantyEnd: wEnd,
            daysLeftWarranty,
            inWarranty: daysLeftWarranty > 0,
            monthsOwned,
            dueForUpgrade: monthsOwned >= UPGRADE_CYCLE.MIN_MONTHS,
          }
        })
    )
    .sort((a, b) => b.soldAt.getTime() - a.soldAt.getTime())

  return {
    customer: {
      ...c,
      missing: missingFields(c),
      daysSinceLastOrder: c.lastOrderAt
        ? Math.floor((now - c.lastOrderAt.getTime()) / 86_400_000)
        : null,
    },
    devices,
    orders: c.orders,
    warranties: c.warranties,
    interactions: c.interactions,
    openTasks: c.careTasks,
    stats: {
      totalSpent: c.totalSpent,
      orderCount: c.orderCount,
      avgOrderValue:
        c.orderCount > 0 ? Math.round(c.totalSpent / c.orderCount) : 0,
      deviceCount: devices.length,
      inWarrantyCount: devices.filter((d) => d.inWarranty).length,
      warrantyClaimCount: c.warranties.length,
    },
  }
}

/* ==========================================================================
 * 6. BẢNG XẾP HẠNG CHẤT LƯỢNG HỒ SƠ — cỗ máy tạo động lực
 *    Nhân viên không sợ database báo lỗi. Họ sợ tên mình đứng cuối bảng.
 * ========================================================================== */
export async function getProfileQualityReport() {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER"].includes(role)) return null

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return null
  const branchFilter: any = scoped !== null ? { branchId: { in: scoped } } : {}

  const orders = await db.order.findMany({
    where: { ...branchFilter, type: "SALE", cancelledAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      customerId: true,
      staff: { select: { id: true, name: true } },
      customer: { select: { profileScore: true } },
    },
  })

  const seen = new Set<string>()
  const byStaff = new Map<
    string,
    { name: string; count: number; totalScore: number; noCustomer: number }
  >()

  for (const o of orders) {
    const s = byStaff.get(o.staff.id) ?? {
      name: o.staff.name,
      count: 0,
      totalScore: 0,
      noCustomer: 0,
    }

    if (!o.customerId) {
      // ⚠️ Bán mà KHÔNG lưu khách — thất thoát nặng nhất, không cứu lại được
      s.noCustomer++
    } else if (!seen.has(o.customerId)) {
      seen.add(o.customerId)
      s.count++
      s.totalScore += o.customer?.profileScore ?? 0
    }

    byStaff.set(o.staff.id, s)
  }

  const rows = Array.from(byStaff.entries())
    .map(([id, s]) => ({
      staffId: id,
      staffName: s.name,
      customerCount: s.count,
      avgScore: s.count > 0 ? Math.round(s.totalScore / s.count) : 0,
      ordersWithoutCustomer: s.noCustomer,
    }))
    .sort((a, b) => b.avgScore - a.avgScore)

  const totalCustomers = await db.customer.count()
  const goodProfiles = await db.customer.count({
    where: { profileScore: { gte: 75 } },
  })

  return {
    staff: rows,
    summary: {
      totalCustomers,
      goodProfiles,
      goodRate:
        totalCustomers > 0
          ? Math.round((goodProfiles / totalCustomers) * 100)
          : 0,
      ordersWithoutCustomer: rows.reduce(
        (s, r) => s + r.ordersWithoutCustomer,
        0
      ),
    },
  }
}

/* ==========================================================================
 * 7. GỘP KHÁCH TRÙNG — chỉ OWNER / ADMIN
 * ========================================================================== */
export async function mergeCustomers(keepId: string, removeId: string) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!CUSTOMER_ADMIN_ROLES.includes(role)) {
    return { error: "Chỉ Chủ shop hoặc Quản trị được gộp khách hàng" }
  }
  if (keepId === removeId) return { error: "Không thể gộp khách với chính nó" }

  try {
    await db.$transaction(async (tx) => {
      await tx.order.updateMany({
        where: { customerId: removeId },
        data: { customerId: keepId },
      })
      await tx.warranty.updateMany({
        where: { customerId: removeId },
        data: { customerId: keepId },
      })
      await tx.interaction.updateMany({
        where: { customerId: removeId },
        data: { customerId: keepId },
      })
      await tx.careTask.deleteMany({ where: { customerId: removeId } })
      await tx.customer.delete({ where: { id: removeId } })
    })

    await recalcCustomerStats(keepId)

    await logAction({
      action: "MERGE_CUSTOMER",
      targetType: "Customer",
      targetId: keepId,
      detail: `Gộp khách trùng ${removeId} → ${keepId}`,
    })

    revalidatePath("/customers")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/customer.ts  ⬇️⬇️⬇️
 *
 * 2 hàm này bị mất khi dán đè file. Giao diện đang import chúng:
 *   - quick-add-customer-modal.tsx  → createCustomer
 *   - customer-search-dropdown.tsx  → searchCustomersByPhone
 * Thiếu 2 hàm này = build đỏ.
 * ========================================================================== */

/* ==========================================================================
 * 8. TẠO KHÁCH NHANH — dùng ở QuickAddCustomerModal
 *    Chỉ là lớp vỏ mỏng bọc upsertCustomer, để mọi kỷ luật dữ liệu
 *    (chuẩn hoá SĐT · ép tên · ép sinh nhật · chấm điểm hồ sơ)
 *    chảy qua ĐÚNG MỘT CỬA. Không có luật riêng cho Modal.
 * ========================================================================== */
export async function createCustomer(data: {
  name: string
  phone: string
  email?: string
  birthday?: string
  birthdayRefused?: boolean
  address?: string
  gender?: string
  cccd?: string
  facebook?: string
  note?: string
}) {
  return upsertCustomer({
    ...data,
    source: "manual",
    strict: true, // Modal là lúc rảnh tay → áp kỷ luật ĐẦY ĐỦ
  })
}

/* ==========================================================================
 * 9. TÌM KHÁCH (dropdown ở POS) — trả kèm NGỮ CẢNH BÁN HÀNG
 *
 *    Đây là điểm khác biệt lớn nhất so với bản cũ: dropdown không chỉ
 *    hiện tên + SĐT, mà hiện luôn "khách này là ai" — VIP hay khách mới,
 *    đã mua bao nhiêu, đang dùng máy gì, còn bảo hành không.
 *
 *    Nhân viên biết mình đang đứng trước ai TRƯỚC KHI báo giá.
 * ========================================================================== */
export async function searchCustomersByPhone(query: string) {
  const session = await auth()
  if (!session?.user) return []
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) return []

  const raw = (query || "").trim()
  const digits = raw.replace(/\D/g, "")

  // Dưới 3 ký tự → không tìm (tránh quét cả bảng mỗi lần gõ 1 chữ)
  if (digits.length < 3 && raw.length < 2) return []

  const list = await db.customer.findMany({
    where: digits.length >= 3
      ? { phone: { contains: normalizePhone(digits) } }
      : { AND: raw.split(/\s+/).filter(Boolean).map((w: string) => ({ name: { contains: w, mode: "insensitive" as const } })) },
    orderBy: [{ totalSpent: "desc" }, { lastOrderAt: "desc" }],
    take: 8,
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
      address: true,
      birthday: true,
      birthdayRefused: true,
      gender: true,
      cccd: true,
      facebook: true,
      segment: true,
      totalSpent: true,
      orderCount: true,
      lastOrderAt: true,
      profileScore: true,
    },
  })

  if (list.length === 0) return []

  // Máy ĐANG DÙNG của các khách vừa tìm được — 1 query duy nhất cho tất cả
  const items = await db.orderItem.findMany({
    where: {
      order: {
        customerId: { in: list.map((c) => c.id) },
        type: "SALE",
        cancelledAt: null,
      },
      unitId: { not: null },
    },
    include: {
      product: { select: { name: true } },
      order: { select: { customerId: true, createdAt: true } },
    },
    orderBy: { order: { createdAt: "desc" } },
  })

  const now = Date.now()
  const deviceMap = new Map<string, any>()

  for (const it of items) {
    const cid = it.order.customerId!
    if (deviceMap.has(cid)) continue // chỉ giữ máy MỚI NHẤT của mỗi khách

    const soldAt = it.order.createdAt
    const wEnd = it.warrantyEnd ?? calcWarrantyEnd(soldAt, it.warrantyMonths)
    const daysLeftWarranty = Math.ceil((wEnd.getTime() - now) / 86_400_000)
    const monthsOwned = Math.floor((now - soldAt.getTime()) / (30 * 86_400_000))

    deviceMap.set(cid, {
      productName: it.product.name,
      daysLeftWarranty,
      inWarranty: daysLeftWarranty > 0,
      monthsOwned,
      dueForUpgrade: monthsOwned >= UPGRADE_CYCLE.MIN_MONTHS,
    })
  }

  return list.map((c) => ({
    ...c,
    name: c.name ?? "",
    email: c.email ?? "",
    address: c.address ?? "",
    lastDevice: deviceMap.get(c.id) ?? null,
  }))
}
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/customer.ts  ⬇️⬇️⬇️
 *
 * VÌ SAO CẦN:
 *   Trang /customers đang gọi getCustomersList({ take: 200 }) rồi tính
 *   MỌI THỐNG KÊ trên mảng 200 dòng đó:
 *       const total = customers.length          ← 200, không phải 23.624
 *       const atRiskCount = customers.filter()  ← đếm trong 200
 *       const totalRevenue = customers.reduce() ← cộng trong 200
 *
 *   Với 3 khách thì không sao. Với 23.624 khách thì MỌI CON SỐ ĐỀU SAI,
 *   và sai theo hướng nguy hiểm: "Nguy cơ rời bỏ: 1" trong khi thật ra
 *   có 5.063 khách sắp mất.
 *
 *   2 hàm dưới đây tách bạch:
 *     • getCustomerStats()  → đếm THẲNG TRÊN DATABASE (đúng tuyệt đối)
 *     • getCustomersPage()  → chỉ lấy 50 dòng/trang (nhanh, có phân trang)
 *
 * ⚠️ KHÔNG xoá getCustomersList cũ — chỗ khác có thể đang dùng.
 * ========================================================================== */

/** Số khách mỗi trang */
const CUSTOMERS_PAGE_SIZE = 15

/* ==========================================================================
 * 10. THỐNG KÊ TOÀN BỘ KHÁCH — đếm trên DATABASE, không đếm trên trang
 * ========================================================================== */
export async function getCustomerStats() {
  const session = await auth()
  if (!session?.user) return null
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) return null

  const canSeeMoney = MONEY_ROLES.includes(role)

  const [total, agg, segRows, goodProfiles] = await Promise.all([
    db.customer.count(),
    // 🔒 Không được xem tiền → KHÔNG truy vấn luôn, khỏi lọt ra ngoài
    canSeeMoney
      ? db.customer.aggregate({ _sum: { totalSpent: true } })
      : Promise.resolve({ _sum: { totalSpent: 0 } } ),
    db.customer.groupBy({
      by: ["segment"],
      _count: { _all: true },
    }),
    db.customer.count({ where: { profileScore: { gte: 75 } } }),
  ])

  const bySegment: Record<string, number> = {}
  for (const r of segRows) bySegment[r.segment as string] = r._count._all

  return {
    total,
    canSeeMoney,
    totalRevenue: canSeeMoney ? agg._sum.totalSpent ?? 0 : 0,
    bySegment,
    vipCount: bySegment.VIP ?? 0,
    atRiskCount: bySegment.AT_RISK ?? 0,
    churnedCount: bySegment.CHURNED ?? 0,
    goodProfiles,
    goodRate: total > 0 ? Math.round((goodProfiles / total) * 100) : 0,
  }
}

/* ==========================================================================
 * 11. DANH SÁCH KHÁCH CÓ PHÂN TRANG
 * ========================================================================== */
export async function getCustomersPage(params?: {
  q?: string
  segment?: string
  incompleteOnly?: boolean
  page?: number
  from?: string
  to?: string
  /** recent (mua gần nhất) | spent (chi nhiều nhất) | new (khách mới) */
  sort?: string
}) {
  const session = await auth()
  if (!session?.user) {
    return { rows: [], total: 0, page: 1, totalPages: 0 }
  }
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) {
    return { rows: [], total: 0, page: 1, totalPages: 0 }
  }

  const q = (params?.q || "").trim()
  const where: any = {}

  if (q) {
    const asPhone = normalizePhone(q)
    where.OR = [
      { phone: { contains: asPhone.length >= 3 ? asPhone : q } },
      { AND: q.split(/\s+/).filter(Boolean).map((w: string) => ({ name: { contains: w, mode: "insensitive" as const } })) },
    ]
  }
  if (params?.segment) where.segment = params.segment
  if (params?.incompleteOnly) where.profileScore = { lt: 75 }
  if (params?.from || params?.to) {
    where.createdAt = {
      ...(params.from ? { gte: new Date(params.from + "T00:00:00") } : {}),
      ...(params.to ? { lte: new Date(params.to + "T23:59:59") } : {}),
    }
  }

  const page = Math.max(1, params?.page ?? 1)
  const skip = (page - 1) * CUSTOMERS_PAGE_SIZE

  // Đếm và lấy dòng SONG SONG — nhanh gấp đôi
  const [total, list] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({
      where,
      // Mặc định: MUA GẦN NHẤT lên đầu.
      // Sắp theo tổng chi tiêu thì khách VIP mua từ 2019 vẫn nằm trên cùng —
      // trong khi người vừa mua hôm qua bị đẩy xuống trang 400.
      orderBy:
        params?.sort === "spent"
          ? [{ totalSpent: "desc" as const }, { lastOrderAt: "desc" as const }]
          : params?.sort === "new"
          ? [{ createdAt: "desc" as const }]
          : [{ lastOrderAt: { sort: "desc" as const, nulls: "last" as const } }],
      skip,
      take: CUSTOMERS_PAGE_SIZE,
      select: {
        id: true,
        phone: true,
        name: true,
        birthday: true,
        birthdayRefused: true,
        address: true,
        segment: true,
        totalSpent: true,
        orderCount: true,
        lastOrderAt: true,
        profileScore: true,
        points: true, // 🆕 điểm thưởng — hiện thẳng ở danh sách
        createdAt: true,
      },
    }),
  ])

  const now = Date.now()
  const rows = list.map((c) => ({
    ...c,
    daysSinceLastOrder: c.lastOrderAt
      ? Math.floor((now - c.lastOrderAt.getTime()) / 86_400_000)
      : null,
  }))

  return {
    rows,
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE)),
  }
}
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN TOÀN BỘ ĐOẠN NÀY VÀO CUỐI FILE actions/customer.ts  ⬇️⬇️⬇️
 *
 * 2 hàm cho Đợt 3:
 *   • checkPhoneExists()      → L4: SĐT đã có thì KHÔNG cho tạo mới
 *   • fillCustomerProfile()   → G2: bổ sung hồ sơ còn thiếu, ngay tại quầy
 * ========================================================================== */

/* ==========================================================================
 * 14. KIỂM TRA SĐT ĐÃ CÓ CHƯA — gọi ngay lúc nhân viên đang gõ
 *
 *     VÌ SAO CẦN:
 *       createCustomer() gọi upsertCustomer() → SĐT trùng thì nó GỘP vào
 *       khách cũ. Không tạo bản sao — tốt.
 *       NHƯNG nhân viên KHÔNG BIẾT điều đó. Họ gõ tên mới, bấm Tạo, thấy
 *       "thành công" → tưởng đã tạo khách mới.
 *       Thực ra họ vừa GỘP vào một khách đã tồn tại. Không ai báo gì.
 *
 *     Giờ: gõ đủ 10 số → hiện ngay "SĐT này là của [Tên], đã mua N đơn".
 *     Nhân viên thấy trước khi bấm.
 * ========================================================================== */
export async function checkPhoneExists(rawPhone: string) {
  const session = await auth()
  if (!session?.user) return null

  const phone = normalizePhone(rawPhone)
  if (!/^0\d{9}$/.test(phone)) return null

  const c = await db.customer.findUnique({
    where: { phone },
    select: {
      id: true,
      name: true,
      phone: true,
      segment: true,
      orderCount: true,
      totalSpent: true,
      lastOrderAt: true,
      totalDebt: true,
      profileScore: true,
    },
  })
  if (!c) return { exists: false as const }

  return { exists: true as const, customer: c }
}

/* ==========================================================================
 * 15. BỔ SUNG HỒ SƠ KHÁCH — dùng ngay tại quầy, lúc khách còn đứng đó
 *
 *     Anh viết trên giấy: "Nếu < 80% hồ sơ thì yêu cầu nhân viên bắt buộc
 *     bổ sung".
 *
 *     Nhưng KHÔNG khoá cứng màn bán hàng. Khoá cứng thì:
 *       khách đứng chờ · nhân viên không bán được · khách bỏ đi.
 *     Nhân viên sẽ tìm cách lách — gõ "Nguyễn Văn A", sinh nhật 01/01/1990.
 *     Data rác còn tệ hơn data trống, vì ta TIN nó.
 *
 *     Thay vào đó: bắt nhân viên PHẢI CHỌN —
 *       hoặc điền thật, hoặc bấm "khách không cho".
 *     Cả hai đều là hành vi đúng. Chỉ có im lặng bỏ qua là không được.
 * ========================================================================== */
export async function fillCustomerProfile(data: {
  customerId: string
  name?: string
  birthday?: string | null
  birthdayRefused?: boolean
  address?: string
  facebook?: string
  email?: string
}) {
  const session = await auth()
  if (!session?.user) return { error: "Chưa đăng nhập" }
  const role = (session.user as any).role as string
  if (!CUSTOMER_ROLES.includes(role)) {
    return { error: "Bạn không có quyền sửa hồ sơ khách" }
  }

  try {
    const c = await db.customer.findUnique({ where: { id: data.customerId } })
    if (!c) return { error: "Không tìm thấy khách" }

    // Chỉ ĐIỀN VÀO CHỖ TRỐNG. Không đè lên dữ liệu đã có.
    // Nhân viên gõ vội ở quầy — không cho họ ghi đè tên khách VIP đã đúng.
    const merged = {
      name: c.name?.trim() || data.name?.trim() || null,
      birthday: c.birthday ?? (data.birthday ? new Date(data.birthday) : null),
      birthdayRefused: c.birthday
        ? false
        : data.birthdayRefused ?? c.birthdayRefused,
      address: c.address?.trim() || data.address?.trim() || null,
      facebook: c.facebook?.trim() || data.facebook?.trim() || null,
      email: c.email?.trim() || data.email?.trim() || null,
    }

    const profileScore = calcProfileScore({
      phone: c.phone,
      name: merged.name,
      birthday: merged.birthday,
      birthdayRefused: merged.birthdayRefused,
      address: merged.address,
      facebook: merged.facebook,
      email: merged.email,
    })

    await db.customer.update({
      where: { id: c.id },
      data: { ...merged, profileScore },
    })

    revalidatePath("/customers")
    revalidatePath(`/customers/${c.id}`)
    revalidatePath("/pos")

    return {
      success: true,
      profileScore,
      missing: missingFields({
        phone: c.phone,
        name: merged.name,
        birthday: merged.birthday,
        birthdayRefused: merged.birthdayRefused,
        address: merged.address,
        facebook: merged.facebook,
        email: merged.email,
      }),
    }
  } catch (e: any) {
    return { error: e.message }
  }
}