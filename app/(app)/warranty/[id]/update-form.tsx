"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatVND } from "@/lib/utils"
import { updateWarrantyStatus } from "@/actions/warranty"
import { WARRANTY_STATUSES } from "@/lib/warranty-status"

/**
 * ⚠️ WarrantyStatus theo schema.prisma:
 *    ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 *
 * 💰 MÔ HÌNH LÃI MỚI:
 *    cost      = Tiền sửa THU KHÁCH (doanh thu lần sửa)
 *    partsCost = Tiền LINH KIỆN bỏ ra   ← thêm mới
 *    Lãi sửa   = cost − partsCost  → cộng thẳng vào lợi nhuận tháng, áp cho MỌI phiếu.
 */
/* Danh sách lấy từ lib/warranty-status.ts — thêm trạng thái chỉ sửa 1 chỗ */
const STATUS_OPTIONS = WARRANTY_STATUSES.map((s) => ({
  value: s.key,
  label: s.longLabel,
  closed: s.closed,
}))

type Props = {
  id: string
  status: string
  diagnosis: string
  solution: string
  cost: number
  partsCost?: number // ← thêm mới; mặc định 0 nếu trang chi tiết chưa truyền
}

export function UpdateForm({
  id,
  status: initStatus,
  diagnosis: initD,
  solution: initS,
  cost: initC,
  partsCost: initP = 0,
}: Props) {
  const router = useRouter()
  const [status, setStatus] = useState(initStatus)
  const [diagnosis, setDiagnosis] = useState(initD)
  const [solution, setSolution] = useState(initS)
  const [cost, setCost] = useState(initC.toString())
  const [partsCost, setPartsCost] = useState(initP.toString())
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  // Cảnh báo khi đóng phiếu
  const isClosing = ["DONE", "REJECTED", "EXPIRED"].includes(status)

  // Xem trước Lãi sửa ngay khi gõ
  const laiSua = (Number(cost) || 0) - (Number(partsCost) || 0)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")

    startTransition(async () => {
      const result = await updateWarrantyStatus(id, status as any, {
        diagnosis: diagnosis || undefined,
        solution: solution || undefined,
        cost: cost ? Number(cost) : undefined,
        partsCost: partsCost ? Number(partsCost) : undefined, // ← gửi thêm
      })

      if ((result as any).error) {
        setMessage("Lỗi: " + (result as any).error)
      } else {
        setMessage("✓ Cập nhật thành công")
        router.refresh()
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Trạng thái mới
        </label>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="w-full h-10 mt-1 rounded-md border px-3 text-sm bg-background"
        >
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {isClosing && (
          <p className="mt-1 text-xs text-amber-700">
            ⚠ Chọn trạng thái này sẽ ĐÓNG phiếu — nếu là máy shop thì máy chuyển
            về trạng thái ĐÃ BÁN (khách nhận lại máy).
          </p>
        )}
      </div>

      <div>
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Chẩn đoán
        </label>
        <textarea
          value={diagnosis}
          onChange={(e) => setDiagnosis(e.target.value)}
          rows={2}
          placeholder="VD: Hỏng khay sim, cần thay linh kiện..."
          className="w-full mt-1 rounded-md border p-2 text-sm"
        />
      </div>

      <div>
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Giải pháp
        </label>
        <textarea
          value={solution}
          onChange={(e) => setSolution(e.target.value)}
          rows={2}
          placeholder="VD: Đã thay khay sim mới, test 24h ổn định..."
          className="w-full mt-1 rounded-md border p-2 text-sm"
        />
      </div>

      {/* ==== TIỀN SỬA & LINH KIỆN — cạnh nhau ==== */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Tiền sửa thu khách (VND)
          </label>
          <Input
            type="number"
            min="0"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="0"
            className="mt-1"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Máy còn BH sửa free → để 0.
          </p>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Tiền linh kiện (VND)
          </label>
          <Input
            type="number"
            min="0"
            value={partsCost}
            onChange={(e) => setPartsCost(e.target.value)}
            placeholder="0"
            className="mt-1"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Giá vốn linh kiện bỏ ra.
          </p>
        </div>
      </div>

      {/* Xem trước Lãi sửa */}
      <div className="flex items-center justify-between rounded-md border bg-secondary/30 px-3 py-2 text-sm">
        <span className="text-muted-foreground">Lãi sửa (cộng vào tháng)</span>
        <span
          className={`font-bold ${
            laiSua < 0 ? "text-red-600" : "text-primary"
          }`}
        >
          {formatVND(laiSua)}
        </span>
      </div>

      {message && (
        <p
          className={`text-sm ${
            message.startsWith("✓") ? "text-green-700" : "text-destructive"
          }`}
        >
          {message}
        </p>
      )}

      <Button type="submit" disabled={pending} size="lg" className="w-full">
        {pending ? "Đang lưu..." : "Cập nhật"}
      </Button>
    </form>
  )
}