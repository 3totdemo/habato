"use client"

import { useEffect, useState } from "react"
import { getCustomerPoints } from "@/actions/points"
import {
  POINT_VALUE,
  MIN_REDEEM_POINTS,
  pointsToVnd,
  maxRedeemVnd,
} from "@/lib/points"
import { formatVND } from "@/lib/utils"
import { Gift, Clock, Loader2, X } from "lucide-react"

/**
 * ============================================================================
 * KHỐI ĐIỂM THƯỞNG Ở POS
 * ----------------------------------------------------------------------------
 * Hai việc, làm cùng một chỗ vì nhân viên đứng bán không có thời gian mò:
 *   1. HIỆN số dư ngay khi chọn được khách — kèm câu để đọc thẳng cho khách
 *   2. CHO ĐỔI điểm, tự kiểm trần, tự tính lại tiền phải thu
 *
 * TRẦN ĐỔI (bảo vệ biên lãi):
 *   Máy            → tối đa 300.000đ mỗi đơn (lãi máy chỉ ~10%)
 *   Phụ kiện & sửa → tối đa 50% hoá đơn (lãi dày hơn, cho đổi thoáng hơn)
 * ============================================================================
 */

export type PointUsage = { points: number; value: number }

export function PointsPanel({
  customerId,
  deviceAmount,
  serviceAmount,
  value,
  onChange,
}: {
  customerId: string | null
  /** Tiền hàng MÁY trong giỏ */
  deviceAmount: number
  /** Tiền PHỤ KIỆN trong giỏ */
  serviceAmount: number
  value: PointUsage
  onChange: (v: PointUsage) => void
}) {
  const [loading, setLoading] = useState(false)
  const [data, setData] = useState<any>(null)
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState("")

  useEffect(() => {
    if (!customerId) {
      setData(null)
      onChange({ points: 0, value: 0 })
      return
    }
    setLoading(true)
    getCustomerPoints(customerId)
      .then((d) => setData(d))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId])

  // Giỏ đổi thì phần đã chọn có thể vượt trần → tự co lại
  const capVnd = maxRedeemVnd({ deviceAmount, serviceAmount })
  const capByBalance = pointsToVnd(data?.points ?? 0)
  const maxVnd = Math.min(capVnd, capByBalance, deviceAmount + serviceAmount)
  const maxPoints = Math.floor(maxVnd / POINT_VALUE)

  useEffect(() => {
    if (value.points > maxPoints) {
      onChange({ points: maxPoints, value: pointsToVnd(maxPoints) })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxPoints])

  const emptyCart = deviceAmount + serviceAmount <= 0

  if (!customerId) return null
  if (loading) {
    return (
      <div className="flex items-center gap-2 border-t p-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Đang tra điểm khách…
      </div>
    )
  }
  if (!data) return null

  const balance = data.points ?? 0
  const canRedeem = maxPoints >= MIN_REDEEM_POINTS

  function apply(p: number) {
    const clean = Math.max(0, Math.min(maxPoints, Math.floor(p) || 0))
    if (clean > 0 && clean < MIN_REDEEM_POINTS) return
    onChange({ points: clean, value: pointsToVnd(clean) })
    setOpen(false)
  }

  return (
    <div className="border-t bg-amber-50/40 p-4">
      <div className="flex items-start gap-2">
        <Gift className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div className="min-w-0 flex-1">
          {/* Câu để nhân viên ĐỌC THẲNG cho khách, khỏi nhẩm */}
          <p className="text-sm">
            Khách đang có{" "}
            <b className="text-amber-800">
              {balance.toLocaleString("vi-VN")} điểm
            </b>
            {balance > 0 && (
              <>
                {" "}
                ≈{" "}
                <b className="text-amber-800">
                  {formatVND(pointsToVnd(balance))}
                </b>
              </>
            )}
          </p>

          {data.heldPoints > 0 && (
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              (còn {data.heldPoints} điểm giới thiệu đang chờ đủ 7 ngày)
            </p>
          )}

          {data.soonestExpiry && (
            <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-700">
              <Clock className="h-3 w-3" />
              {data.soonestExpiry.points} điểm hết hạn{" "}
              {new Date(data.soonestExpiry.at).toLocaleDateString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </p>
          )}
        </div>
      </div>

      {/* Đang dùng điểm */}
      {value.points > 0 ? (
        <div className="mt-2 flex items-center justify-between rounded-lg border-2 border-emerald-400 bg-emerald-50 px-3 py-2">
          <span className="text-sm font-semibold text-emerald-900">
            Dùng {value.points} điểm − {formatVND(value.value)}
          </span>
          <button
            type="button"
            onClick={() => onChange({ points: 0, value: 0 })}
            className="grid h-8 w-8 place-items-center rounded-full text-emerald-700 active:bg-emerald-100"
            aria-label="Bỏ dùng điểm"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : emptyCart ? (
        balance > 0 ? (
          <p className="mt-2 rounded-md bg-background px-3 py-2 text-[11px] text-muted-foreground">
            Thêm hàng vào giỏ để dùng điểm.
          </p>
        ) : null
      ) : canRedeem ? (
        !open ? (
          <button
            type="button"
            onClick={() => {
              setInput(String(maxPoints))
              setOpen(true)
            }}
            className="mt-2 h-11 w-full rounded-lg border-2 border-amber-400 bg-amber-100 text-sm font-bold text-amber-900 active:opacity-90"
          >
            Dùng điểm — tối đa {maxPoints} điểm ({formatVND(maxVnd)})
          </button>
        ) : (
          <div className="mt-2 rounded-lg border bg-background p-3">
            <label className="text-[11px] font-semibold uppercase text-muted-foreground">
              Dùng bao nhiêu điểm?
            </label>
            <div className="mt-1 flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value.replace(/\D/g, ""))}
                inputMode="numeric"
                className="h-11 flex-1 rounded-md border border-gray-300 px-3 text-right text-lg font-bold tabular"
              />
              <button
                type="button"
                onClick={() => apply(Number(input))}
                className="h-11 rounded-md bg-primary px-4 text-sm font-bold text-primary-foreground"
              >
                Áp dụng
              </button>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Tối thiểu {MIN_REDEEM_POINTS} điểm · tối đa {maxPoints} điểm ={" "}
              {formatVND(maxVnd)}
              {deviceAmount > 0 && " · đơn có máy: trần 300.000đ"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[MIN_REDEEM_POINTS, 50, 100, maxPoints]
                .filter((n, i, a) => n >= MIN_REDEEM_POINTS && n <= maxPoints && a.indexOf(n) === i)
                .map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => apply(n)}
                    className="h-9 rounded-full border px-3 text-xs font-semibold active:bg-secondary"
                  >
                    {n} điểm
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-9 rounded-full border px-3 text-xs text-muted-foreground"
              >
                Huỷ
              </button>
            </div>
          </div>
        )
      ) : balance > 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Chưa đổi được — cần tối thiểu {MIN_REDEEM_POINTS} điểm và hoá đơn phải
          đủ lớn.
        </p>
      ) : null}
    </div>
  )
}
