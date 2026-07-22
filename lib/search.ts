/**
 * ============================================================================
 * TÌM KIẾM DÙNG CHUNG — MỘT LUẬT CHO CẢ APP
 * ----------------------------------------------------------------------------
 * VẤN ĐỀ ĐÃ CÓ:
 *   Mỗi màn hình tự viết cách tìm riêng, nên hành xử khác nhau:
 *     • Bán hàng      → tách từ, gõ kiểu gì cũng ra          ✅
 *     • Nhập hàng     → phải gõ liền một mạch đúng thứ tự    ❌
 *     • Hàng hoá      → phải gõ liền một mạch                ❌
 *     • Kho           → không bỏ dấu, gõ "cuong luc" trượt   ❌
 *   Nhân viên dùng màn này quen tay, sang màn kia thấy "máy hỏng".
 *
 * LUẬT CHUNG TỪ NAY:
 *   1. Bỏ dấu tiếng Việt   → "cuong luc" tìm được "Cường lực"
 *   2. Không phân biệt hoa thường
 *   3. TÁCH TỪ, mọi từ đều phải khớp, KHÔNG cần đúng thứ tự
 *        "max 14 pro"  →  iPhone 14 Pro Max        ✅
 *   4. Dự phòng nén chuỗi → gõ dính liền vẫn ra
 *        "14pro" "s24ultra"                        ✅
 * ============================================================================
 */

/** Bỏ dấu tiếng Việt + chữ thường */
export function fold(s: string): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
}

/** Chỉ giữ chữ và số — để "14pro" khớp được "14 Pro" */
export function compact(s: string): string {
  return fold(s).replace(/[^a-z0-9]/g, "")
}

/** Tách câu tìm thành các từ đã bỏ dấu */
export function words(query: string): string[] {
  return fold(query.trim()).split(/\s+/).filter(Boolean)
}

/**
 * SO KHỚP PHÍA TRÌNH DUYỆT.
 * @param haystack Gộp mọi thứ cần tìm được: tên + mã + ghi chú...
 */
export function matchWords(haystack: string, query: string): boolean {
  const w = words(query)
  if (w.length === 0) return true

  const h = fold(haystack)
  if (w.every((x) => h.includes(x))) return true

  // Dự phòng: người dùng gõ dính liền không dấu cách
  const c = compact(query)
  return c.length >= 3 && compact(haystack).includes(c)
}

/**
 * ĐIỂM ƯU TIÊN — khớp ở ĐẦU tên thì đẩy lên trên.
 * Gõ "iphone 14" thì "iPhone 14 Pro" phải đứng trước "Ốp iPhone 14".
 */
export function matchScore(label: string, query: string): number {
  const h = fold(label)
  let s = 0
  for (const w of words(query)) {
    const i = h.indexOf(w)
    if (i === 0) s += 3 // đúng đầu chuỗi
    else if (h.includes(` ${w}`)) s += 2 // đầu một từ
    else if (i > 0) s += 1
  }
  return s
}

/**
 * DỰNG ĐIỀU KIỆN LỌC CHO PRISMA (phía máy chủ).
 *
 * Mỗi TỪ phải xuất hiện ở ÍT NHẤT MỘT trong các cột — và mọi từ đều phải
 * khớp. Nhờ vậy gõ "iphone 128g" sẽ ra máy có "iPhone" trong tên và "128G"
 * trong tên, hoặc "iPhone" trong tên và "128G" trong mã.
 *
 * ⚠️ Postgres `contains` KHÔNG bỏ được dấu tiếng Việt (cần extension unaccent
 *    mà Supabase chưa bật). Nên phía máy chủ chỉ lọc thô cho nhẹ tải, phần
 *    bỏ dấu để trình duyệt lọc lại bằng matchWords().
 *
 * @example
 *   const where = buildWordFilter(["name", "sku"], "max 14 pro")
 *   // → { AND: [ {OR:[{name:{contains:"max"}},{sku:{contains:"max"}}]}, ... ] }
 */
export function buildWordFilter(
  fields: string[],
  query: string
): any | undefined {
  const raw = (query ?? "").trim()
  if (!raw) return undefined

  const parts = raw.split(/\s+/).filter(Boolean)
  if (parts.length === 0) return undefined

  return {
    AND: parts.map((w) => ({
      OR: fields.map((f) => ({
        [f]: { contains: w, mode: "insensitive" as const },
      })),
    })),
  }
}
