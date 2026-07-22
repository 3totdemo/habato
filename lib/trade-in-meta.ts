/**
 * TRẠNG THÁI PHIẾU THU CŨ — nguồn duy nhất cho mọi màn hình.
 */
export const TRADE_IN_STATUS = [
  {
    key: "PENDING_QC",
    label: "Chờ kỹ thuật kiểm",
    cls: "bg-amber-100 text-amber-900 border-amber-400",
    open: true,
    next: "Kỹ thuật kiểm/test máy · sửa nếu cần · rồi mở bán",
  },
  {
    key: "READY",
    label: "Đã mở bán",
    cls: "bg-emerald-600 text-white border-emerald-700",
    open: false,
    next: "Máy đã vào kho bán được",
  },
  {
    key: "CANCELLED",
    label: "Đã huỷ",
    cls: "bg-gray-200 text-gray-700 border-gray-400",
    open: false,
    next: "",
  },
] as const

export function tradeInStatusMeta(k?: string | null) {
  return (
    TRADE_IN_STATUS.find((s) => s.key === k) ?? {
      key: "PENDING_QC" as const,
      label: k ?? "—",
      cls: "bg-gray-100 text-gray-700 border-gray-300",
      open: true,
      next: "",
    }
  )
}
