/**
 * lib/care-script.ts
 * ─────────────────────────────────────────────────────────────
 * KỊCH BẢN GỌI — thứ biến nhân viên mới thành người gọi được NGAY NGÀY ĐẦU.
 * ─────────────────────────────────────────────────────────────
 */

export type CareType =
  | "DEBT_OVERDUE" // đòi nợ quá hạn — ƯU TIÊN TUYỆT ĐỐI
  | "DEBT_DUE_SOON" // 🆕 sắp tới hạn — gọi TRƯỚC, thu dễ hơn đòi sau
  | "UPGRADE"
  | "WARRANTY_END"
  | "BIRTHDAY"
  | "VIP_SILENT"
  | "ACCESSORY"
  | "FOLLOW_UP_3D"
  | "FOLLOW_UP_3M"
  | "FOLLOW_UP_9M"

export const CARE_META: Record<
  CareType,
  {
    icon: string
    label: string
    color: string
    bg: string
    border: string
    /** Câu mở đầu — nhân viên đọc gần như nguyên văn */
    script: (name: string) => string
    /** Gọi xong bán được gì */
    sell: string
    /** Điều TUYỆT ĐỐI không làm */
    avoid: string
  }
> = {
  DEBT_OVERDUE: {
    icon: "💸",
    label: "ĐÒI NỢ QUÁ HẠN",
    color: "text-red-800",
    bg: "bg-red-50",
    border: "border-red-500",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO đây. Em gọi nhắc anh/chị khoản còn lại của đơn hàng ` +
      `đã quá hạn thanh toán rồi ạ. Anh/chị sắp xếp giúp em trong tuần này nhé? ` +
      `Anh/chị có thể chuyển khoản, hoặc ghé shop trả trực tiếp đều được ạ. ` +
      `Nếu có khó khăn gì, anh/chị cứ nói để em báo lại quản lý xem có hỗ trợ được không.`,
    sell:
      "KHÔNG BÁN GÌ. Mục tiêu duy nhất: THU TIỀN VỀ. " +
      "Đây là tiền vốn của shop đang nằm ngoài đường — không phải cơ hội bán thêm.",
    avoid:
      "❌ Đừng đe doạ, đừng nặng lời — khách sẽ trốn hẳn và ta mất trắng. " +
      "❌ Đừng chào bán gì thêm — vô duyên khi họ đang nợ. " +
      "✅ Giọng NHẸ nhưng RÕ. Luôn chốt được một MỐC NGÀY cụ thể. " +
      "✅ Khách khó khăn thật → báo quản lý, đề xuất trả góp nhỏ, đừng tự hứa.",
  },

  // 🆕 GỌI TRƯỚC KHI QUÁ HẠN — cuộc gọi rẻ nhất, hiệu quả nhất
  DEBT_DUE_SOON: {
    icon: "⏰",
    label: "Sắp tới hạn trả",
    color: "text-amber-900",
    bg: "bg-amber-50",
    border: "border-amber-400",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO đây. Em gọi nhắc nhẹ anh/chị: khoản còn lại của đơn hàng ` +
      `đến hạn vào cuối tuần này ạ. Em gọi trước để anh/chị chủ động sắp xếp thôi, ` +
      `không có gì gấp đâu ạ. Anh/chị chuyển khoản hoặc ghé shop đều được. ` +
      `Anh/chị dự kiến khi nào tiện thanh toán ạ?`,
    sell:
      "KHÔNG BÁN GÌ. Thu tiền ĐÚNG HẠN. Một cuộc gọi trước hạn thay được ba cuộc đòi nợ sau hạn.",
    avoid:
      "❌ Đừng nói giọng đòi nợ — khách CHƯA sai hẹn, họ vẫn đang trong hạn. " +
      "❌ Đừng chào bán gì. " +
      "✅ Giọng NHẮC NHẸ, tạo cảm giác shop chuyên nghiệp chứ không phải đang nghi ngờ khách. " +
      "✅ Vẫn phải chốt được MỘT MỐC NGÀY cụ thể — 'để em ghi vào sổ ạ'.",
  },

  UPGRADE: {
    icon: "🔄",
    label: "Đến kỳ đổi máy",
    color: "text-green-800",
    bg: "bg-green-50",
    border: "border-green-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO đây. Máy anh/chị mua bên em dùng cũng được 2 năm rồi. ` +
      `Đợt này bên em đang thu máy cũ giá tốt, anh/chị bù thêm ít là lên đời được máy mới luôn. ` +
      `Em báo giá thu máy của anh/chị nhé?`,
    sell: "Máy mới + thu máy cũ → LÃI 2 ĐẦU. Đơn giá lớn nhất.",
    avoid: "Đừng ép. Khách chưa muốn thì xin phép gọi lại sau 3 tháng.",
  },

  FOLLOW_UP_3D: {
    icon: "📞",
    label: "Hỏi thăm 3 ngày",
    color: "text-teal-800",
    bg: "bg-teal-50",
    border: "border-teal-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO đây. Em gọi hỏi thăm máy anh/chị mua hôm trước ` +
      `dùng có ổn không ạ? Pin, màn, sóng, camera có gì bất thường không? ` +
      `Nếu có gì lạ anh/chị cứ mang qua em kiểm tra ngay, còn trong thời gian đổi máy. ` +
      `À, anh/chị đã có ốp với cường lực cho máy chưa ạ? Bên em còn hàng hợp máy này.`,
    sell:
      "Ốp · cường lực · sạc. Nhưng ƯU TIÊN SỐ 1 là PHÁT HIỆN MÁY LỖI SỚM — " +
      "lỗi tìm ra ngày 3 thì đổi máy, khách cảm kích; tìm ra ngày 30 thì khách đã bực và đã review 1 sao.",
    avoid:
      "Đừng biến thành cuộc gọi bán hàng. Hỏi thăm TRƯỚC, chào phụ kiện SAU — và chỉ 1 lần.",
  },

  FOLLOW_UP_3M: {
    icon: "⭐",
    label: "3 tháng · Xin giới thiệu",
    color: "text-indigo-800",
    bg: "bg-indigo-50",
    border: "border-indigo-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO. Máy anh/chị dùng 3 tháng rồi, mọi thứ vẫn ổn chứ ạ? ` +
      `Nếu anh/chị hài lòng, cho em xin 1 đánh giá trên Google giúp shop với ạ — ` +
      `em gửi link qua Zalo cho tiện. Và nếu bạn bè anh/chị cần mua máy, ` +
      `cứ giới thiệu qua em, em để giá tốt cho người quen của mình.`,
    sell:
      "KHÔNG BÁN. Thu về: ĐÁNH GIÁ GOOGLE + KHÁCH GIỚI THIỆU — nguồn khách mới RẺ NHẤT anh có.",
    avoid:
      "Tuyệt đối đừng chào hàng. Khách đang hài lòng nhất chính là lúc họ sẵn lòng giới thiệu nhất — đừng phá bằng một lời chào bán.",
  },

  FOLLOW_UP_9M: {
    icon: "🔋",
    label: "9 tháng · Kiểm tra pin",
    color: "text-cyan-800",
    bg: "bg-cyan-50",
    border: "border-cyan-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO. Máy anh/chị dùng gần 1 năm rồi, thường pin bắt đầu chai ` +
      `từ mốc này. Anh/chị ghé shop em kiểm tra pin MIỄN PHÍ nhé — em đo độ chai, ` +
      `xem có cần thay không. Máy vẫn còn bảo hành nên có gì em xử lý luôn cho mình.`,
    sell:
      "Thay pin · vệ sinh máy. Quan trọng hơn: GIEO HẠT cho việc đổi máy ở tháng 18.",
    avoid:
      "Đừng gạ đổi máy ở cuộc này — còn quá sớm, khách sẽ thấy shop chỉ chăm chăm bán. " +
      "Cứ để khách tới shop, kỹ thuật viên tư vấn trực tiếp sẽ tự nhiên hơn nhiều.",
  },

  WARRANTY_END: {
    icon: "🛡️",
    label: "Sắp hết bảo hành",
    color: "text-amber-800",
    bg: "bg-amber-50",
    border: "border-amber-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO. Em gọi báo máy anh/chị sắp hết hạn bảo hành. ` +
      `Anh/chị mang máy qua em kiểm tra tổng quát MIỄN PHÍ trước khi hết hạn nhé — ` +
      `xem pin, màn, sạc còn ổn không, có gì em xử lý luôn trong bảo hành cho mình.`,
    sell: "Gia hạn BH · thay pin · dán màn · hoặc chốt đổi máy khi khách đã tới shop.",
    avoid: "Đừng gọi để BÁN ngay. Gọi để CHĂM — khách tới shop rồi mới tư vấn.",
  },

  BIRTHDAY: {
    icon: "🎂",
    label: "Sinh nhật",
    color: "text-pink-800",
    bg: "bg-pink-50",
    border: "border-pink-300",
    script: (n) =>
      `Chúc mừng sinh nhật ${n} ạ! 🎉 HABATO xin gửi lời chúc sức khoẻ và nhiều niềm vui. ` +
      `Nhân dịp này, shop tặng anh/chị 1 phần quà nhỏ (dán màn hoặc cường lực miễn phí) — ` +
      `anh/chị ghé shop lấy bất cứ lúc nào trong tháng này nhé!`,
    sell: "Không bán gì qua điện thoại. Mục tiêu: KÉO KHÁCH TỚI SHOP. Tới rồi thì bán.",
    avoid: "Đừng chào hàng trong tin sinh nhật. Làm hỏng cả thiện cảm.",
  },

  VIP_SILENT: {
    icon: "👑",
    label: "VIP im lặng",
    color: "text-purple-800",
    bg: "bg-purple-50",
    border: "border-purple-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO. Lâu rồi không thấy anh/chị ghé, em gọi hỏi thăm ` +
      `máy anh/chị dùng có ổn không ạ? Có gì cần hỗ trợ anh/chị cứ nhắn em. ` +
      `Anh/chị là khách quen của shop nên có ưu đãi riêng, khi nào cần gì anh/chị alo em nhé.`,
    sell: "KHÔNG BÁN GÌ. Mục tiêu duy nhất: GIỮ CHÂN. Mất 1 VIP = mất nhiều khách thường.",
    avoid: "Tuyệt đối đừng chào hàng. Cuộc gọi này là để khách nhớ tới shop.",
  },

  ACCESSORY: {
    icon: "🎧",
    label: "Chưa mua phụ kiện",
    color: "text-blue-800",
    bg: "bg-blue-50",
    border: "border-blue-300",
    script: (n) =>
      `Alo ${n} ạ, em bên HABATO. Máy mới anh/chị dùng có ổn không ạ? ` +
      `À em thấy hôm đó anh/chị chưa lấy ốp với cường lực — bên em còn hàng hợp máy này, ` +
      `anh/chị ghé em dán luôn cho, nhanh lắm ạ.`,
    sell: "Ốp · cường lực · sạc · tai nghe — biên lãi cao nhất shop.",
    avoid: "Ưu tiên thấp. Nếu khách đã mua chỗ khác thì thôi, đừng nài.",
  },
}

