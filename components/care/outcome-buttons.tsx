// ============================================================================
// FILE MỚI — đặt tại: components/care/outcome-buttons.tsx
// ----------------------------------------------------------------------------
// Khối nút "Kết quả cuộc liên hệ" — TỰ ĐỔI theo mục đích của việc.
// Client Component. Chỉ nhận vào `purpose` (chính là task.type) và callback
// `onPick(outcome)`. Bấm 1 nút = gọi onPick với đúng giá trị enum.
//
// CÁCH DÙNG trong card CSKH (chỗ đang có 5 nút cứng):
//   import { OutcomeButtons } from "@/components/care/outcome-buttons"
//   ...
//   <OutcomeButtons
//     purpose={task.type}
//     disabled={submitting}
//     onPick={(outcome) => handleComplete(outcome)}  // hàm submit sẵn có của Sếp:
//                                                     // đọc ô "khách nói gì" + gọi completeCareTask
//   />
// ============================================================================

"use client"

import { getOutcomeButtons, OUTCOME_TONE, type CareOutcome } from "@/lib/care-outcomes"

export function OutcomeButtons({
  purpose,
  onPick,
  disabled,
}: {
  purpose?: string | null
  onPick: (outcome: CareOutcome) => void
  disabled?: boolean
}) {
  const buttons = getOutcomeButtons(purpose)

  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-stone-600">
        Chọn kết quả để HOÀN THÀNH việc (bấm 1 nút là xong):
      </div>

      <div className="flex flex-wrap gap-2">
        {buttons.map((b) => (
          <button
            key={b.label}
            type="button"
            disabled={disabled}
            onClick={() => onPick(b.outcome)}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${OUTCOME_TONE[b.tone]}`}
          >
            {b.emoji} {b.label}
          </button>
        ))}
      </div>

      <div className="text-xs text-stone-400">
        📵 “Không nghe” không đóng việc — hệ thống tự hẹn gọi lại sau 2 ngày.
      </div>
    </div>
  )
}