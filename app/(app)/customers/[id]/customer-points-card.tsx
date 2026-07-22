"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { getCustomerPoints, adjustPoints } from "@/actions/points"
import { pointsToVnd, POINT_VALUE } from "@/lib/points"
import { formatVND, cn } from "@/lib/utils"
import { Gift, Clock, Loader2, Plus, Minus, History } from "lucide-react"

/**
 * ============================================================================
 * KHỐI ĐIỂM THƯỞNG TRONG HỒ SƠ KHÁCH
 * ----------------------------------------------------------------------------
 * Hai việc:
 *   1. Xem SỔ CÁI — mỗi dòng một sự kiện, biết điểm từ đâu ra, đi đâu
 *   2. Chủ shop CHỈNH TAY — bắt buộc ghi lý do, mọi lần đều vào Nhật ký
 *
 * Vì sao phải hiện đủ sổ cái chứ không chỉ số dư: khách thắc mắc "sao tôi
 * mất điểm" thì nhân viên phải chỉ ra được ngay dòng nào, ngày nào.
 * ============================================================================
 */

const TYPE_META: Record<string, { label: string; cls: string }> = {
  EARN: { label: "Mua hàng", cls: "bg-emerald-100 text-emerald-800" },
  REDEEM: { label: "Đổi điểm", cls: "bg-blue-100 text-blue-800" },
  REFERRAL: { label: "Giới thiệu", cls: "bg-violet-100 text-violet-800" },
  REVOKE: { label: "Thu hồi", cls: "bg-red-100 text-red-700" },
  EXPIRE: { label: "Hết hạn", cls: "bg-stone-200 text-stone-700" },
  ADJUST: { label: "Chỉnh tay", cls: "bg-amber-100 text-amber-900" },
}

