"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import {
  addDeposit,
  refundDeposit,
  updateReservation,
} from "@/actions/reservation"
import { RES_STATUS, resStatusMeta } from "@/lib/reservation-meta"
import { formatVND, formatNumber, parseVND, cn } from "@/lib/utils"
import {
  Wallet,
  Undo2,
  Loader2,
  AlertTriangle,
  CalendarPlus,
  Check,
} from "lucide-react"

/**
 * ============================================================================
 * CHI TIẾT ĐƠN ĐẶT — CÁC HÀNH ĐỘNG
 * ----------------------------------------------------------------------------
 * Thiết kế theo hướng ÍT NHẤT CÓ THỂ: mỗi việc một nút to, không menu lồng
 * nhau, không hộp thoại chồng hộp thoại. Nhân viên đứng quầy bấm được bằng
 * một ngón tay.
 * ============================================================================
 */

const METHODS = [
  { v: "TRANSFER", label: "Chuyển khoản" },
  { v: "CASH", label: "Tiền mặt" },
  { v: "CARD", label: "Quẹt thẻ" },
] as const

export function ReservationActions({
  id,
  status,
  depositLeft,
  canRefund,
}: {
  id: string
  status: string
  depositLeft: number
  /** MANAGER trở lên mới được duyệt hoàn — tiền mặt đi ra */
  canRefund: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [panel, setPanel] = useState<"" | "deposit" | "refund" | "extend">("")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<string>("TRANSFER")
  const [reason, setReason] = useState("")
  const [days, setDays] = useState("7")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const meta = resStatusMeta(status)
  const closed = ["COMPLETED", "CANCELLED"].includes(status)

  function run(fn: () => Promise<any>, okText: string) {
    setMsg(null)
    start(async () => {
      const r = await fn()
      if (r?.error) return setMsg({ ok: false, text: r.error })
      setMsg({ ok: true, text: okText })
      setPanel("")
      setAmount("")
      setReason("")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {/* Nhắc việc tiếp theo — nhân viên khỏi phải đoán */}
      {meta.next && !closed && (
        <div className="rounded-lg border-l-4 border-primary bg-primary/5 px-3 py-2">
          <p className="text-xs font-semibold uppercase text-muted-foreground">
            Giờ phải làm gì
          </p>
          <p className="mt-0.5 text-sm font-medium">{meta.next}</p>
        </div>
      )}

      {/* Đổi trạng thái — nút to, bấm phát ăn ngay */}
      {!closed && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase text-muted-foreground">
            Chuyển trạng thái
          </p>
          <div className="flex flex-wrap gap-2">
            {RES_STATUS.filter(
              (s) =>
                s.open &&
                s.key !== status &&
                // Huỷ phải đi qua đường HOÀN CỌC nếu còn tiền
                !(s.key === "CANCELLED" && depositLeft > 0)
            ).map((s) => (
              <button
                key={s.key}
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () => updateReservation({ id, status: s.key as any }),
                    `Đã chuyển sang "${s.label}"`
                  )
                }
                className={cn(
                  "h-11 rounded-lg border-2 px-3 text-xs font-bold transition disabled:opacity-50",
                  s.cls,
                  "opacity-70 hover:opacity-100"
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 3 nút hành động chính */}
      {!closed && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Button
            size="lg"
            onClick={() => setPanel(panel === "deposit" ? "" : "deposit")}
          >
            <Wallet className="mr-1 h-4 w-4" /> Nhận thêm cọc
          </Button>

          <Button
            size="lg"
            variant="outline"
            onClick={() => setPanel(panel === "extend" ? "" : "extend")}
          >
            <CalendarPlus className="mr-1 h-4 w-4" /> Gia hạn giữ
          </Button>

          {depositLeft > 0 && (
            <Button
              size="lg"
              variant="outline"
              className="border-red-300 text-red-700 hover:bg-red-50"
              onClick={() => setPanel(panel === "refund" ? "" : "refund")}
              disabled={!canRefund}
              title={canRefund ? "" : "Chỉ Quản lý trở lên được duyệt hoàn cọc"}
            >
              <Undo2 className="mr-1 h-4 w-4" /> Hoàn cọc
            </Button>
          )}
        </div>
      )}

      {!canRefund && depositLeft > 0 && !closed && (
        <p className="text-[11px] text-muted-foreground">
          Hoàn cọc là tiền mặt đi ra — cần Quản lý trở lên duyệt.
        </p>
      )}

      {/* ── Nhận thêm cọc ── */}
      {panel === "deposit" && (
        <Card className="border-violet-300 bg-violet-50/40 p-4">
          <p className="mb-2 text-sm font-semibold">Khách cọc thêm bao nhiêu?</p>
          <Input
            value={amount ? formatNumber(parseVND(amount)) : ""}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="numeric"
            autoFocus
            className="h-12 text-right text-lg font-bold tabular"
          />
          <div className="mt-2 flex gap-2">
            {METHODS.map((m) => (
              <button
                key={m.v}
                type="button"
                onClick={() => setMethod(m.v)}
                className={cn(
                  "h-11 flex-1 rounded-lg border-2 text-sm font-semibold",
                  method === m.v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-gray-200 bg-white"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          <Button
            className="mt-3 w-full"
            size="lg"
            disabled={pending || parseVND(amount) <= 0}
            onClick={() =>
              run(
                () =>
                  addDeposit({
                    reservationId: id,
                    amount: parseVND(amount),
                    method: method as any,
                  }),
                `Đã nhận cọc ${formatVND(parseVND(amount))}`
              )
            }
          >
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Xác nhận nhận {formatVND(parseVND(amount))}
          </Button>
        </Card>
      )}

      {/* ── Gia hạn ── */}
      {panel === "extend" && (
        <Card className="p-4">
          <p className="mb-2 text-sm font-semibold">Giữ thêm bao nhiêu ngày?</p>
          <div className="flex flex-wrap gap-2">
            {["3", "7", "14", "30"].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={cn(
                  "h-11 flex-1 rounded-lg border-2 text-sm font-semibold",
                  days === d
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-gray-200 bg-white"
                )}
              >
                {d} ngày
              </button>
            ))}
          </div>
          <Button
            className="mt-3 w-full"
            size="lg"
            disabled={pending}
            onClick={() =>
              run(
                () => updateReservation({ id, extendDays: Number(days) }),
                `Đã gia hạn giữ thêm ${days} ngày`
              )
            }
          >
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Gia hạn {days} ngày kể từ hôm nay
          </Button>
        </Card>
      )}

      {/* ── Hoàn cọc ── */}
      {panel === "refund" && (
        <Card className="border-red-300 bg-red-50/40 p-4">
          <p className="mb-1 text-sm font-semibold text-red-800">
            Hoàn cọc cho khách
          </p>
          <p className="mb-2 text-[11px] text-red-700">
            Đang giữ <b>{formatVND(depositLeft)}</b>. Hoàn hết thì đơn tự huỷ và
            nhả máy đang giữ — máy quay lại bán được ngay.
          </p>

          <label className="text-xs font-semibold uppercase text-muted-foreground">
            Số tiền hoàn — bỏ trống = hoàn hết
          </label>
          <Input
            value={amount ? formatNumber(parseVND(amount)) : ""}
            onChange={(e) => setAmount(e.target.value)}
            placeholder={formatNumber(depositLeft)}
            inputMode="numeric"
            className="mt-1 h-11 text-right tabular"
          />

          <div className="mt-2 flex gap-2">
            {METHODS.map((m) => (
              <button
                key={m.v}
                type="button"
                onClick={() => setMethod(m.v)}
                className={cn(
                  "h-11 flex-1 rounded-lg border-2 text-sm font-semibold",
                  method === m.v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-gray-200 bg-white"
                )}
              >
                {m.label}
              </button>
            ))}
          </div>

          <label className="mt-2 block text-xs font-semibold uppercase text-muted-foreground">
            Lý do hoàn <span className="text-red-600">*</span>
          </label>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="VD: khách đổi ý, không mua nữa"
            className="mt-1 h-11"
          />

          <Button
            className="mt-3 w-full bg-red-600 hover:bg-red-700"
            size="lg"
            disabled={pending || !reason.trim()}
            onClick={() =>
              run(
                () =>
                  refundDeposit({
                    reservationId: id,
                    amount: parseVND(amount) || undefined,
                    method: method as any,
                    reason: reason.trim(),
                  }),
                "Đã hoàn cọc cho khách"
              )
            }
          >
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Xác nhận hoàn{" "}
            {formatVND(parseVND(amount) || depositLeft)}
          </Button>
        </Card>
      )}

      {msg && (
        <p
          className={cn(
            "flex items-start gap-1.5 rounded-md px-3 py-2 text-sm",
            msg.ok
              ? "bg-emerald-50 text-emerald-800"
              : "bg-destructive/10 text-destructive"
          )}
        >
          {msg.ok ? (
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {msg.text}
        </p>
      )}
    </div>
  )
}
