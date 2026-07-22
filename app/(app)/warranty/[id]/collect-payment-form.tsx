"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { collectRepairPayment } from "@/actions/warranty"
import { formatVND, formatNumber, parseVND } from "@/lib/utils"
import { Wallet, Printer, Loader2, AlertTriangle } from "lucide-react"

/**
 * ============================================================================
 * THU TIỀN & IN HOÁ ĐƠN — hiện trên phiếu Care+ khi trả máy cho khách
 * ----------------------------------------------------------------------------
 * Nguyên tắc: KHÔNG BẮT NHẬP LẠI GÌ.
 * Khách, máy, lỗi, tiền sửa đều lấy sẵn từ phiếu. Nhân viên quầy chỉ chọn
 * hình thức thanh toán và gõ bảo hành sau sửa — hai thứ chỉ biết lúc trả máy.
 * ============================================================================
 */

const METHODS = [
  { v: "CASH", label: "Tiền mặt" },
  { v: "TRANSFER", label: "Chuyển khoản" },
  { v: "CARD", label: "Quẹt thẻ" },
  { v: "MIXED", label: "Tiền mặt + CK" },
] as const

export function CollectPaymentForm({
  warrantyId,
  defaultCost,
  customerName,
  deviceLabel,
}: {
  warrantyId: string
  defaultCost: number
  customerName: string
  deviceLabel: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState(String(defaultCost || ""))
  const [method, setMethod] = useState<string>("CASH")
  const [cash, setCash] = useState("")
  const [transfer, setTransfer] = useState("")
  const [payFull, setPayFull] = useState(true)
  const [paid, setPaid] = useState("")
  const [postWarranty, setPostWarranty] = useState("")
  const [err, setErr] = useState("")

  const total = parseVND(amount)
  const paidNum = payFull ? total : parseVND(paid)
  const debt = Math.max(0, total - paidNum)

  function submit() {
    setErr("")
    if (total <= 0) return setErr("Chưa nhập tiền sửa thu khách")
    if (paidNum > total) return setErr("Khách trả nhiều hơn tổng tiền")
    if (method === "MIXED" && parseVND(cash) + parseVND(transfer) !== paidNum) {
      return setErr("Tiền mặt + chuyển khoản phải bằng đúng số khách trả")
    }

    start(async () => {
      const r: any = await collectRepairPayment({
        warrantyId,
        amount: total,
        method: method as any,
        cashAmount: method === "MIXED" ? parseVND(cash) : undefined,
        transferAmount: method === "MIXED" ? parseVND(transfer) : undefined,
        paidAmount: paidNum,
        postWarranty: postWarranty.trim() || undefined,
      })
      if (r?.error) return setErr(r.error)
      // Thu xong → mở thẳng trang in hoá đơn
      router.push(`/warranty/${warrantyId}/invoice`)
    })
  }

  if (!open) {
    return (
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
        <Wallet className="mr-2 h-4 w-4" />
        Thu tiền &amp; In hoá đơn
      </Button>
    )
  }

  return (
    <Card className="border-primary/40 bg-primary/5 p-5">
      <div className="mb-3 flex items-center gap-2">
        <Wallet className="h-5 w-5 text-primary" />
        <h2 className="font-semibold">Trả máy &amp; thu tiền</h2>
      </div>

      <p className="mb-4 text-xs text-muted-foreground">
        Giao <b className="text-foreground">{deviceLabel}</b> cho{" "}
        <b className="text-foreground">{customerName}</b>. Thu xong phiếu tự đóng
        và mở trang in hoá đơn.
      </p>

      <div className="space-y-4">
        {/* Tiền sửa */}
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Tiền sửa thu khách
          </label>
          <Input
            value={amount ? formatNumber(parseVND(amount)) : ""}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            className="mt-1 text-lg font-bold tabular"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Lấy sẵn từ ô &quot;Tiền sửa&quot; của phiếu. Sửa lại được nếu chốt giá khác.
          </p>
        </div>

        {/* Hình thức */}
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Hình thức thanh toán
          </label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {METHODS.map((m) => (
              <button
                key={m.v}
                type="button"
                onClick={() => setMethod(m.v)}
                className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
                  method === m.v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-gray-200 bg-white hover:border-gray-400"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {method === "MIXED" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Tiền mặt</label>
              <Input
                value={cash ? formatNumber(parseVND(cash)) : ""}
                onChange={(e) => setCash(e.target.value)}
                inputMode="numeric"
                className="mt-1 text-right tabular"
              />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">Chuyển khoản</label>
              <Input
                value={transfer ? formatNumber(parseVND(transfer)) : ""}
                onChange={(e) => setTransfer(e.target.value)}
                inputMode="numeric"
                className="mt-1 text-right tabular"
              />
            </div>
          </div>
        )}

        {/* Trả đủ hay còn nợ */}
        <div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPayFull(true)}
              className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
                payFull
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-gray-200 bg-white hover:border-gray-400"
              }`}
            >
              Khách trả đủ
            </button>
            <button
              type="button"
              onClick={() => setPayFull(false)}
              className={`rounded-lg border-2 px-3 py-2 text-sm font-semibold transition ${
                !payFull
                  ? "border-amber-500 bg-amber-50 text-amber-800"
                  : "border-gray-200 bg-white hover:border-gray-400"
              }`}
            >
              Trả thiếu — ghi nợ
            </button>
          </div>

          {!payFull && (
            <div className="mt-2">
              <label className="text-xs text-muted-foreground">
                Khách trả bao nhiêu
              </label>
              <Input
                value={paid ? formatNumber(parseVND(paid)) : ""}
                onChange={(e) => setPaid(e.target.value)}
                inputMode="numeric"
                className="mt-1 text-right tabular"
              />
              {debt > 0 && (
                <p className="mt-1 text-xs font-semibold text-amber-700">
                  Còn nợ {formatVND(debt)} — sẽ vào sổ Nợ khách
                </p>
              )}
            </div>
          )}
        </div>

        {/* Bảo hành sau sửa — TỰ NHẬP */}
        <div>
          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Bảo hành sau sửa
          </label>
          <Input
            value={postWarranty}
            onChange={(e) => setPostWarranty(e.target.value)}
            placeholder="VD: 3 tháng màn · 1 tháng pin · không bảo hành"
            className="mt-1"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Gõ đúng cam kết với khách — dòng này in đậm trên hoá đơn.
          </p>
        </div>

        {err && (
          <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {err}
          </p>
        )}

        <div className="flex gap-2">
          <Button onClick={submit} disabled={pending} size="lg" className="flex-1">
            {pending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Printer className="mr-2 h-4 w-4" />
            )}
            {pending ? "Đang lưu…" : `Thu ${formatVND(paidNum)} & In hoá đơn`}
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Huỷ
          </Button>
        </div>
      </div>
    </Card>
  )
}
