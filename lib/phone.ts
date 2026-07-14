/**
 * lib/phone.ts
 * ─────────────────────────────────────────────────────────────
 * LUẬT BẤT DI BẤT DỊCH CỦA TOÀN HỆ THỐNG:
 * Mọi số điện thoại PHẢI đi qua normalizePhone() trước khi chạm database.
 * Không ngoại lệ: POS, tạo khách, tìm khách, import Excel, bảo hành.
 *
 * Vì sao: cùng một người có thể được gõ thành 0912345678 / +84912345678 /
 * 0912.345.678. Nếu không chuẩn hoá, một khách VIP sẽ bị tách thành 3 người
 * lạ — và toàn bộ CRM trở nên vô dụng.
 * ─────────────────────────────────────────────────────────────
 */

/** Đưa mọi định dạng về chuẩn duy nhất: 10 số, bắt đầu bằng 0 */
export function normalizePhone(raw: string | null | undefined): string {
  const d = (raw || "").replace(/\D/g, "") // bỏ mọi ký tự không phải số

  if (d.startsWith("84")) return "0" + d.slice(2) // 84912345678 → 0912345678
  if (d.startsWith("0")) return d //  0912345678 → giữ nguyên
  if (d.length === 9) return "0" + d //   912345678 → 0912345678

  return d
}

/**
 * Kiểm tra SĐT di động Việt Nam hợp lệ.
 * Đầu số hiện hành: 03x 05x 07x 08x 09x — đúng 10 chữ số.
 */
export function isValidVNPhone(raw: string | null | undefined): boolean {
  return /^0[35789]\d{8}$/.test(normalizePhone(raw))
}

/** Hiển thị cho người đọc: 0912345678 → "0912 345 678" */
export function formatPhone(raw: string | null | undefined): string {
  const p = normalizePhone(raw)
  if (p.length !== 10) return p
  return `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`
}

/** Che bớt số — dùng cho vai trò không được xem đầy đủ: 0912345678 → "0912***678" */
export function maskPhone(raw: string | null | undefined): string {
  const p = normalizePhone(raw)
  if (p.length !== 10) return p
  return `${p.slice(0, 4)}***${p.slice(7)}`
}

/** Thông báo lỗi tiếng Việt cho form POS */
export function phoneError(raw: string): string | null {
  const p = normalizePhone(raw)
  if (!p) return "Chưa nhập số điện thoại"
  if (p.length < 10) return "Số điện thoại thiếu chữ số"
  if (p.length > 10) return "Số điện thoại thừa chữ số"
  if (!isValidVNPhone(p)) return "Đầu số không hợp lệ (phải là 03/05/07/08/09)"
  return null
}