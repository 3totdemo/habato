import { POINTS_CONFIG } from "@/lib/shop-config"

/**
 * ============================================================================
 * CẤU HÌNH CHƯƠNG TRÌNH TÍCH ĐIỂM — MỘT NƠI DUY NHẤT
 * ----------------------------------------------------------------------------
 * Mọi con số của chương trình nằm hết ở đây. Muốn đổi tỷ lệ thì sửa file này,
 * KHÔNG phải đi lục 5 chỗ trong code. Chốt ngày 20/07/2026 với chủ shop:
 *
 *   1 điểm = 1.500đ khi đổi
 *   Máy               : 300.000đ = 1 điểm  →  chi phí 0,50% doanh thu
 *   Phụ kiện & sửa    : 100.000đ = 1 điểm  →  chi phí 1,50% doanh thu
 *
 * Vì sao chia 2 mức: máy lãi mỏng (~10%) nên tỷ lệ thấp. Phụ kiện và sửa chữa
 * lãi dày (~40%) và là thứ kéo khách QUAY LẠI vài tháng một lần — đây mới là
 * chỗ đáng thưởng. Điểm không phải để giảm giá máy; điểm là cái cớ để khách
 * bước vào cửa hàng lần nữa.
 *
 * Số liệu nền khi chốt (từ dữ liệu thật):
 *   23.685 khách · 2.829 người mua ≥2 lần (11,9%) · đơn máy TB 9,37 triệu
 * ============================================================================
 */

/** 1 điểm quy ra bao nhiêu tiền khi khách đổi */
export const POINT_VALUE = POINTS_CONFIG.pointValue

/** Bao nhiêu đồng mua MÁY thì được 1 điểm */
export const EARN_PER_DEVICE = POINTS_CONFIG.earnPerDevice

/** Bao nhiêu đồng mua PHỤ KIỆN / SỬA CHỮA thì được 1 điểm */
export const EARN_PER_SERVICE = POINTS_CONFIG.earnPerService

/** Điểm hết hạn sau bao nhiêu tháng kể từ ngày nhận */
export const EXPIRE_MONTHS = POINTS_CONFIG.expireMonths

/** Nhắc khách trước khi điểm hết hạn bao nhiêu ngày (sinh việc CSKH) */
export const EXPIRE_WARN_DAYS = POINTS_CONFIG.expireWarnDays

/* ── ĐỔI ĐIỂM ────────────────────────────────────────────────────────────── */

/** Tối thiểu mỗi lần đổi — tránh vụn vặt tốn công nhân viên */
export const MIN_REDEEM_POINTS = POINTS_CONFIG.minRedeemPoints // = 30.000đ

/** Trần đổi khi mua MÁY (đồng) — bảo vệ biên lãi mỏng */
export const MAX_REDEEM_DEVICE = 300_000

/** Trần đổi khi mua PHỤ KIỆN / SỬA CHỮA — tối đa % hoá đơn */
export const MAX_REDEEM_SERVICE_PCT = 50

/* ── GIỚI THIỆU KHÁCH ─────────────────────────────────────────────────────
 *
 * LUẬT CHỐT 20/07/2026 (chủ shop quyết):
 *   Người giới thiệu nhận ĐÚNG BẰNG số điểm mà phần MÁY trong đơn của người
 *   được giới thiệu sinh ra, TRẦN 50 điểm.
 *   Chỉ tính hàng MÁY — giới thiệu người mua ốp lưng thì KHÔNG có điểm.
 *   Người được giới thiệu KHÔNG nhận thưởng.
 *
 * Vì sao luật này tốt hơn mức cố định 100 điểm:
 *   • Thưởng TỰ CO GIÃN theo giá trị thật mang về, không phải con số cứng
 *   • Giới thiệu người mua phụ kiện 150k → 0 điểm → hết cửa tạo khách ảo
 *   • Chi phí thu hút 1 khách giảm từ 187.500đ xuống ~46.500đ (đơn TB 9,37tr)
 *     = 5% lãi một đơn máy, thay vì 20% như luật cũ
 *   • Trần 50 điểm chặn trường hợp giới thiệu một đơn máy cao cấp ăn quá đậm
 * ───────────────────────────────────────────────────────────────────────── */