export function CustomerPointsCard({
  customerId,
  canAdjust,
}: {
  customerId: string
  /** Chỉ OWNER / ADMIN mới được chỉnh tay */
  canAdjust: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState<any>(null)

  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState("")
  const [sign, setSign] = useState<1 | -1>(1)
  const [reason, setReason] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  function load() {
    setLoading(true)
    getCustomerPoints(customerId)
      .then(setData)
      .finally(() => setLoading(false))
  }

  useEffect(load, [customerId])

  function submit() {
    setMsg(null)
    const n = parseInt(amount.replace(/\D/g, "")) || 0
    if (n <= 0) return setMsg({ ok: false, text: "Nhập số điểm lớn hơn 0" })
    if (!reason.trim())
      return setMsg({ ok: false, text: "Bắt buộc ghi lý do chỉnh điểm" })

    start(async () => {
      const r: any = await adjustPoints({
        customerId,
        points: n * sign,
        reason: reason.trim(),
      })
      if (r?.error) return setMsg({ ok: false, text: r.error })
      setMsg({
        ok: true,
        text: `Đã ${sign > 0 ? "cộng" : "trừ"} ${n} điểm · số dư mới ${r.balance}`,
      })
      setAmount("")
      setReason("")
      setOpen(false)
      load()
      router.refresh()
    })
  }

  if (loading) {
    return (
      <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang tải điểm thưởng…
      </Card>
    )
  }
  if (!data) return null

  const balance = data.points ?? 0

  return (
    <Card className="p-5">
      <div className="mb-3 flex items-center gap-2">
        <Gift className="h-4 w-4 text-amber-600" />
        <h2 className="text-sm font-bold">Điểm thưởng</h2>
      </div>

      {/* Số dư */}
      <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4 text-center">
        <p className="text-3xl font-bold tabular text-amber-900">
          {balance.toLocaleString("vi-VN")}
        </p>
        <p className="text-xs text-amber-800">
          điểm ≈ <b>{formatVND(pointsToVnd(balance))}</b>
        </p>
        <p className="mt-0.5 text-[10px] text-amber-700">
          1 điểm = {POINT_VALUE.toLocaleString("vi-VN")}đ
        </p>
      </div>

      {data.heldPoints > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          + {data.heldPoints} điểm giới thiệu đang chờ đủ 7 ngày
        </p>
      )}

      {data.soonestExpiry && (
        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-amber-700">
          <Clock className="h-3 w-3" />
          {data.soonestExpiry.points} điểm hết hạn{" "}
          {new Date(data.soonestExpiry.at).toLocaleDateString("vi-VN", {
            timeZone: "Asia/Ho_Chi_Minh",
          })}
        </p>
      )}

      {/* Chỉnh tay — chỉ chủ shop */}
      {canAdjust && (
        <div className="mt-3">
          {!open ? (
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setOpen(true)}
            >
              Chỉnh điểm thủ công
            </Button>
          ) : (
            <div className="rounded-lg border p-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSign(1)}
                  className={cn(
                    "inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-md border-2 text-sm font-semibold",
                    sign > 0
                      ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                      : "border-gray-200"
                  )}
                >
                  <Plus className="h-4 w-4" /> Cộng
                </button>
                <button
                  type="button"
                  onClick={() => setSign(-1)}
                  className={cn(
                    "inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-md border-2 text-sm font-semibold",
                    sign < 0
                      ? "border-red-500 bg-red-50 text-red-700"
                      : "border-gray-200"
                  )}
                >
                  <Minus className="h-4 w-4" /> Trừ
                </button>
              </div>

              <Input
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
                placeholder="Số điểm"
                inputMode="numeric"
                className="mt-2 text-right tabular"
              />
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Lý do — bắt buộc, VD: bù điểm sự cố hệ thống"
                className="mt-2"
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                Mọi lần chỉnh đều ghi vào Nhật ký kèm tên người thực hiện.
              </p>

              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  onClick={submit}
                  disabled={pending}
                >
                  {pending ? "Đang lưu…" : "Xác nhận"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOpen(false)
                    setMsg(null)
                  }}
                  disabled={pending}
                >
                  Huỷ
                </Button>
              </div>
            </div>
          )}

          {msg && (
            <p
              className={cn(
                "mt-2 rounded-md px-3 py-2 text-xs",
                msg.ok
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-destructive/10 text-destructive"
              )}
            >
              {msg.text}
            </p>
          )}
        </div>
      )}

      {/* Sổ cái */}
      <div className="mt-4">
        <p className="mb-2 flex items-center gap-1 text-xs font-bold uppercase text-muted-foreground">
          <History className="h-3 w-3" /> Lịch sử điểm
        </p>

        {data.history.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            Chưa có giao dịch điểm nào
          </p>
        ) : (
          <div className="max-h-[360px] space-y-1.5 overflow-y-auto">
            {data.history.map((h: any) => {
              const m = TYPE_META[h.type] ?? {
                label: h.type,
                cls: "bg-gray-100 text-gray-700",
              }
              const held = h.holdUntil && new Date(h.holdUntil) > new Date()
              return (
                <div key={h.id} className="rounded-md border p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        m.cls
                      )}
                    >
                      {m.label}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-sm font-bold tabular",
                        h.points > 0 ? "text-emerald-700" : "text-red-600"
                      )}
                    >
                      {h.points > 0 ? "+" : ""}
                      {h.points}
                    </span>
                  </div>

                  {h.note && (
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      {h.note}
                    </p>
                  )}

                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {new Date(h.createdAt).toLocaleString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    {held && (
                      <span className="ml-1 font-semibold text-amber-700">
                        · đang giữ tới{" "}
                        {new Date(h.holdUntil).toLocaleDateString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </span>
                    )}
                    {h.expiresAt && (
                      <span className="ml-1">
                        · hết hạn{" "}
                        {new Date(h.expiresAt).toLocaleDateString("vi-VN", {
                          timeZone: "Asia/Ho_Chi_Minh",
                        })}
                      </span>
                    )}
                  </p>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Card>
  )
}
