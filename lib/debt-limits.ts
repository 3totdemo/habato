/**
 * lib/debt-limits.ts
 * ─────────────────────────────────────────────────────────────
 * ⚠️ Hằng số phải nằm ở lib/, KHÔNG được ở actions/.
 *    File "use server" chỉ export được async function — mọi export
 *    ở đó đều bị Next.js biến thành endpoint HTTP công khai.
 *
 * ⚙️ SỬA 3 SỐ NÀY LÀ ĐỔI ĐƯỢC LUẬT BÁN NỢ — không cần đụng code.
 * ─────────────────────────────────────────────────────────────
 */
export const DEBT_LIMITS = {
  /** SALES cho nợ tối đa bao nhiêu 1 đơn (VND) */
  SALES_MAX_DEBT: 2_000_000,

  /** Nợ không được vượt quá % này của giá trị đơn (0.3 = 30%) */
  MAX_DEBT_RATIO: 0.3, // khách phải trả trước ≥ 70%

  /** Quá hạn bao nhiêu ngày thì tính là nợ xấu */
  OVERDUE_ALERT_DAYS: 0,
} as const

/** Vai được duyệt nợ vượt hạn mức + được bán trả góp shop */
export const DEBT_APPROVER_ROLES = ["OWNER", "ADMIN", "MANAGER"]

/** Vai được xem sổ công nợ + ghi phiếu thu */
export const DEBT_MANAGER_ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"]

/** Vai được đòi nợ (gọi điện) */
export const DEBT_COLLECTOR_ROLES = [
  "OWNER",
  "ADMIN",
  "MANAGER",
  "ACCOUNTING",
  "CSKH",
]