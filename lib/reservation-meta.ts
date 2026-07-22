/**
 * ============================================================================
 * TRẠNG THÁI ĐƠN ĐẶT — NGUỒN DUY NHẤT
 * Nhãn + màu + hành động tiếp theo, để 3 màn hình không bao giờ lệch nhau.
 * ============================================================================
 */
export type ResStatus =
  | "CONSULTING"
  | "DEPOSITED"
  | "READY"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED"

export const RES_STATUS: {
  key: ResStatus
  label: string
  cls: string
  /** Đơn còn đang chạy — cần bám sát */
  open: boolean
  /** Câu nhắc nhân viên: giờ phải làm gì */
  next: string
}[] = [
  {
    key: "CONSULTING",
    label: "Đang tư vấn",
    cls: "bg-slate-200 text-slate-800 border-slate-400",
    open: true,
    next: "Khách chưa cọc — gọi lại chốt hoặc mời cọc giữ máy",
  },
  {
    key: "DEPOSITED",
    label: "Đã cọc",
    cls: "bg-violet-600 text-white border-violet-700",
    open: true,
    next: "Shop đang giữ tiền khách — tìm hàng, báo tiến độ cho khách",
  },
  {
    key: "READY",
    label: "Có hàng — chờ khách",
    cls: "bg-blue-600 text-white border-blue-700",
    open: true,
    next: "Máy đã sẵn — GỌI KHÁCH ĐẾN LẤY",
  },
  {
    key: "COMPLETED",
    label: "Đã mua",
    cls: "bg-emerald-600 text-white border-emerald-700",
    open: false,
    next: "Xong — đã tạo đơn bán và trừ cọc",
  },
  {
    key: "CANCELLED",
    label: "Đã huỷ",
    cls: "bg-red-100 text-red-700 border-red-300",
    open: false,
    next: "Đã huỷ, cọc đã hoàn (nếu có)",
  },
  {
    key: "EXPIRED",
    label: "Quá hạn giữ",
    cls: "bg-amber-100 text-amber-900 border-amber-400",
    open: true,
    next: "Quá ngày giữ — gọi khách xác nhận, hoặc hoàn cọc và nhả máy",
  },
]

export function resStatusMeta(k?: string | null) {
  return (
    RES_STATUS.find((s) => s.key === k) ?? {
      key: "CONSULTING" as ResStatus,
      label: k ?? "—",
      cls: "bg-gray-100 text-gray-700 border-gray-300",
      open: true,
      next: "",
    }
  )
}

export const OPEN_RES_STATUS = RES_STATUS.filter((s) => s.open).map((s) => s.key)
