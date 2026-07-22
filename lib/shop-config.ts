/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  HỒ SƠ SHOP — FILE DUY NHẤT CẦN SỬA KHI TRIỂN KHAI CHO KHÁCH HÀNG MỚI   ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 *
 * 🎯 MỤC ĐÍCH
 *    Gom TOÀN BỘ thông tin riêng của từng shop vào một chỗ. Nhân bản phần mềm
 *    cho shop mới = sửa file này + chạy seed, KHÔNG phải đi tìm-thay 79 chỗ
 *    rải rác trong 24 file như trước.
 *
 * 🔴 QUY TẮC BẤT DI BẤT DỊCH
 *    1. Mọi thứ RIÊNG của shop (tên, địa chỉ, tỷ lệ, danh sách thợ…) → ĐỂ ĐÂY
 *    2. Mọi thứ CHUNG của ngành (luật IMEI, kế toán, quy trình) → ĐỂ Ở CODE
 *    3. Không bao giờ gõ cứng tên shop vào bất kỳ file nào khác
 *
 * ⚠️ SAU KHI SỬA FILE NÀY
 *    Chạy: npm run build → kiểm tra lại trang Đăng nhập, hoá đơn in, và
 *    trang tra cứu IMEI công khai. Ba chỗ đó lộ thương hiệu rõ nhất.
 */

/* ══════════════════════════════════════════════════════════════════════════
 * 1 · THƯƠNG HIỆU
 * ════════════════════════════════════════════════════════════════════════ */
