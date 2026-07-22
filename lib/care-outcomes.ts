// ============================================================================
// FILE MỚI — đặt tại: lib/care-outcomes.ts
// ----------------------------------------------------------------------------
// "Bộ não" quyết định NÚT KẾT QUẢ hiện ra theo TỪNG MỤC ĐÍCH chăm sóc.
//
// NGUYÊN TẮC VÀNG: mọi nhãn nút đều quy về ĐÚNG 5 giá trị enum có sẵn
//   (CONVERTED · INTERESTED · NOT_NOW · NO_ANSWER · REFUSED).
//   → KHÔNG đổi database, KHÔNG cần migrate, báo cáo /reports/care vẫn chạy y nguyên.
//
// QUY ƯỚC:
//   • CONVERTED = MỤC TIÊU của việc đó ĐẠT (thu được tiền / khách sẽ tới / đồng ý đổi…)
//   • REFUSED, NOT_NOW mà có ghi chú → tự lên mục "Khách đang nói gì" trong báo cáo.
//   • NO_ANSWER (📵) KHÔNG đóng việc — hệ thống tự hẹn gọi lại sau 2 ngày.
// ============================================================================

export type CareOutcome =
  | "CONVERTED"
  | "INTERESTED"
  | "NOT_NOW"
  | "NO_ANSWER"
  | "REFUSED"

export type OutcomeButton = {
  label: string
  emoji: string
  outcome: CareOutcome
  tone: "green" | "blue" | "amber" | "grey" | "red"
}

// Lớp màu Tailwind cho từng "tone" — dùng chung cho mọi nút
export const OUTCOME_TONE: Record<OutcomeButton["tone"], string> = {
  green: "bg-emerald-600 text-white hover:bg-emerald-700",
  blue: "bg-blue-600 text-white hover:bg-blue-700",
  amber: "bg-amber-500 text-white hover:bg-amber-600",
  grey: "bg-stone-100 text-stone-700 border border-stone-300 hover:bg-stone-200",
  red: "bg-red-600 text-white hover:bg-red-700",
}

// Luôn có "Không nghe" — nút duy nhất KHÔNG đóng việc mà hẹn gọi lại
const NO_ANSWER: OutcomeButton = {
  label: "Không nghe",
  emoji: "📵",
  outcome: "NO_ANSWER",
  tone: "grey",
}

// Bộ MẶC ĐỊNH (loại việc chưa cấu hình riêng, hoặc liên hệ tự phát) — khung bán hàng
export const DEFAULT_OUTCOMES: OutcomeButton[] = [
  { label: "Chốt đơn", emoji: "✅", outcome: "CONVERTED", tone: "green" },
  { label: "Quan tâm", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
  { label: "Chưa cần", emoji: "⏳", outcome: "NOT_NOW", tone: "grey" },
  NO_ANSWER,
  { label: "Từ chối", emoji: "⛔", outcome: "REFUSED", tone: "red" },
]

// Nút PHÙ HỢP TỪNG MỤC ĐÍCH. Key = CareTask.type
export const OUTCOME_PRESETS: Record<string, OutcomeButton[]> = {
  BIRTHDAY: [
    { label: "Khách sẽ ghé lấy quà", emoji: "🎁", outcome: "CONVERTED", tone: "green" },
    { label: "Đã gửi lời chúc", emoji: "💬", outcome: "INTERESTED", tone: "blue" },
    NO_ANSWER,
    { label: "Không phản hồi", emoji: "🙁", outcome: "REFUSED", tone: "red" },
  ],

  DEBT_OVERDUE: [
    { label: "Đã thu được", emoji: "💰", outcome: "CONVERTED", tone: "green" },
    { label: "Hứa trả (hẹn ngày)", emoji: "🤝", outcome: "INTERESTED", tone: "blue" },
    { label: "Xin khất", emoji: "⏳", outcome: "NOT_NOW", tone: "amber" },
    NO_ANSWER,
    { label: "Chây ì / chối nợ", emoji: "🚫", outcome: "REFUSED", tone: "red" },
  ],

  DEBT_DUE_SOON: [
    { label: "Đã thu trước hạn", emoji: "💰", outcome: "CONVERTED", tone: "green" },
    { label: "Khách xác nhận sẽ trả", emoji: "🤝", outcome: "INTERESTED", tone: "blue" },
    NO_ANSWER,
    { label: "Có dấu hiệu khất", emoji: "⚠️", outcome: "NOT_NOW", tone: "amber" },
  ],

  WARRANTY_END: [
    { label: "Sẽ mang máy tới", emoji: "🛠️", outcome: "CONVERTED", tone: "green" },
    { label: "Cân nhắc", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
    { label: "Chưa cần", emoji: "⏳", outcome: "NOT_NOW", tone: "grey" },
    NO_ANSWER,
  ],

  UPGRADE: [
    { label: "Chốt đổi máy", emoji: "✅", outcome: "CONVERTED", tone: "green" },
    { label: "Quan tâm", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
    { label: "Chưa tới lúc", emoji: "⏳", outcome: "NOT_NOW", tone: "grey" },
    NO_ANSWER,
    { label: "Không đổi", emoji: "⛔", outcome: "REFUSED", tone: "red" },
  ],

  VIP_SILENT: [
    { label: "Đã hỏi thăm, khách vui", emoji: "💬", outcome: "INTERESTED", tone: "blue" },
    { label: "Khách có nhu cầu mua", emoji: "🛍️", outcome: "CONVERTED", tone: "green" },
    NO_ANSWER,
    { label: "Khách không hài lòng", emoji: "🙁", outcome: "REFUSED", tone: "red" },
  ],

  FOLLOW_UP_3D: [
    { label: "Máy dùng tốt", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
    { label: "Máy trục trặc (hẹn mang tới)", emoji: "🔧", outcome: "CONVERTED", tone: "green" },
    NO_ANSWER,
    { label: "Khách phàn nàn", emoji: "🙁", outcome: "REFUSED", tone: "red" },
  ],

  FOLLOW_UP_3M: [
    { label: "Đồng ý đánh giá / giới thiệu", emoji: "⭐", outcome: "CONVERTED", tone: "green" },
    { label: "Hài lòng", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
    NO_ANSWER,
    { label: "Từ chối", emoji: "🙁", outcome: "REFUSED", tone: "red" },
  ],

  FOLLOW_UP_9M: [
    { label: "Sẽ mang kiểm tra pin", emoji: "🔋", outcome: "CONVERTED", tone: "green" },
    { label: "Máy còn tốt", emoji: "👍", outcome: "INTERESTED", tone: "blue" },
    { label: "Chưa cần", emoji: "⏳", outcome: "NOT_NOW", tone: "grey" },
    NO_ANSWER,
  ],
}

/** Trả về bộ nút đúng mục đích; không có cấu hình riêng → dùng bộ mặc định */
export function getOutcomeButtons(purpose?: string | null): OutcomeButton[] {
  if (purpose && OUTCOME_PRESETS[purpose]) return OUTCOME_PRESETS[purpose]
  return DEFAULT_OUTCOMES
}