"use client"

import { useEffect, useState, useRef } from "react"
import { searchCustomersByPhone } from "@/actions/customer"
import { SEGMENT_META } from "@/lib/customer-segment"
import { formatVND } from "@/lib/utils"
import { User, Phone, Smartphone, ShieldAlert, RefreshCw } from "lucide-react"

/**
 * DROPDOWN TÌM KHÁCH Ở POS — bản có NGỮ CẢNH BÁN HÀNG
 *
 * Bản cũ chỉ hiện: tên · SĐT · địa chỉ.
 * Nhân viên nhìn vào KHÔNG BIẾT đang đứng trước ai.
 *
 * Bản này hiện thêm — TRƯỚC KHI nhân viên báo giá:
 *   👑 phân khúc (VIP / Trung thành / Nguy cơ rời bỏ...)
 *   💰 đã chi bao nhiêu · mua mấy đơn
 *   📱 đang dùng máy gì
 *   ⚠️ máy sắp hết bảo hành  → cơ hội bán gia hạn BH / thay pin
 *   🔄 đã dùng >18 tháng     → cơ hội THU CŨ ĐỔI MỚI (lãi 2 đầu)
 *
 * Một dòng chữ này thay đổi cách nhân viên nói chuyện và chốt đơn.
 */
type CustomerHit = {
  id: string
  name: string
  phone: string
  email: string
  address: string
  birthday: Date | null
  birthdayRefused?: boolean
  gender: string | null
  cccd: string | null
  facebook: string | null
  segment: string
  totalSpent: number
  orderCount: number
  profileScore: number
  lastDevice: {
    productName: string
    daysLeftWarranty: number
    inWarranty: boolean
    monthsOwned: number
    dueForUpgrade: boolean
  } | null
}

export function CustomerSearchDropdown({
  query,
  onSelect,
  onClose,
}: {
  query: string
  onSelect: (customer: CustomerHit) => void
  onClose: () => void
}) {
  const [hits, setHits] = useState<CustomerHit[]>([])
  const [loading, setLoading] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    // Chờ 250ms sau khi ngừng gõ — không bắn query mỗi phím
    const t = setTimeout(() => {
      searchCustomersByPhone(query)
        .then((res) => {
          if (active) {
            setHits(res as CustomerHit[])
            setLoading(false)
          }
        })
        .catch(() => active && setLoading(false))
    }, 250)

    return () => {
      active = false
      clearTimeout(t)
    }
  }, [query])

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) {
        onClose()
      }
    }
    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [onClose])

  if (query.replace(/\D/g, "").length < 3 && query.trim().length < 2) return null

  return (
    <div
      ref={boxRef}
      className="absolute z-50 mt-1 max-h-80 w-full overflow-y-auto rounded-md border bg-popover shadow-lg"
    >
      {loading ? (
        <p className="p-3 text-sm text-muted-foreground">Đang tìm...</p>
      ) : hits.length === 0 ? (
        <div className="p-3 text-sm text-muted-foreground">
          <p className="flex items-center gap-1">
            <User className="h-3 w-3" /> Không tìm thấy khách nào.
          </p>
          <p className="mt-1 text-xs">
            Khách mới — nhập đủ <b>SĐT + Tên + Sinh nhật</b>, hoặc bấm nút{" "}
            <b>➕</b> để mở form đầy đủ.
          </p>
        </div>
      ) : (
        <ul>
          {hits.map((c) => {
            const meta =
              SEGMENT_META[c.segment as keyof typeof SEGMENT_META] ??
              SEGMENT_META.NEW
            const d = c.lastDevice

            return (
              <li
                key={c.id}
                className="cursor-pointer border-b px-3 py-2.5 last:border-0 hover:bg-secondary/50"
                onClick={() => onSelect(c)}
              >
                {/* Dòng 1 — tên + phân khúc */}
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-sm font-semibold">
                    <User className="h-3.5 w-3.5 text-primary" />
                    {c.name || "(chưa có tên)"}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.bg} ${meta.color}`}
                  >
                    {meta.icon} {meta.label}
                  </span>
                </div>

                {/* Dòng 2 — SĐT + chi tiêu */}
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1 font-mono">
                    <Phone className="h-3 w-3" />
                    {c.phone}
                  </span>
                  {c.orderCount > 0 && (
                    <>
                      <span>·</span>
                      <span>
                        {c.orderCount} đơn ·{" "}
                        <b className="text-foreground">
                          {formatVND(c.totalSpent)}
                        </b>
                      </span>
                    </>
                  )}
                </div>

                {/* Dòng 3 — máy đang dùng */}
                {d && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Smartphone className="h-3 w-3" />
                      {d.productName}
                    </span>

                    {/* ⚠️ CƠ HỘI 1 — sắp hết bảo hành */}
                    {d.inWarranty && d.daysLeftWarranty <= 30 && (
                      <span className="flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-800">
                        <ShieldAlert className="h-3 w-3" />
                        Hết BH còn {d.daysLeftWarranty} ngày
                      </span>
                    )}

                    {/* 🔄 CƠ HỘI 2 — đến chu kỳ đổi máy */}
                    {d.dueForUpgrade && (
                      <span className="flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 font-bold text-green-800">
                        <RefreshCw className="h-3 w-3" />
                        Dùng {d.monthsOwned} tháng → GỢI Ý ĐỔI MÁY
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}