"use client"

import { useEffect, useState } from "react"
import { getOpenReservationsByPhone } from "@/actions/reservation"
import { resStatusMeta } from "@/lib/reservation-meta"
import { formatVND, cn } from "@/lib/utils"
import { CalendarClock, X, Check } from "lucide-react"

/**
 * ============================================================================
 * BĂNG GỢI Ý ĐƠN ĐẶT Ở POS
 * ----------------------------------------------------------------------------
 * 🔴 CỐ Ý KHÔNG TỰ ĐỘNG ÁP DỤNG.
 *
 * Một khách có thể có 2–3 đơn đặt (đặt cho mình, cho người nhà, đặt rồi đổi ý
 * đặt lại). Máy tự chọn nhầm đơn là trừ nhầm tiền — đến khi phát hiện thì tiền
 * đã vào sổ và khách đã về.
 *
 * Cách các hệ thống lớn làm (Shopify Draft Order, Lightspeed Special Order,
 * Square Deposits): GỢI Ý + XÁC NHẬN. Hiện rõ đơn nào, cọc bao nhiêu, để nhân
 * viên bấm một nút. Nhanh gần như tự động, nhưng người quyết vẫn là con người.
 * ============================================================================
 */

export type AppliedRes = { id: string; code: string; deposit: number } | null

export function ReservationBanner({
  phone,
  value,
  onChange,
}: {
  /** SĐT khách đang nhập ở POS */
  phone: string
  value: AppliedRes
  onChange: (v: AppliedRes) => void
}) {
  const [list, setList] = useState<any[]>([])

  useEffect(() => {
    const p = (phone || "").replace(/\D/g, "")
    if (p.length < 9) {
      setList([])
      onChange(null)
      return
    }
    let alive = true
    getOpenReservationsByPhone(p).then((r) => {
      if (alive) setList(r ?? [])
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone])

  // Đã chọn rồi → hiện gọn, cho bỏ chọn
  if (value) {
    return (
      <div className="mb-3 flex items-center gap-2 rounded-lg border-2 border-emerald-400 bg-emerald-50 px-3 py-2">
        <Check className="h-4 w-4 shrink-0 text-emerald-700" />
        <p className="min-w-0 flex-1 text-sm text-emerald-900">
          Dùng cọc đơn <b className="font-mono">{value.code}</b> —{" "}
          <b>{formatVND(value.deposit)}</b>
        </p>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-emerald-700 active:bg-emerald-100"
          aria-label="Bỏ dùng cọc"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  }

  const withDeposit = list.filter((r) => r.depositLeft > 0)
  if (list.length === 0) return null

  return (
    <div className="mb-3 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
        <CalendarClock className="h-4 w-4" />
        Khách này có {list.length} đơn đặt đang mở
      </p>

      <div className="mt-2 space-y-1.5">
        {list.map((r) => {
          const st = resStatusMeta(r.status)
          return (
            <div
              key={r.id}
              className="rounded-md border border-amber-200 bg-white p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{r.wantNote}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {r.code}
                    {r.staffName ? ` · NV ${r.staffName}` : ""}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        st.cls
                      )}
                    >
                      {st.label}
                    </span>
                    {r.quotedPrice > 0 ? (
                      <span className="text-[10px] text-muted-foreground">
                        giá báo {formatVND(r.quotedPrice)}
                      </span>
                    ) : r.quotedNote ? (
                      <span className="text-[10px] text-muted-foreground">
                        giá báo: {r.quotedNote}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  {r.depositLeft > 0 ? (
                    <>
                      <p className="text-sm font-bold tabular text-violet-700">
                        {formatVND(r.depositLeft)}
                      </p>
                      <p className="text-[10px] text-muted-foreground">đã cọc</p>
                    </>
                  ) : (
                    <p className="text-[10px] text-muted-foreground">chưa cọc</p>
                  )}
                </div>
              </div>

              {r.depositLeft > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      id: r.id,
                      code: r.code,
                      deposit: r.depositLeft,
                    })
                  }
                  className="mt-2 h-10 w-full rounded-md bg-primary text-sm font-bold text-primary-foreground active:opacity-90"
                >
                  Áp dụng cọc {formatVND(r.depositLeft)} vào đơn
                </button>
              )}
            </div>
          )
        })}
      </div>

      {withDeposit.length === 0 && (
        <p className="mt-2 text-[11px] text-amber-800">
          Chưa đơn nào có cọc — chỉ nhắc để nhân viên biết khách từng hỏi gì.
        </p>
      )}
    </div>
  )
}
