"use client"

import { useState, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  adjustSupplierDebt,
  getSupplierAdjustments,
} from "@/actions/purchase"
import { formatVND, formatNumber, parseVND, formatDateTime, cn } from "@/lib/utils"
import {
  Scale,
  Plus,
  Minus,
  Loader2,
  AlertTriangle,
  Check,
  History,
} from "lucide-react"

/**
 * ============================================================================
 * ĐIỀU CHỈNH CÔNG NỢ NHÀ CUNG CẤP
 * ----------------------------------------------------------------------------
 * 🔴 CỐ Ý KHÔNG CHO GÕ THẲNG SỐ DƯ MỚI.
 *
 *    Nếu cho nhập "công nợ giờ là 5 triệu" rồi ghi đè, thì tháng sau nhìn lại
 *    không ai biết số đó từ đâu ra — trước là bao nhiêu, ai sửa, vì sao. Khi
 *    hai bên đối chiếu lệch nhau thì không cách nào lần ngược.
 *
 *    Nên bắt nhập CHÊNH LỆCH và LÝ DO. Mỗi lần chỉnh là một dòng sổ, cộng dồn
 *    vào số gốc. Nhìn lịch sử là thấy đủ đường đi của con số.
 * ============================================================================
 */
export function AdjustDebtButton({
  supplierId,
  supplierName,
  currentDebt,
}: {
  supplierId: string
  supplierName: string
  /** Công nợ hiện tại (âm = NCC đang nợ lại shop) */
  currentDebt: number
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [open, setOpen] = useState(false)
  const [dir, setDir] = useState<1 | -1>(-1) // mặc định GIẢM nợ — hay gặp hơn
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const [err, setErr] = useState("")
  const [history, setHistory] = useState<any[]>([])

  useEffect(() => {
    if (!open) return
    getSupplierAdjustments(supplierId).then((r) => setHistory(r ?? []))
  }, [open, supplierId])

  const num = parseVND(amount)
  const delta = num * dir
  const after = currentDebt + delta

  function submit() {
    setErr("")
    if (num <= 0) return setErr("Nhập số tiền lớn hơn 0")
    if (!reason.trim()) return setErr("Bắt buộc ghi lý do điều chỉnh")

    start(async () => {
      const r: any = await adjustSupplierDebt({
        supplierId,
        amount: delta,
        reason: reason.trim(),
      })
      if (r?.error) return setErr(r.error)
      setOpen(false)
      setAmount("")
      setReason("")
      router.refresh()
    })
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
      >
        <Scale className="h-3.5 w-3.5" /> Điều chỉnh
      </button>
    )
  }

  return (
    <Card className="mt-2 border-primary/40 bg-primary/5 p-4 text-left">
      <p className="mb-1 flex items-center gap-2 text-sm font-bold">
        <Scale className="h-4 w-4 text-primary" />
        Điều chỉnh công nợ · {supplierName}
      </p>
      <p className="mb-3 text-[11px] text-muted-foreground">
        Nhập <b>phần chênh lệch</b>, không phải số dư mới. Mỗi lần chỉnh ghi một
        dòng sổ — nhìn lại vẫn biết con số đến từ đâu.
      </p>

      <div className="rounded-md bg-background px-3 py-2 text-sm">
        Công nợ hiện tại:{" "}
        <b className={currentDebt < 0 ? "text-emerald-700" : ""}>
          {formatVND(currentDebt)}
        </b>
        {currentDebt < 0 && (
          <span className="ml-1 text-[11px] text-emerald-700">
            (NCC đang nợ lại shop)
          </span>
        )}
      </div>

      {/* Hướng điều chỉnh */}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setDir(1)}
          className={cn(
            "inline-flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border-2 text-sm font-semibold",
            dir > 0
              ? "border-red-500 bg-red-50 text-red-800"
              : "border-gray-200 bg-white"
          )}
        >
          <Plus className="h-4 w-4" /> Shop nợ thêm
        </button>
        <button
          type="button"
          onClick={() => setDir(-1)}
          className={cn(
            "inline-flex h-11 flex-1 items-center justify-center gap-1 rounded-lg border-2 text-sm font-semibold",
            dir < 0
              ? "border-emerald-500 bg-emerald-50 text-emerald-800"
              : "border-gray-200 bg-white"
          )}
        >
          <Minus className="h-4 w-4" /> Giảm nợ
        </button>
      </div>

      <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
        Số tiền chênh lệch
      </label>
      <Input
        value={amount ? formatNumber(parseVND(amount)) : ""}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="0"
        inputMode="numeric"
        autoFocus
        className="mt-1 h-12 text-right text-lg font-bold tabular"
      />

      {num > 0 && (
        <p className="mt-1.5 rounded-md bg-background px-3 py-2 text-sm">
          Sau khi chỉnh:{" "}
          <b className={after < 0 ? "text-emerald-700" : "text-primary"}>
            {formatVND(after)}
          </b>
          {after < 0 && (
            <span className="ml-1 text-[11px] text-emerald-700">
              (NCC nợ lại shop)
            </span>
          )}
        </p>
      )}

      <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
        Lý do <span className="text-red-600">*</span>
      </label>
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="VD: NCC chiết khấu cuối tháng · quên nhập lô ngày 15/7"
        className="mt-1 h-11"
      />

      {err && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {err}
        </p>
      )}

      <div className="mt-3 flex gap-2">
        <Button
          onClick={submit}
          disabled={pending || num <= 0 || !reason.trim()}
          className="flex-1"
        >
          {pending ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <Check className="mr-1 h-4 w-4" />
          )}
          Xác nhận điều chỉnh
        </Button>
        <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
          Huỷ
        </Button>
      </div>

      {/* Lịch sử — để đối chiếu khi cần */}
      {history.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <p className="mb-2 flex items-center gap-1 text-xs font-bold uppercase text-muted-foreground">
            <History className="h-3 w-3" /> Đã điều chỉnh {history.length} lần
          </p>
          <div className="max-h-52 space-y-1.5 overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="rounded-md border bg-background p-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 flex-1 text-[11px]">{h.reason}</span>
                  <span
                    className={cn(
                      "shrink-0 text-sm font-bold tabular",
                      h.amount > 0 ? "text-red-600" : "text-emerald-700"
                    )}
                  >
                    {h.amount > 0 ? "+" : ""}
                    {formatVND(h.amount)}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {h.staffName} · {formatDateTime(h.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="mt-2 text-center text-[11px] text-muted-foreground">
        Mọi lần điều chỉnh đều ghi vào Nhật ký kèm tên người thực hiện.
      </p>
    </Card>
  )
}
