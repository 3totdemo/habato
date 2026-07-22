import { Card } from "@/components/ui/card"
import { getMyCareProgress } from "@/actions/care"
import { CheckCircle2, PhoneCall, Coins, ListChecks } from "lucide-react"

/**
 * app/(app)/care/care-today-progress.tsx  (SERVER COMPONENT — thêm mới)
 * ─────────────────────────────────────────────────────────────
 * Thanh TIẾN ĐỘ HÔM NAY của CHÍNH người đang đăng nhập — đặt đầu trang /care.
 * Tạo cảm giác hoàn thành: "đã xong X/Y việc" → gọi hết thì màn báo "Xong việc hôm nay".
 * Khác dải chỉ số cũ (30 ngày, cả nhóm) — cái này là RIÊNG TÔI, TRONG HÔM NAY.
 *
 * Dùng lại getMyCareProgress() sẵn có — không sửa gì code cũ. Chỉ hiện SỐ LƯỢNG việc.
 *
 * Cắm vào app/(app)/care/page.tsx:
 *   import CareTodayProgress from "./care-today-progress"
 *   ...đặt <CareTodayProgress /> ngay dưới khối HEADER (trước ô tìm SĐT).
 */
export default async function CareTodayProgress() {
  const p = await getMyCareProgress()
  if (!p) return null // không có quyền CSKH → ẩn

  // Không có việc nào hôm nay (chưa làm gì, cũng chẳng còn gì) → nhắn nhẹ nhàng
  if (p.total === 0) {
    return (
      <Card className="mb-5 flex items-center gap-3 border-green-300 bg-green-50 p-4">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" />
        <p className="text-sm font-medium text-green-800">
          Hôm nay chưa có việc chăm sóc nào cần gọi — nhẹ nhàng nhé ☕
        </p>
      </Card>
    )
  }

  // Đã gọi hết việc hôm nay → cảm giác hoàn thành
  if (p.allDone) {
    return (
      <Card className="mb-5 border-green-300 bg-green-50 p-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-green-600" />
          <div className="flex-1">
            <p className="font-semibold text-green-800">
              Xong việc hôm nay 🎉
            </p>
            <p className="text-sm text-green-700">
              Đã xử lý {p.doneToday} việc · gọi {p.calls} cuộc
              {p.converted > 0 && <> · chốt/hẹn {p.converted}</>}
              {p.debtCollected > 0 && <> · thu nợ {p.debtCollected}</>}
            </p>
          </div>
        </div>
      </Card>
    )
  }

  // Còn việc → thanh tiến độ
  return (
    <Card className="mb-5 border-primary/40 bg-primary/5 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-semibold">
          <ListChecks className="h-5 w-5 text-primary" />
          Tiến độ của tôi hôm nay
        </p>
        <p className="text-sm font-bold text-primary">
          {p.doneToday}/{p.total} việc ({p.percent}%)
        </p>
      </div>

      {/* Thanh tiến độ */}
      <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${p.percent}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
        <span className="font-medium text-primary">Còn {p.remaining} việc cần gọi</span>
        <span className="inline-flex items-center gap-1">
          <PhoneCall className="h-3 w-3" /> Đã gọi {p.calls} cuộc
        </span>
        {p.converted > 0 && (
          <span className="text-green-700">✅ Chốt/hẹn {p.converted}</span>
        )}
        {p.debtCollected > 0 && (
          <span className="inline-flex items-center gap-1 text-green-700">
            <Coins className="h-3 w-3" /> Thu nợ {p.debtCollected}
          </span>
        )}
      </div>
    </Card>
  )
}