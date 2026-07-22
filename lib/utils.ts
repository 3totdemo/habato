import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * cn() - gộp class Tailwind an toàn (tránh conflict utility)
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ==========================================================================
 * TIỀN TỆ
 * ========================================================================== */

/**
 * Format tiền VND: 15000000 → "15.000.000 ₫"
 */
export function formatVND(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return "—";
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * Format số có dấu chấm, KHÔNG kèm ký hiệu ₫: 15000000 → "15.000.000"
 * Dùng cho ô nhập liệu, bảng biểu cần gọn
 */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("vi-VN").format(n);
}

/**
 * Đọc số tiền người dùng gõ (có dấu chấm/phẩy) → number
 * "15.000.000đ" → 15000000
 */
export function parseVND(input: string): number {
  const digits = input.replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : 0;
}

/* ==========================================================================
 * IMEI
 * ========================================================================== */

/**
 * Làm sạch IMEI: bỏ mọi ký tự không phải số
 */
export function cleanIMEI(imei: string): string {
  return (imei || "").trim().replace(/\D/g, "");
}

/**
 * Format IMEI để đọc dễ: "354569110123456" → "35 456911 012345 6"
 * (Luật Luhn 15 chữ số)
 */
export function formatIMEI(imei: string): string {
  const clean = cleanIMEI(imei);
  if (clean.length !== 15) return imei;
  return `${clean.slice(0, 2)} ${clean.slice(2, 8)} ${clean.slice(8, 14)} ${clean.slice(14)}`;
}

/**
 * Validate IMEI - kiểm tra 15 chữ số + Luhn checksum
 */
export function isValidIMEI(imei: string): boolean {
  const clean = cleanIMEI(imei);
  if (clean.length !== 15) return false;

  // Luhn algorithm
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = parseInt(clean[i], 10);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/* ==========================================================================
 * NGÀY THÁNG
 * ========================================================================== */

/**
 * Format ngày: "11/07/2026"
 */
export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  return new Intl.DateTimeFormat("vi-VN", {
    // 🔴 BẮT BUỘC khai múi giờ. Máy chủ Vercel chạy giờ UTC, không khai thì
    //    mọi mốc thời gian hiện SỚM HƠN 7 TIẾNG so với giờ Việt Nam.
    //    Đây là lý do phiếu Care+ nhận lúc 9h52 sáng lại hiện thành 02:52.
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

/**
 * Format ngày giờ: "11/07/2026 14:30"
 */
export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", // 🔴 xem ghi chú ở formatDate
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

/**
 * Số ngày kể từ 1 mốc đến hôm nay (dùng cho "máy tồn kho bao lâu")
 */
export function daysSince(date: Date | string): number {
  const d = new Date(date);
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Tính số ngày bảo hành còn lại
 */
export function warrantyDaysLeft(
  soldDate: Date | string,
  warrantyMonths: number
): number {
  const sold = new Date(soldDate);
  const end = new Date(sold);
  end.setMonth(end.getMonth() + warrantyMonths);
  const now = new Date();
  const diffMs = end.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

/**
 * Ngày hết hạn bảo hành
 */
export function warrantyExpiryDate(
  soldDate: Date | string,
  warrantyMonths: number
): Date {
  const end = new Date(soldDate);
  end.setMonth(end.getMonth() + warrantyMonths);
  return end;
}

/* ==========================================================================
 * MÃ CHỨNG TỪ
 * ========================================================================== */

/**
 * Sinh mã chứng từ: PREFIX-YYYYMMDD-XXXX
 *
 *   HD = Hoá đơn bán
 *   TH = Trả hàng            ← Giai đoạn 2
 *   BH = Phiếu bảo hành
 *   NK = Nhập kho
 *   DC = Điều chuyển kho
 *   XH = Xuất huỷ (máy hỏng)
 */
export function generateOrderCode(
  prefix: "HD" | "TH" | "BH" | "NK" | "DC" | "XH" | "PC"| "PT" = "HD"
): string {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${ymd}-${rand}`;
}

/* ==========================================================================
 * KHÁC
 * ========================================================================== */

/**
 * Làm sạch số điện thoại VN: bỏ ký tự thừa, giữ 10 số
 */
export function cleanPhone(phone: string): string {
  return (phone || "").trim().replace(/\D/g, "");
}

/**
 * Format SĐT dễ đọc: "0987654321" → "0987 654 321"
 */
export function formatPhone(phone: string): string {
  const c = cleanPhone(phone);
  if (c.length !== 10) return phone;
  return `${c.slice(0, 4)} ${c.slice(4, 7)} ${c.slice(7)}`;
}

/**
 * Tính lãi gộp + biên lợi nhuận (%)
 */
export function calcProfit(salePrice: number, costPrice: number) {
  const profit = salePrice - costPrice;
  const margin =
    salePrice > 0 ? Number(((profit / salePrice) * 100).toFixed(1)) : 0;
  return { profit, margin };
}