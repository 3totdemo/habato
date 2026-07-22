"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { voidWarranty } from "@/actions/warranty"
import { cn } from "@/lib/utils"
import { Trash2, AlertTriangle, Loader2, X } from "lucide-react"

/**
 * ============================================================================
 * HUỶ PHIẾU CARE+ NHẬP NHẦM
 * ----------------------------------------------------------------------------
 * Cố ý để CUỐI TRANG và mở bằng 2 bước, không phải nút to ở đầu. Đây là thao
 * tác XOÁ HẲN dữ liệu — làm cho khó bấm nhầm là có chủ đích.
 *
 * Phân biệt rõ với "Từ chối bảo hành":
 *   • Từ chối BH = kết quả nghiệp vụ, khách có mang máy tới thật → GIỮ LẠI
 *   • Huỷ phiếu  = sửa lỗi gõ, phiếu lẽ ra không nên tồn tại   → XOÁ
 * ============================================================================
 */
export function VoidWarrantyButton({
  id,
  code,
  hasPaid,
  partCount,
}: {
  id: string
  code: string
  /** Đã thu tiền thì không cho huỷ */
  hasPaid: boolean
  /** Số linh kiện đã dùng — sẽ được hoàn về kho */
  partCount: number
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [err, setErr] = useState("")

  function submit() {
    setErr("")
    if (!reason.trim()) return setErr("Bắt buộc ghi lý do huỷ")
    start(async () => {
      const r: any = await voidWarranty({ id, reason: reason.trim() })
      if (r?.error) return setErr(r.error)
      router.push("/warranty")
    })
  }

  if (hasPaid) {
    return (
      <p className="mt-6 text-center text-[11px] text-muted-foreground">
        Phiếu đã thu tiền — không huỷ được. Muốn gỡ thì huỷ hoá đơn bên Đơn hàng
        trước.
      </p>
    )
  }

  if (!open) {
    return (
      <div className="mt-6 text-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs font-medium text-muted-foreground underline hover:text-destructive"
        >
          Huỷ phiếu này (tạo nhầm)
        </button>
      </div>
    )
  }

  return (
    <Card className="mt-6 border-red-300 bg-red-50/50 p-4">
      <div className="mb-2 flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-red-900">
            Huỷ phiếu {code} — xoá hẳn khỏi hệ thống
          </p>
          <p className="mt-0.5 text-[11px] text-red-800">
            Chỉ dùng khi <b>tạo nhầm</b> hoặc <b>trùng phiếu</b>. Nếu khách có
            mang máy tới thật mà shop không nhận sửa, hãy dùng{" "}
            <b>&quot;Từ chối bảo hành&quot;</b> để còn lưu lại lịch sử.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen(false)
            setErr("")
          }}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-red-700 hover:bg-red-100"
          aria-label="Đóng"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {partCount > 0 && (
        <p className="mb-2 rounded-md bg-amber-100 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
          ⓘ Phiếu có <b>{partCount} linh kiện</b> đã dùng — huỷ xong hệ thống tự{" "}
          <b>hoàn về kho</b>.
        </p>
      )}

      <label className="text-xs font-semibold uppercase text-muted-foreground">
        Lý do huỷ <span className="text-red-600">*</span>
      </label>
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="VD: tạo nhầm khách · bấm 2 lần thành 2 phiếu"
        autoFocus
        className="mt-1 h-11"
      />

      {err && (
        <p className="mt-2 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {err}
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <Button
          onClick={submit}
          disabled={pending || !reason.trim()}
          className="flex-1 bg-red-600 hover:bg-red-700"
        >
          {pending ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Trash2 className="mr-1 h-4 w-4" />
          )}
          Xác nhận huỷ phiếu
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
          Không huỷ
        </Button>
      </div>

      <p className="mt-2 text-center text-[11px] text-muted-foreground">
        Mọi lần huỷ đều ghi vào Nhật ký kèm tên người thực hiện.
      </p>
    </Card>
  )
}
