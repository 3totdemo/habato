import { BILL_CONFIG } from "@/lib/shop-config"

/**
 * ============================================================================
 * NGƯỠNG CẢNH BÁO THU HỘ — để ở lib, KHÔNG để trong file "use server"
 * ----------------------------------------------------------------------------
 * 🔴 BÀI HỌC 21/07/2026 — VÌ SAO FILE NÀY TỒN TẠI:
 *
 *    Next.js chỉ cho phép file có `"use server"` export HÀM ASYNC. Em để hai
 *    hằng số này trong actions/bill-collection.ts nên build gãy:
 *      "Only async functions are allowed to be exported in a 'use server' file"
 *
 *    Đáng nói là `npx tsc --noEmit` KHÔNG bắt được lỗi này — đây là luật của
 *    trình đóng gói Next.js, không phải luật của TypeScript. Nên từ nay hằng
 *    số, kiểu, danh mục dùng chung đều để ở lib/, chỉ hàm mới nằm ở actions/.
 * ============================================================================
 */

/** Giữ quá bao nhiêu ngày thì nhắc nhẹ (vàng) */
export const HOLD_WARN_DAYS = BILL_CONFIG.holdWarnDays

/** Giữ quá bao nhiêu ngày thì báo động (đỏ, hiện luôn ở Tổng quan) */
export const HOLD_ALERT_DAYS = BILL_CONFIG.holdAlertDays
