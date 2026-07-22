/**
 * ============================================================================
 * KHOẢNG THỜI GIAN DÙNG CHUNG — 8 mốc dựng sẵn + tuỳ chỉnh
 * ----------------------------------------------------------------------------
 * Dùng cho MỌI trang có lọc theo ngày: Báo cáo CSKH · Nhập hàng · Khách hàng ·
 * Nhật ký · Lịch sử kho · Bảo hành.
 *
 * 🔑 QUYẾT ĐỊNH THIẾT KẾ QUAN TRỌNG:
 *    Các nút dựng sẵn KHÔNG đẻ ra tham số mới trên URL. Chúng tự tính ra ngày
 *    rồi ghi thẳng vào ?from=&to= — đúng 2 tham số mà 5 trang cũ ĐANG đọc.
 *    Nhờ vậy 5 trang đó có ngay bộ lọc mới mà không phải sửa một dòng code nào,
 *    và không có nguy cơ làm hỏng thứ đang chạy tốt.
 *
 * 🕗 Tuần bắt đầu từ THỨ HAI (chuẩn Việt Nam, không phải Chủ nhật kiểu Mỹ).
 * ============================================================================
 */

export type RangeKey =
  | "today"
  | "yesterday"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "this_year"
  | "last_year"

/** Đổi Date → "YYYY-MM-DD" theo giờ MÁY NGƯỜI DÙNG (máy shop để giờ VN) */
export function toYMD(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** 00:00 của ngày đó */
function startOfDay(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

/** Thứ Hai của tuần chứa ngày đó */
function startOfWeek(d: Date): Date {
  const x = startOfDay(d)
  const dow = x.getDay() // 0 = CN, 1 = T2 ... 6 = T7
  const back = dow === 0 ? 6 : dow - 1 // CN lùi 6 ngày về T2
  x.setDate(x.getDate() - back)
  return x
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

export const RANGE_PRESETS: {
  key: RangeKey
  label: string
  calc: (now: Date) => { from: Date; to: Date }
}[] = [
  {
    key: "today",
    label: "Hôm nay",
    calc: (now) => ({ from: startOfDay(now), to: startOfDay(now) }),
  },
  {
    key: "yesterday",
    label: "Hôm qua",
    calc: (now) => {
      const y = addDays(startOfDay(now), -1)
      return { from: y, to: y }
    },
  },
  {
    key: "this_week",
    label: "Tuần này",
    calc: (now) => ({ from: startOfWeek(now), to: startOfDay(now) }),
  },
  {
    key: "last_week",
    label: "Tuần trước",
    calc: (now) => {
      const mon = addDays(startOfWeek(now), -7)
      return { from: mon, to: addDays(mon, 6) }
    },
  },
  {
    key: "this_month",
    label: "Tháng này",
    calc: (now) => ({
      from: new Date(now.getFullYear(), now.getMonth(), 1),
      to: startOfDay(now),
    }),
  },
  {
    key: "last_month",
    label: "Tháng trước",
    calc: (now) => ({
      from: new Date(now.getFullYear(), now.getMonth() - 1, 1),
      to: new Date(now.getFullYear(), now.getMonth(), 0), // ngày 0 = ngày cuối tháng trước
    }),
  },
  {
    key: "this_year",
    label: "Năm nay",
    calc: (now) => ({
      from: new Date(now.getFullYear(), 0, 1),
      to: startOfDay(now),
    }),
  },
  {
    key: "last_year",
    label: "Năm trước",
    calc: (now) => ({
      from: new Date(now.getFullYear() - 1, 0, 1),
      to: new Date(now.getFullYear() - 1, 11, 31),
    }),
  },
]

/**
 * ĐỌC ?from=&to= Ở PHÍA MÁY CHỦ.
 *
 * Chuỗi "2026-07-20" được hiểu là NGÀY VIỆT NAM, nên phải trừ 7 tiếng để ra
 * đúng mốc UTC lưu trong database. Không làm bước này thì lọc "hôm nay" sẽ
 * lấy nhầm từ 7h sáng hôm nay đến 7h sáng mai.
 */
const VN_OFFSET = 7 * 60 * 60 * 1000

export function parseRange(
  from?: string,
  to?: string,
  fallbackDays = 30
): { from: Date; to: Date; label: string; isDefault: boolean } {
  const now = new Date()

  const fromUTC = from
    ? new Date(new Date(`${from}T00:00:00.000Z`).getTime() - VN_OFFSET)
    : null
  const toUTC = to
    ? new Date(new Date(`${to}T23:59:59.999Z`).getTime() - VN_OFFSET)
    : null

  if (!fromUTC && !toUTC) {
    return {
      from: new Date(now.getTime() - fallbackDays * 86400000),
      to: now,
      label: `${fallbackDays} ngày qua`,
      isDefault: true,
    }
  }

  const f = fromUTC ?? new Date(now.getTime() - fallbackDays * 86400000)
  const t = toUTC ?? now

  const fmt = (s?: string) =>
    s ? s.split("-").reverse().join("/") : ""

  const label = from && to
    ? `${fmt(from)} – ${fmt(to)}`
    : from
    ? `từ ${fmt(from)}`
    : `đến ${fmt(to)}`

  return { from: f, to: t, label, isDefault: false }
}
/* ══════════════════════════════════════════════════════════════════════════
 * 🆕 MỐC NGÀY THEO GIỜ VIỆT NAM — DÙNG Ở PHÍA MÁY CHỦ
 *
 * VÌ SAO PHẢI CÓ:
 *   Máy chủ Vercel chạy giờ UTC. `new Date().setHours(0,0,0,0)` cắt theo giờ
 *   MÁY CHỦ, nên "hôm nay" của nó bắt đầu lúc 7h sáng giờ Việt Nam.
 *
 *   Hậu quả thấy được: 6h sáng chủ shop mở Tổng quan, ô "Doanh thu hôm nay"
 *   vẫn đang hiện số của HÔM QUA — vì với máy chủ thì chưa sang ngày mới.
 *   Đơn bán lúc 6h30 sáng cũng bị tính nhầm sang hôm qua.
 *
 *   Hai hàm dưới cắt đúng theo NGÀY VIỆT NAM, trả về mốc UTC tương ứng để
 *   so sánh thẳng với dữ liệu trong database.
 * ══════════════════════════════════════════════════════════════════════════ */

/** 00:00:00.000 hôm nay theo giờ Việt Nam */
export function startOfDayVN(now: Date = new Date()): Date {
  const vn = new Date(now.getTime() + VN_OFFSET)
  vn.setUTCHours(0, 0, 0, 0)
  return new Date(vn.getTime() - VN_OFFSET)
}

/** 23:59:59.999 hôm nay theo giờ Việt Nam */
export function endOfDayVN(now: Date = new Date()): Date {
  return new Date(startOfDayVN(now).getTime() + 86_400_000 - 1)
}

/** Cộng/trừ n ngày rồi cắt về 00:00 giờ VN */
export function addDaysVN(base: Date, n: number): Date {
  return startOfDayVN(new Date(base.getTime() + n * 86_400_000))
}
