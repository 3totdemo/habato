/**
 * ============================================================================
 * CHUẨN HOÁ TÊN SẢN PHẨM — dùng để BẮT TRÙNG
 * ----------------------------------------------------------------------------
 * Vì sao cần: database chỉ ép DUY NHẤT cột `sku`. Tên thì tự do.
 * Chức năng "Tạo nhanh" lại tự sinh SKU = tên + 5 số cuối thời gian,
 * nên tạo 2 lần cùng một tên sẽ ra 2 mã hàng khác nhau mà KHÔNG ai bị chặn.
 * Hậu quả đã đo được trên dữ liệu thật: 24 nhóm tên trùng, cá biệt 5 mã/1 tên.
 *
 * Hàm này quy mọi cách viết về CÙNG MỘT CHUỖI để so sánh:
 *   "iPhone 14 Pro Max Quốc tế 128G – Khay sim"
 *   "IPHONE 14 PRO MAX QUOC TE 128G - KHAY SIM"
 *   "iphone  14   pro max quốc tế 128g khay sim"
 *        → đều thành: "iphone 14 pro max quoc te 128g khay sim"
 *
 * Chạy được ở CẢ máy chủ lẫn trình duyệt (không phụ thuộc Prisma/Postgres),
 * nên không cần cài extension unaccent cho Supabase.
 * ============================================================================
 */

export function normProductName(raw: string): string {
  return (raw || "")
    .normalize("NFD") // tách dấu tiếng Việt ra khỏi chữ cái
    .replace(/[\u0300-\u036f]/g, "") // bỏ dấu
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ") // mọi ký tự lạ (– , . / …) → dấu cách
    .trim()
    .replace(/\s+/g, " ") // gộp nhiều dấu cách thành một
}

/** Hai tên có phải cùng một mặt hàng không? */
export function isSameProductName(a: string, b: string): boolean {
  const x = normProductName(a)
  return x.length > 0 && x === normProductName(b)
}