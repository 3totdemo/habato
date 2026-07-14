/**
 * lib/customer-segment.ts
 * ─────────────────────────────────────────────────────────────
 * PHÂN KHÚC KHÁCH HÀNG — thuần logic, không cần AI, không cần thư viện.
 *
 * Gọi lại calcSegment() SAU MỖI ĐƠN HÀNG và lưu vào Customer.segment.
 * KHÔNG tính lại mỗi lần đọc — nếu không, mọi truy vấn CRM sẽ chậm dần
 * theo số lượng khách, và tới 5.000 khách là hệ thống lê lết.
 * ─────────────────────────────────────────────────────────────
 */

import type { CustomerSegment } from "@prisma/client"

/** ── Ngưỡng — điểm khởi đầu hợp lý cho shop di động.
 *  Sau 3 THÁNG chạy thật, nhìn dữ liệu rồi chỉnh.
 *  Đừng chỉnh trước khi có dữ liệu — đó là đoán mò. */
export const SEGMENT_RULES = {
  VIP_SPENT: 40_000_000, // ≥ 40 triệu
  VIP_ORDERS: 3, // hoặc ≥ 3 đơn
  LOYAL_ORDERS: 2,
  LOYAL_DAYS: 365,
  ACTIVE_DAYS: 180, // 6 tháng
  AT_RISK_DAYS: 365, // im lặng 6–12 tháng
  NEW_DAYS: 180,
} as const

const daysSince = (d: Date | null | undefined): number =>
  !d ? Infinity : Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000)

export function calcSegment(c: {
  totalSpent: number
  orderCount: number
  lastOrderAt: Date | null
}): CustomerSegment {
  const R = SEGMENT_RULES
  const days = daysSince(c.lastOrderAt)

  // Chưa mua gì → khách mới
  if (c.orderCount === 0) return "NEW"

  // Đã rời bỏ — xét TRƯỚC cả VIP: một VIP im lặng 2 năm không còn là VIP.
  if (days > R.AT_RISK_DAYS) return "CHURNED"

  // VIP — số ít khách tạo phần lớn lợi nhuận
  if (c.totalSpent >= R.VIP_SPENT || c.orderCount >= R.VIP_ORDERS) return "VIP"

  // Nguy cơ rời bỏ — NHÓM CỨU ĐƯỢC. Quá 12 tháng là mất hẳn.
  if (days > R.ACTIVE_DAYS) return "AT_RISK"

  // Trung thành — nguồn giới thiệu tốt nhất
  if (c.orderCount >= R.LOYAL_ORDERS && days <= R.LOYAL_DAYS) return "LOYAL"

  // Mới — CỬA SỔ VÀNG. Đơn thứ 2 quyết định họ ở lại hay đi mãi.
  if (c.orderCount === 1 && days <= R.NEW_DAYS) return "NEW"

  return "ACTIVE"
}

/** Nhãn hiển thị */
export const SEGMENT_META: Record<
  CustomerSegment,
  { label: string; icon: string; color: string; bg: string; action: string }
> = {
  VIP: {
    label: "VIP",
    icon: "👑",
    color: "text-amber-800",
    bg: "bg-amber-100",
    action: "Chủ shop trực tiếp chăm. Ưu đãi riêng, không công khai.",
  },
  LOYAL: {
    label: "Trung thành",
    icon: "💚",
    color: "text-green-800",
    bg: "bg-green-100",
    action: "Xin review, tặng mã giới thiệu. Nguồn khách mới rẻ nhất.",
  },
  ACTIVE: {
    label: "Đang hoạt động",
    icon: "🔵",
    color: "text-blue-800",
    bg: "bg-blue-100",
    action: "Chăm bình thường. Nhắm bán phụ kiện – dịch vụ.",
  },
  NEW: {
    label: "Mới",
    icon: "⚪",
    color: "text-slate-700",
    bg: "bg-slate-100",
    action: "CỬA SỔ VÀNG — đơn thứ 2 quyết định họ ở lại hay đi.",
  },
  AT_RISK: {
    label: "Nguy cơ rời bỏ",
    icon: "🟠",
    color: "text-orange-800",
    bg: "bg-orange-100",
    action: "GỌI NGAY. Nhóm này còn cứu được — quá 12 tháng là mất.",
  },
  CHURNED: {
    label: "Đã rời bỏ",
    icon: "⚫",
    color: "text-neutral-700",
    bg: "bg-neutral-200",
    action: "Không gọi lẻ. Gom lại chạy 1 chiến dịch khuyến mãi.",
  },
}

/** Chu kỳ đổi máy di động: 18–30 tháng. Dùng cho CareTask UPGRADE. */
export const UPGRADE_CYCLE = { MIN_MONTHS: 18, MAX_MONTHS: 30 } as const

/** Ngày hết bảo hành = ngày bán + số tháng bảo hành */
export function calcWarrantyEnd(soldAt: Date, warrantyMonths: number): Date {
  const d = new Date(soldAt)
  d.setMonth(d.getMonth() + warrantyMonths)
  return d
}