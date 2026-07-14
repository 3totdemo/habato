/**
 * lib/customer-profile.ts
 * ─────────────────────────────────────────────────────────────
 * CỖ MÁY TẠO ĐỘNG LỰC.
 *
 * Ràng buộc database KHÔNG ép được nhân viên (họ luôn lách bằng "" hoặc
 * data rác). Thứ ép được họ là: tên mình đứng cuối bảng xếp hạng, và chủ
 * shop nhìn thấy điều đó.
 *
 * NGUYÊN TẮC THIẾT KẾ KPI:
 *   Thưởng cho HÀNH VI ĐÚNG, không thưởng cho KẾT QUẢ MAY MẮN.
 * → Nhân viên vẫn được đủ 20 điểm sinh nhật khi khách TỪ CHỐI cung cấp,
 *   vì họ đã làm đúng việc: đã hỏi. Nếu phạt, họ sẽ BỊA sinh nhật để cứu
 *   điểm — và ta rơi lại đúng cái bẫy data rác.
 * ─────────────────────────────────────────────────────────────
 */

export type ProfileInput = {
  phone?: string | null
  name?: string | null
  birthday?: Date | string | null
  birthdayRefused?: boolean | null
  address?: string | null
  facebook?: string | null
  email?: string | null
}

/** Trọng số — tổng = 100 */
export const PROFILE_WEIGHTS = {
  phone: 30, // định danh — không có thì không có khách
  name: 25, // gọi điện phải biết xưng hô
  birthday: 20, // 🎂 cớ gọi tự nhiên nhất năm, tỷ lệ chốt cao nhất
  address: 15, // giao hàng, biết khu vực khách ở
  facebook: 6, // Zalo/FB — hiệu quả hơn email nhiều với khách VN
  email: 4, // kênh phụ
} as const

const filled = (v: unknown) =>
  typeof v === "string" ? v.trim().length > 0 : Boolean(v)

/** Chấm điểm độ đầy đủ hồ sơ khách: 0–100 */
export function calcProfileScore(c: ProfileInput): number {
  let s = 0
  if (filled(c.phone)) s += PROFILE_WEIGHTS.phone
  if (filled(c.name)) s += PROFILE_WEIGHTS.name
  if (filled(c.birthday) || c.birthdayRefused) s += PROFILE_WEIGHTS.birthday
  if (filled(c.address)) s += PROFILE_WEIGHTS.address
  if (filled(c.facebook)) s += PROFILE_WEIGHTS.facebook
  if (filled(c.email)) s += PROFILE_WEIGHTS.email
  return Math.min(s, 100)
}

/** Nhãn hiển thị theo điểm */
export function profileLabel(score: number): {
  text: string
  color: string
  bg: string
} {
  if (score >= 85)
    return { text: "Xuất sắc", color: "text-green-700", bg: "bg-green-100" }
  if (score >= 65)
    return { text: "Khá", color: "text-blue-700", bg: "bg-blue-100" }
  if (score >= 45)
    return { text: "Tạm", color: "text-amber-700", bg: "bg-amber-100" }
  return { text: "Thiếu nhiều", color: "text-red-700", bg: "bg-red-100" }
}

/** Trường nào còn thiếu — hiện ở hồ sơ khách để nhân viên biết cần hỏi thêm gì */
export function missingFields(c: ProfileInput): string[] {
  const m: string[] = []
  if (!filled(c.name)) m.push("Tên")
  if (!filled(c.birthday) && !c.birthdayRefused) m.push("Sinh nhật")
  if (!filled(c.address)) m.push("Địa chỉ")
  if (!filled(c.facebook)) m.push("Zalo/Facebook")
  return m
}