/** Trần điểm thưởng cho mỗi lượt giới thiệu */
export const REFERRAL_MAX_POINTS = 50 // = 75.000đ

/** Tiền MÁY trong đơn phải đạt tối thiểu bao nhiêu mới tính giới thiệu */
export const REFERRAL_MIN_DEVICE = 3_000_000

/** Giữ điểm giới thiệu bao nhiêu ngày rồi mới cộng — chống mua xong trả hàng */
export const REFERRAL_HOLD_DAYS = 7

/** Tối đa bao nhiêu lượt giới thiệu / người / tháng — chống đường dây khách ảo */
export const REFERRAL_MAX_PER_MONTH = 5

/**
 * Người giới thiệu được bao nhiêu điểm từ đơn này.
 *
 * @param deviceAmount Tiền hàng MÁY trong đơn của người được giới thiệu
 *                     (đã trừ giảm giá — không tính phụ kiện, không tính sửa chữa)
 * @returns 0 nếu đơn không đủ điều kiện
 */
export function calcReferralPoints(deviceAmount: number): number {
  const d = Math.max(0, deviceAmount)
  if (d < REFERRAL_MIN_DEVICE) return 0 // mua ốp / sửa chữa → không tính
  const earned = Math.floor(d / EARN_PER_DEVICE)
  return Math.min(REFERRAL_MAX_POINTS, earned)
}

/* ── TIỆN ÍCH ────────────────────────────────────────────────────────────── */

/** Điểm → tiền */
export function pointsToVnd(points: number): number {
  return Math.max(0, Math.floor(points)) * POINT_VALUE
}

/** Tiền → số điểm tối đa cần dùng để bù đủ số tiền đó */
export function vndToPoints(vnd: number): number {
  return Math.ceil(Math.max(0, vnd) / POINT_VALUE)
}

/**
 * Đơn này được bao nhiêu điểm.
 * Máy và phụ kiện tính RIÊNG rồi cộng lại — một đơn có cả máy lẫn ốp lưng thì
 * phần ốp vẫn được hưởng tỷ lệ cao, không bị kéo xuống theo máy.
 *
 * ⚠️ Tính trên SỐ TIỀN KHÁCH THỰC TRẢ (đã trừ giảm giá và phần đổi điểm).
 *    Không thì khách đổi điểm để mua hàng rồi lại được cộng điểm — vòng lặp.
 */
export function calcEarnedPoints(input: {
  /** Tiền hàng MÁY (có IMEI/Serial) */
  deviceAmount: number
  /** Tiền PHỤ KIỆN + SỬA CHỮA */
  serviceAmount: number
}): number {
  const d = Math.floor(Math.max(0, input.deviceAmount) / EARN_PER_DEVICE)
  const s = Math.floor(Math.max(0, input.serviceAmount) / EARN_PER_SERVICE)
  return d + s
}

/** Trần đổi điểm cho một hoá đơn (đồng) */
export function maxRedeemVnd(input: {
  deviceAmount: number
  serviceAmount: number
}): number {
  const capDevice = input.deviceAmount > 0 ? MAX_REDEEM_DEVICE : 0
  const capService = Math.floor(
    (input.serviceAmount * MAX_REDEEM_SERVICE_PCT) / 100
  )
  return capDevice + capService
}

/** Ngày hết hạn của lô điểm nhận hôm nay */
export function pointExpiryDate(from: Date = new Date()): Date {
  const d = new Date(from)
  d.setMonth(d.getMonth() + EXPIRE_MONTHS)
  return d
}

/** Câu đọc cho khách ở quầy — nhân viên đọc thẳng, khỏi nhẩm */
export function pointsSummary(points: number): string {
  if (points <= 0) return "Chưa có điểm"
  return `${points.toLocaleString("vi-VN")} điểm ≈ ${pointsToVnd(
    points
  ).toLocaleString("vi-VN")}đ`
}
