import { SHOP } from "@/lib/shop-config"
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
  | "POINTS_EXPIRING"
  | "RES_NO_DEPOSIT"
  | "RES_PROGRESS"
  | "RES_READY"
  | "RES_EXPIRING"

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
      `Alo ${n} ạ, em bên ${SHOP.name} đây. Em gọi nhắc anh/chị khoản còn lại của đơn hàng ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name} đây. Em gọi nhắc nhẹ anh/chị: khoản còn lại của đơn hàng ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name} đây. Máy anh/chị mua bên em dùng cũng được 2 năm rồi. ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name} đây. Em gọi hỏi thăm máy anh/chị mua hôm trước ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name}. Máy anh/chị dùng 3 tháng rồi, mọi thứ vẫn ổn chứ ạ? ` +
      `Nếu anh/chị hài lòng, cho em xin 1 đánh giá trên Google giúp shop với ạ — ` +
      `em gửi link qua Zalo cho tiện. Và nếu bạn bè anh/chị cần mua máy, ` +
      `cứ giới thiệu qua em, em để giá tốt cho người quen của mình.`,
    sell:
      "KHÔNG BÁN. Thu về: ĐÁNH GIÁ GOOGLE + KHÁCH GIỚI THIỆU — nguồn khách mới RẺ NHẤT anh có.",
    avoid:
      "Tuyệt đối đừng chào hàng. Khách đang hài lòng nhất chính là lúc họ sẵn lòng giới thiệu nhất — đừng phá bằng một lời chào bán.",
  },

  RES_READY: {
    icon: "📦",
    label: "Hàng về — mời lấy",
    color: "text-blue-900",
    bg: "bg-blue-50",
    border: "border-blue-500",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Máy anh/chị đặt đã về shop rồi ạ. ` +
      `Em giữ sẵn cho mình, anh/chị sắp xếp ghé lấy giúp em nhé. ` +
      `Ghé lúc nào em cũng có mặt ạ.`,
    sell: "Phụ kiện đi kèm · dán màn · ốp lưng. Khách đang hào hứng nhận máy.",
    avoid:
      "ĐỪNG để khách chờ. Đây là việc GẤP NHẤT trong ngày — khách đã trả tiền " +
      "trước mà gọi chậm là mất niềm tin.",
  },

  RES_EXPIRING: {
    icon: "⏰",
    label: "Sắp hết hạn giữ",
    color: "text-red-900",
    bg: "bg-red-50",
    border: "border-red-500",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Đơn mình đặt shop giữ tới ngày mai là hết hạn ạ. ` +
      `Anh/chị cố gắng ghé giúp em, hoặc báo em một tiếng để em gia hạn thêm. ` +
      `Em không muốn mình bị lỡ mất máy.`,
    sell: "KHÔNG bán gì. Chỉ chốt lịch khách đến, hoặc gia hạn.",
    avoid:
      "ĐỪNG doạ huỷ đơn. Nói theo hướng GIÚP khách giữ chỗ, không phải ép.",
  },

  RES_PROGRESS: {
    icon: "🔎",
    label: "Đã cọc — báo tiến độ",
    color: "text-violet-900",
    bg: "bg-violet-50",
    border: "border-violet-400",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Em gọi báo anh/chị tiến độ đơn mình ạ. ` +
      `Em vẫn đang tìm đúng máy anh/chị cần, có tin em báo ngay. ` +
      `Anh/chị yên tâm, tiền cọc shop giữ nguyên ạ.`,
    sell:
      "KHÔNG bán gì. Mục tiêu duy nhất: khách yên tâm tiền cọc và không huỷ đơn.",
    avoid:
      "ĐỪNG hứa ngày chắc chắn nếu chưa có hàng. Hứa rồi lỡ là mất niềm tin gấp đôi.",
  },

  RES_NO_DEPOSIT: {
    icon: "💬",
    label: "Tư vấn chưa chốt",
    color: "text-slate-800",
    bg: "bg-slate-50",
    border: "border-slate-400",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Hôm trước anh/chị có hỏi em về máy, ` +
      `em gọi xem anh/chị đã quyết chưa ạ. Shop đang còn hàng, ` +
      `anh/chị cần em giữ thì báo em nhé.`,
    sell: "Chốt đơn · mời cọc giữ máy nếu khách còn đắn đo.",
    avoid:
      "ĐỪNG gọi quá 2 lần nếu khách không phản hồi — thành làm phiền, mất thiện cảm.",
  },

  POINTS_EXPIRING: {
    icon: "🎁",
    label: "Điểm sắp hết hạn",
    color: "text-amber-900",
    bg: "bg-amber-50",
    border: "border-amber-400",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Em gọi báo anh/chị là điểm tích luỹ của mình ` +
      `sắp hết hạn rồi ạ. Anh/chị ghé shop đổi lấy ốp, cường lực hay trừ vào ` +
      `tiền sửa máy đều được — coi như quà shop tặng lại. Không mua gì cũng ` +
      `không sao, em chỉ sợ mình quên rồi phí mất.`,
    sell:
      "Phụ kiện · vệ sinh máy · dán cường lực. Khách vào shop lấy quà thì thường mua thêm.",
    avoid:
      "ĐỪNG ép mua. Đây là cuộc gọi TẶNG QUÀ, không phải bán hàng — nghe ra mùi " +
      "chào hàng là hỏng cả thiện cảm. Nói xong để khách tự quyết.",
  },

  FOLLOW_UP_9M: {
    icon: "🔋",
    label: "9 tháng · Kiểm tra pin",
    color: "text-cyan-800",
    bg: "bg-cyan-50",
    border: "border-cyan-300",
    script: (n) =>
      `Alo ${n} ạ, em bên ${SHOP.name}. Máy anh/chị dùng gần 1 năm rồi, thường pin bắt đầu chai ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name}. Em gọi báo máy anh/chị sắp hết hạn bảo hành. ` +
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
      `Chúc mừng sinh nhật ${n} ạ! 🎉 ${SHOP.name} xin gửi lời chúc sức khoẻ và nhiều niềm vui. ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name}. Lâu rồi không thấy anh/chị ghé, em gọi hỏi thăm ` +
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
      `Alo ${n} ạ, em bên ${SHOP.name}. Máy mới anh/chị dùng có ổn không ạ? ` +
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
  POINTS_EXPIRING: "ZALO", // nhắn Zalo lịch sự hơn gọi — đây là tặng quà
  RES_READY: "CALL", // hàng về phải GỌI, nhắn tin khách không thấy kịp
  RES_EXPIRING: "CALL",
  RES_PROGRESS: "ZALO",
  RES_NO_DEPOSIT: "ZALO",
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
/* ==========================================================================
 * ⬇️⬇️⬇️  DÁN VÀO CUỐI FILE lib/care-script.ts  ⬇️⬇️⬇️
 *
 * KỊCH BẢN GỌI THEO LOẠI HOÁ ĐƠN
 *
 * Đây là LÝ DO THẬT SỰ của cả tính năng này.
 * Thêm một cột vào database chẳng có giá trị gì — giá trị nằm ở chỗ
 * NHÂN VIÊN ĐỌC ĐÚNG CÂU khi khách nhấc máy.
 * ========================================================================== */

export type InvoiceKind = "NEW_SALE" | "REPAIR" | "WARRANTY"

export const INVOICE_KIND_META: Record<
  InvoiceKind,
  { icon: string; label: string; color: string; bg: string; border: string }
> = {
  NEW_SALE: {
    icon: "🛍️",
    label: "Mua hàng mới",
    color: "text-emerald-800",
    bg: "bg-emerald-50",
    border: "border-emerald-300",
  },
  REPAIR: {
    icon: "🔧",
    label: "Sửa chữa · Kỹ thuật",
    color: "text-orange-800",
    bg: "bg-orange-50",
    border: "border-orange-300",
  },
  WARRANTY: {
    icon: "🛡️",
    label: "Bảo hành",
    color: "text-blue-800",
    bg: "bg-blue-50",
    border: "border-blue-300",
  },
}

/**
 * Kịch bản gọi lại sau 3 ngày — KHÁC HẲN NHAU theo loại hoá đơn.
 *
 * Đây là chỗ tính năng này ăn tiền. Cùng một cuộc gọi "hỏi thăm 3 ngày",
 * nhưng nói với người vừa mua máy mới và người vừa sửa màn là hai việc khác nhau.
 */
export const FOLLOWUP_3D_BY_KIND: Record<
  InvoiceKind,
  { script: (name: string, device: string) => string; goal: string; avoid: string }
> = {
  NEW_SALE: {
    script: (n, d) =>
      `Em chào ${n} ạ, em bên ${SHOP.name}. Anh/chị dùng ${d} mấy hôm nay có ổn không ạ? ` +
      `Pin, sóng, cảm ứng có gì lạ không ạ? Có gì anh/chị cứ nhắn em, shop hỗ trợ ngay.`,
    goal:
      "BẮT LỖI SỚM. Máy có vấn đề mà phát hiện trong tuần đầu thì đổi được, " +
      "khách vẫn vui. Để 1 tháng sau khách mới kêu là đã muộn — họ đã bực rồi.",
    avoid: "Đừng chào bán gì trong cuộc này. Đây là cuộc gọi CHĂM, không phải cuộc gọi BÁN.",
  },

  REPAIR: {
    script: (n, d) =>
      `Em chào ${n} ạ, em bên ${SHOP.name}. Máy ${d} shop sửa hôm trước, ` +
      `anh/chị dùng lại thấy ổn chưa ạ? Chỗ đã sửa có bị lại không ạ? ` +
      `Nếu có gì bất thường anh/chị mang qua, shop kiểm tra lại miễn phí.`,
    goal:
      "GIỮ UY TÍN NGHỀ SỬA. Khách sửa máy luôn có một nỗi lo thầm: " +
      "'liệu có bị lại không, có bị tráo đồ không'. Cuộc gọi này DẬP TẮT nỗi lo đó. " +
      "Khách tin tay nghề rồi thì lần sau hỏng gì cũng mang tới.",
    avoid:
      "TUYỆT ĐỐI không hỏi 'máy MỚI dùng ổn không' — họ không mua máy mới. " +
      "Hỏi câu đó là khách biết ngay shop không nhớ họ là ai. Và không chào bán máy mới: " +
      "người vừa bỏ tiền sửa máy cũ là người KHÔNG muốn mua máy mới lúc này.",
  },

  WARRANTY: {
    script: (n, d) =>
      `Em chào ${n} ạ, em bên ${SHOP.name}. Máy ${d} shop vừa bảo hành cho anh/chị, ` +
      `giờ dùng đã ổn chưa ạ? Em gọi để chắc chắn máy chạy tốt rồi mới yên tâm.`,
    goal:
      "CỨU LẤY LÒNG TIN. Khách phải dùng bảo hành nghĩa là họ ĐÃ có trải nghiệm xấu " +
      "với máy mua ở shop mình. Đây là khách DỄ MẤT NHẤT — và cũng là khách " +
      "trung thành nhất nếu shop xử lý tử tế. Cuộc gọi này quyết định họ đi hay ở.",
    avoid:
      "Đừng nhắc lại lỗi máy một cách vô tình ('máy anh hỏng màn đúng không ạ'). " +
      "Đừng chào bán BẤT CỨ THỨ GÌ. Khách đang ở trạng thái nghi ngờ — bán hàng lúc này " +
      "là xác nhận nỗi nghi ngờ đó.",
  },
}