/** Kênh liên hệ nên dùng cho từng loại việc */
export const SUGGESTED_CHANNEL: Record<CareType, "CALL" | "ZALO"> = {
  DEBT_OVERDUE: "CALL", // PHẢI GỌI. Nhắn tin đòi nợ = khách đọc rồi lơ.
  DEBT_DUE_SOON: "CALL", // 🆕 gọi nhẹ, không nhắn — nhắn dễ bị coi là spam
  UPGRADE: "CALL",
  WARRANTY_END: "CALL",
  BIRTHDAY: "ZALO",
  VIP_SILENT: "CALL",
  ACCESSORY: "ZALO",
  FOLLOW_UP_3D: "CALL",
  FOLLOW_UP_3M: "ZALO",
  FOLLOW_UP_9M: "CALL",
}

export const OUTCOME_META = [
  {
    v: "CONVERTED",
    label: "✅ Chốt đơn",
    color: "bg-green-600 hover:bg-green-700 text-white",
  },
  {
    v: "INTERESTED",
    label: "👍 Quan tâm",
    color: "bg-blue-600 hover:bg-blue-700 text-white",
  },
  {
    v: "NOT_NOW",
    label: "🕐 Chưa cần",
    color: "bg-secondary hover:bg-secondary/70",
  },
  {
    v: "NO_ANSWER",
    label: "📵 Không nghe",
    color: "bg-secondary hover:bg-secondary/70",
  },
  {
    v: "REFUSED",
    label: "🚫 Từ chối",
    color: "bg-secondary hover:bg-secondary/70",
  },
] as const