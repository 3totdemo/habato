/**
 * ============================================================================
 * TRẠNG THÁI PHIẾU 3 TỐT CARE+ — NGUỒN DUY NHẤT
 * ----------------------------------------------------------------------------
 * Trước đây danh sách trạng thái được chép tay ở 4 nơi (trang danh sách, chi
 * tiết phiếu, ô cập nhật, trang đơn hàng). Thêm một trạng thái là phải nhớ sửa
 * đủ 4 chỗ — quên một chỗ là hiện mã thô kiểu "TRANSFERRED" cho khách xem.
 * File này gom lại một mối.
 *
 * 🔑 PHÂN BIỆT QUAN TRỌNG — "ĐÃ XONG" ≠ "ĐÃ TRẢ"
 *    Sửa xong nhưng khách chưa tới lấy thì MÁY VẪN Ở SHOP. Gộp hai việc này
 *    làm một thì không bao giờ biết đang giữ hộ khách bao nhiêu máy.
 *      DONE     = sửa xong, chờ khách đến lấy  → máy CÒN ở shop
 *      RETURNED = đã giao máy cho khách        → máy ĐÃ RA khỏi shop
 * ============================================================================
 */

export type WarrantyStatusKey =
  | "ACTIVE"
  | "IN_REPAIR"
  | "TRANSFERRED"
  | "CALLED"
  | "DONE"
  | "RETURNED"
  | "DECLINED"
  | "EXCHANGED"
  | "REJECTED"
  | "EXPIRED"

export type WarrantyStatusMeta = {
  key: WarrantyStatusKey
  /** Nhãn ngắn — dùng trong bảng */
  label: string
  /** Nhãn đầy đủ — dùng trong ô chọn trạng thái mới */
  longLabel: string
  cls: string
  /** true = máy ĐÃ RA khỏi shop → chốt phiếu, ghi mốc trả máy */
  closed: boolean
}

export const WARRANTY_STATUSES: WarrantyStatusMeta[] = [
  {
    key: "ACTIVE",
    label: "Đã nhận",
    longLabel: "Đã nhận — chờ chẩn đoán",
    cls: "bg-blue-100 text-blue-700 border-blue-300",
    closed: false,
  },
  {
    key: "IN_REPAIR",
    label: "Đang sửa",
    longLabel: "Đang sửa",
    cls: "bg-amber-100 text-amber-800 border-amber-300",
    closed: false,
  },
  {
    key: "TRANSFERRED",
    label: "Chuyển đi sửa",
    longLabel: "Chuyển đi sửa — gửi thợ ngoài",
    cls: "bg-red-800 text-white border-red-900",
    closed: false,
  },
  {
    key: "CALLED",
    label: "Đã gọi cho KH",
    longLabel: "Đã gọi cho khách — chờ khách tới lấy",
    cls: "bg-pink-200 text-pink-900 border-pink-400",
    closed: false,
  },
  {
    key: "DONE",
    label: "Đã xong",
    longLabel: "Đã xong — máy còn ở shop, chờ khách lấy",
    cls: "bg-green-700 text-white border-green-800",
    closed: false,
  },
  {
    key: "RETURNED",
    label: "Đã trả",
    longLabel: "Đã trả máy cho khách — đóng phiếu",
    cls: "bg-violet-600 text-white border-violet-700",
    closed: true,
  },
  {
    key: "DECLINED",
    label: "KH không sửa",
    longLabel: "Khách không sửa — trả máy nguyên trạng",
    cls: "bg-orange-200 text-orange-900 border-orange-400",
    closed: true,
  },
  {
    key: "EXCHANGED",
    label: "Khách đổi máy",
    longLabel: "Khách đổi máy — không sửa nữa",
    cls: "bg-amber-100 text-amber-900 border-amber-300",
    closed: true,
  },
  {
    key: "REJECTED",
    label: "Từ chối BH",
    longLabel: "Từ chối bảo hành — trả máy nguyên trạng",
    cls: "bg-red-100 text-red-700 border-red-300",
    closed: true,
  },
  {
    key: "EXPIRED",
    label: "Hết hạn BH",
    longLabel: "Hết hạn bảo hành",
    cls: "bg-stone-200 text-stone-700 border-stone-400",
    closed: true,
  },
]

/** Trạng thái nào coi như máy ĐÃ RA khỏi shop */
export const CLOSED_WARRANTY_STATUSES = WARRANTY_STATUSES.filter(
  (s) => s.closed
).map((s) => s.key)

/** Máy CÒN ở shop — dùng để đếm "đang giữ bao nhiêu máy của khách" */
export const OPEN_WARRANTY_STATUSES = WARRANTY_STATUSES.filter(
  (s) => !s.closed
).map((s) => s.key)

export const VALID_WARRANTY_STATUSES = WARRANTY_STATUSES.map((s) => s.key)

export function warrantyStatusMeta(key?: string | null): WarrantyStatusMeta {
  return (
    WARRANTY_STATUSES.find((s) => s.key === key) ?? {
      key: (key as WarrantyStatusKey) ?? "ACTIVE",
      label: key ?? "—",
      longLabel: key ?? "—",
      cls: "bg-gray-100 text-gray-700 border-gray-300",
      closed: false,
    }
  )
}