export const SHOP = {
  /** Tên đầy đủ — hiện ở đầu hoá đơn, trang đăng nhập, tiêu đề trình duyệt */
  name: "Di Động 3 Tốt",
  /** Tên ngắn — hiện ở thanh bên khi màn hình hẹp */
  shortName: "3 Tốt",
  /** Khẩu hiệu — dưới tên shop */
  slogan: "Chất lượng · Giá · Hậu mãi",
  /** Tên miền — dùng cho liên kết tra cứu IMEI gửi khách */
  domain: "3totmobile.vn",
  /** Số hotline chung (để trống nếu mỗi chi nhánh một số) */
  hotline: "",
  /** Đường dẫn logo trong thư mục public/ */
  logo: "/logo.png",
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * 2 · CHI NHÁNH
 *
 * ⚠️ Danh sách này chỉ dùng cho SEED (tạo dữ liệu lần đầu). Sau khi chạy,
 *    chi nhánh nằm trong database — sửa thêm/bớt ở trang Cài đặt, KHÔNG sửa
 *    ở đây nữa.
 * ════════════════════════════════════════════════════════════════════════ */
export const SEED_BRANCHES = [
  {
    id: "shop1", // mã ngắn, không dấu — dùng làm khoá
    name: "Shop 1 · 41 Quang Trung",
    address: "41 Quang Trung",
    phone: "",
  },
  {
    id: "shop2",
    name: "Shop 2 · 145 Quang Trung",
    address: "145 Quang Trung",
    phone: "",
  },
] as const

/* ══════════════════════════════════════════════════════════════════════════
 * 3 · TÍCH ĐIỂM
 *
 * 🔴 ĐỌC KỸ TRƯỚC KHI ĐỔI — đây là TIỀN, không phải con số trang trí.
 *
 *    Biên lãi máy chỉ khoảng 10%, phụ kiện và sửa chữa khoảng 40%. Vì vậy
 *    tỷ lệ tích điểm phải KHÁC NHAU giữa hai nhóm. Cho máy tỷ lệ cao bằng
 *    phụ kiện là ăn hết lãi.
 *
 *    Cách tính giá trị thực: POINT_VALUE / EARN_PER_DEVICE = % chiết khấu.
 *      1.500 / 300.000 = 0,5%  ← máy (an toàn với biên 10%)
 *      1.500 / 100.000 = 1,5%  ← phụ kiện & sửa (an toàn với biên 40%)
 * ════════════════════════════════════════════════════════════════════════ */
export const POINTS_CONFIG = {
  /** 1 điểm quy ra bao nhiêu đồng khi khách đổi */
  pointValue: 1_500,
  /** Mua MÁY: bao nhiêu đồng được 1 điểm */
  earnPerDevice: 300_000,
  /** Mua PHỤ KIỆN / trả tiền SỬA: bao nhiêu đồng được 1 điểm */
  earnPerService: 100_000,
  /** Điểm hết hạn sau bao nhiêu tháng */
  expireMonths: 12,
  /** Nhắc khách trước khi hết hạn bao nhiêu ngày */
  expireWarnDays: 30,
  /** Tối thiểu bao nhiêu điểm mới được đổi */
  minRedeemPoints: 20,
  /** Đơn có MÁY: tối đa đổi được bao nhiêu tiền */
  maxRedeemDevice: 300_000,
  /** Đơn chỉ phụ kiện/sửa: tối đa đổi bao nhiêu % hoá đơn */
  maxRedeemServiceRatio: 0.5,
  /** Thưởng giới thiệu: trần bao nhiêu điểm một lượt */
  referralMaxPoints: 50,
  /** Đơn của người được giới thiệu phải có tiền MÁY tối thiểu */
  referralMinDevice: 3_000_000,
  /** Giữ điểm giới thiệu bao nhiêu ngày mới cộng (chống mua xong trả hàng) */
  referralHoldDays: 7,
  /** Tối đa bao nhiêu lượt giới thiệu một người một tháng */
  referralMaxPerMonth: 5,
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * 4 · ĐƠN ĐẶT CỌC
 * ════════════════════════════════════════════════════════════════════════ */
export const RESERVATION_CONFIG = {
  /** Giữ máy thêm bao nhiêu ngày sau lịch hẹn */
  holdDaysAfterExpected: 4,
  /** Hoàn cọc có trừ phí không? 0 = hoàn đủ 100% */
  refundFeePercent: 0,
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * 5 · THU HỘ TRẢ GÓP
 *
 * ⚠️ Đây là tiền của công ty tài chính nằm trong két shop. Ngưỡng càng ngắn
 *    càng an toàn — nhưng ngắn quá thì báo động suốt, nhân viên nhờn.
 * ════════════════════════════════════════════════════════════════════════ */
export const BILL_CONFIG = {
  /** Giữ quá bao nhiêu ngày thì nhắc nhẹ (vàng) */
  holdWarnDays: 1,
  /** Giữ quá bao nhiêu ngày thì báo động (đỏ, hiện ở Tổng quan) */
  holdAlertDays: 2,
  /** Shop có thu phí dịch vụ không? 0 = không thu */
  serviceFee: 0,
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * 6 · CÔNG TY TÀI CHÍNH
 *    Mỗi shop hợp tác với những bên khác nhau. Thêm/bớt tuỳ thực tế.
 * ════════════════════════════════════════════════════════════════════════ */
export const FINANCE_PARTNERS = [
  "Home Credit",
  "FE Credit",
  "HD Saison",
  "Mirae Asset",
  "Shinhan Finance",
  "Khác",
] as const

/* ══════════════════════════════════════════════════════════════════════════
 * 7 · THỢ SỬA / NƠI GỬI MÁY
 *
 * 🔴 ĐÂY LÀ PHẦN RIÊNG TƯ NHẤT — tên người thật của từng shop.
 *    Khi bàn giao cho khách hàng mới, PHẢI xoá sạch danh sách này và nhập
 *    lại theo thợ của họ. Để sót là lộ thông tin nội bộ shop cũ.
 *
 *    Màu (cls) dùng lớp Tailwind — chọn màu tương phản cao để nhìn bảng là
 *    phân biệt được ngay ai đang giữ máy.
 * ════════════════════════════════════════════════════════════════════════ */
export const REPAIR_PLACES_CONFIG = [
  { name: "Thợ A", cls: "bg-red-800 text-white border-red-900" },
  { name: "Thợ B", cls: "bg-amber-900 text-white border-amber-950" },
  { name: "Thợ C", cls: "bg-green-700 text-white border-green-800" },
  { name: "Gửi ngoài", cls: "bg-violet-600 text-white border-violet-700" },
  { name: "Tự sửa tại shop", cls: "bg-sky-600 text-white border-sky-700" },
] as const

/* ══════════════════════════════════════════════════════════════════════════
 * 8 · TÌNH TRẠNG MÁY — nhãn gợi ý khi nhập hàng / thu cũ
 *
 *    Đây chỉ là LỐI TẮT. Nhân viên luôn gõ tay được, vì máy cũ mỗi con một
 *    kiểu. Đừng ép chọn trong danh sách.
 * ════════════════════════════════════════════════════════════════════════ */
export const CONDITION_PRESETS_CONFIG = [
  "Zin All · HT 98-99%",
  "Zin All · HT 95-97%",
  "Đã thay pin",
  "Đã thay màn",
  "Có lỗi nhẹ",
  "Máy lỗi · cần sửa",
] as const

/* ══════════════════════════════════════════════════════════════════════════
 * 9 · NGƯỠNG CÔNG NỢ KHÁCH
 * ════════════════════════════════════════════════════════════════════════ */
export const DEBT_CONFIG = {
  /** Khách mới tối đa được nợ bao nhiêu */
  newCustomerLimit: 5_000_000,
  /** Khách quen (đã mua từ 3 đơn) tối đa bao nhiêu */
  regularCustomerLimit: 20_000_000,
  /** Quá bao nhiêu ngày thì tính là nợ quá hạn */
  overdueDays: 30,
} as const

/* ══════════════════════════════════════════════════════════════════════════
 * 10 · TÀI KHOẢN KHỞI TẠO
 *
 * 🔴 ĐỔI MẬT KHẨU NGAY SAU KHI BÀN GIAO. Danh sách này chỉ để chạy lần đầu.
 *    Mật khẩu dạng <vaitro>123 là để dễ nhớ lúc cài đặt — TUYỆT ĐỐI không
 *    để nguyên khi shop bắt đầu bán hàng thật.
 * ════════════════════════════════════════════════════════════════════════ */
export const SEED_USERS = [
  { email: "owner@shop.vn", name: "Chủ shop", role: "OWNER" },
  { email: "manager@shop.vn", name: "Quản lý", role: "MANAGER" },
  { email: "sales@shop.vn", name: "Nhân viên bán hàng", role: "SALES" },
  { email: "cskh@shop.vn", name: "Chăm sóc khách hàng", role: "CSKH" },
  { email: "ketoan@shop.vn", name: "Kế toán", role: "ACCOUNTING" },
  { email: "kho@shop.vn", name: "Nhân viên kho", role: "WAREHOUSE" },
] as const
