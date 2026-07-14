"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { updateWarrantyStatus } from "@/actions/warranty"

/**
 * ⚠️ WarrantyStatus theo schema.prisma:
 *    ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 *
 * Quy trình chuẩn: Đã nhận → Đang sửa → Đã xong (trả máy)
 * DONE / REJECTED / EXPIRED = đóng phiếu → máy tự về trạng thái SOLD
 */
const STATUS_OPTIONS = [
  { value: "ACTIVE", label: "Đã nhận — chờ chẩn đoán" },
  { value: "IN_REPAIR", label: "Đang sửa" },
  { value: "DONE", label: "Đã xong — trả máy cho khách" },
  { value: "REJECTED", label: "Từ chối bảo hành — trả máy nguyên trạng" },
  { value: "EXPIRED", label: "Hết hạn bảo hành" },
]

type Props = {
  id: string
  status: string
  diagnosis: string
  solution: string
  cost: number
}

export function UpdateForm({
  id,
  status: initStatus,
  diagnosis: initD,
  solution: initS,
  cost: initC,
}: Props) {
  const router = useRouter()
  const [status, setStatus] = useState(initStatus)
  const [diagnosis, setDiagnosis] = useState(initD)
  const [solution, setSolution] = useState(initS)
  const [cost, setCost] = useState(initC.toString())
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  // Cảnh báo khi đóng phiếu
  const isClosing = ["DONE", "REJECTED", "EXPIRED"].includes(status)

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setMessage("")

    startTransition(async () => {
      const result = await updateWarrantyStatus(id, status as any, {
        diagnosis: diagnosis || undefined,
        solution: solution || undefined,
        cost: cost ? Number(cost) : undefined,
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
            ⚠ Chọn trạng thái này sẽ ĐÓNG phiếu — máy chuyển về trạng thái ĐÃ
            BÁN (khách nhận lại máy).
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

      <div>
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Chi phí (VND) — nếu ngoài bảo hành
        </label>
        <Input
          type="number"
          min="0"
          value={cost}
          onChange={(e) => setCost(e.target.value)}
          placeholder="0"
          className="mt-1"
        />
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