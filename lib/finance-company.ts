import { FINANCE_PARTNERS } from "@/lib/shop-config"

/**
 * ============================================================================
 * CÔNG TY TÀI CHÍNH — NGUỒN DUY NHẤT
 * ----------------------------------------------------------------------------
 * Trước đây danh sách này nằm cứng trong credit-sale-panel.tsx. Giờ có thêm
 * màn Thu hộ cũng cần — tách ra dùng chung để hai nơi không bao giờ lệch
 * (bán trả góp ghi "HD Saison", thu hộ ghi "HD SAISON" thì báo cáo tách đôi).
 * ============================================================================
 */
export const FINANCE_COMPANIES = FINANCE_PARTNERS

/** Màu nhãn cho từng công ty — nhìn bảng là phân biệt được ngay */
export const FINANCE_CLS: Record<string, string> = {
  "Home Credit": "bg-red-100 text-red-800 border-red-300",
  "FE Credit": "bg-blue-100 text-blue-800 border-blue-300",
  "HD Saison": "bg-amber-100 text-amber-900 border-amber-300",
  "Mirae Asset": "bg-violet-100 text-violet-800 border-violet-300",
  "Shinhan Finance": "bg-sky-100 text-sky-800 border-sky-300",
  Khác: "bg-gray-100 text-gray-700 border-gray-300",
}

export function financeCls(name?: string | null): string {
  return FINANCE_CLS[name ?? ""] ?? "bg-gray-100 text-gray-700 border-gray-300"
}
