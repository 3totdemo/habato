/**
 * ============================================================================
 * PHÂN LOẠI PHIẾU 3 TỐT CARE+ — quản lý đơn sửa chữa theo nhóm việc
 * ----------------------------------------------------------------------------
 * Lấy đúng 6 nhóm chủ shop đang dùng ngoài thực tế (bảng tính Excel).
 * Mỗi nhóm một màu để nhìn bảng là phân biệt được ngay, không phải đọc chữ.
 *
 * Vì sao lưu dạng CHỮ chứ không dùng enum của database:
 *   Thêm một nhóm việc mới mà phải chạy migration + deploy lại thì quá nặng
 *   cho một shop bán lẻ. Để dạng chữ thì chỉ cần sửa file này.
 * ============================================================================
 */

export type RepairTypeMeta = {
  key: string
  label: string
  /** Lớp màu Tailwind cho nhãn */
  cls: string
  /** Giải thích ngắn — hiện khi rê chuột, tránh nhân viên chọn nhầm nhóm */
  hint: string
}

export const REPAIR_TYPES: RepairTypeMeta[] = [
  {
    key: "SUA_KHACH_LE",
    label: "Sửa khách lẻ",
    cls: "bg-rose-100 text-rose-800 border-rose-300",
    hint: "Khách vãng lai mang máy tới sửa — khách trả tiền",
  },
  {
    key: "BAO_HANH_DA_SUA",
    label: "Bảo hành đã sửa",
    cls: "bg-amber-900/10 text-amber-900 border-amber-700/40",
    hint: "Máy shop đã sửa trước đó, nay lỗi lại — sửa lại miễn phí",
  },
  {
    key: "BAO_HANH_MAY_SHOP",
    label: "Bảo hành máy shop",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-300",
    hint: "Máy khách mua của shop, còn hạn bảo hành",
  },
  {
    key: "HO_TRO_KHACH",
    label: "Hỗ trợ khách",
    cls: "bg-violet-100 text-violet-800 border-violet-300",
    hint: "Việc nhỏ làm giúp khách — không thu tiền, giữ quan hệ",
  },
  {
    key: "XU_LY_MAY_NHA",
    label: "Xử lý máy nhà",
    cls: "bg-stone-200 text-stone-800 border-stone-400",
    hint: "Máy tồn kho của shop cần sửa/làm đẹp trước khi bán",
  },
  {
    key: "MAY_DA_MUA_CUA_SHOP",
    label: "Máy đã mua của shop",
    cls: "bg-green-800/15 text-green-900 border-green-700/40",
    hint: "Máy khách từng mua ở shop, đã hết hạn BH — khách trả tiền",
  },
]

export function repairTypeMeta(key?: string | null): RepairTypeMeta | null {
  if (!key) return null
  return REPAIR_TYPES.find((t) => t.key === key) ?? null
}

/* ==========================================================================
 * NƠI SỬA / THỢ NHẬN MÁY
 *
 * Lấy đúng danh sách + màu chủ shop đang dùng ngoài bảng tính, để nhìn bảng
 * là nhận ra thợ ngay, không phải đọc chữ.
 *
 * Danh sách này chỉ là GỢI Ý BAN ĐẦU. Gõ tên thợ mới một lần là lần sau nó
 * tự nằm trong gợi ý (hàm getRepairPlaces đọc thẳng từ dữ liệu đã dùng).
 * ========================================================================== */

export type RepairPlaceMeta = { name: string; cls: string }

export const REPAIR_PLACES: RepairPlaceMeta[] = [
  { name: "A TIẾN SỬA", cls: "bg-red-800 text-white border-red-900" },
  { name: "A VƯƠNG SỬA", cls: "bg-amber-900 text-white border-amber-950" },
  { name: "A HÙNG SỬA", cls: "bg-green-700 text-white border-green-800" },
  { name: "ĐẠI A-Z SỬA", cls: "bg-violet-600 text-white border-violet-700" },
  { name: "anh Tùng", cls: "bg-amber-100 text-amber-900 border-amber-300" },
  { name: "TUẤN ANH", cls: "bg-sky-600 text-white border-sky-700" },
  { name: "Thắng Trần", cls: "bg-gray-200 text-gray-800 border-gray-400" },
  { name: "E Đức XL", cls: "bg-red-600 text-white border-red-700" },
  { name: "E Hùng XL", cls: "bg-red-600 text-white border-red-700" },
]

/** Chỉ tên — dùng cho danh sách gợi ý */
export const DEFAULT_REPAIR_PLACES = REPAIR_PLACES.map((p) => p.name)

/**
 * Màu của một nơi sửa. So khớp KHÔNG phân biệt hoa thường và dấu cách thừa,
 * để "a vương sửa" gõ tay vẫn ra đúng màu như nút bấm sẵn.
 * Tên lạ (thợ mới) → nhãn trung tính, vẫn đọc được, không vỡ giao diện.
 */
export function repairPlaceCls(name?: string | null): string {
  const k = (name || "").trim().toLowerCase()
  if (!k) return ""
  const hit = REPAIR_PLACES.find((p) => p.name.trim().toLowerCase() === k)
  return hit ? hit.cls : "bg-slate-100 text-slate-700 border-slate-300"
}
