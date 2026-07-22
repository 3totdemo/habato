"use client"
// components/shared/date-range-filter.tsx  (DÙNG CHUNG — 6 trang)
// ─────────────────────────────────────────────────────────────
// 🔄 NÂNG CẤP 20/07/2026 — thêm 8 MỐC DỰNG SẴN
//    Hôm nay · Hôm qua · Tuần này · Tuần trước · Tháng này · Tháng trước ·
//    Năm nay · Năm trước · Tuỳ chỉnh
//
// ⚠️ CÁC NÚT DỰNG SẴN KHÔNG ĐẺ RA THAM SỐ MỚI.
//    Chúng tự tính ngày rồi ghi vào ?from=&to= — đúng 2 tham số mà các trang
//    Nhập hàng · Khách hàng · Nhật ký · Lịch sử kho · Bảo hành ĐANG đọc.
//    Nhờ vậy 5 trang đó có bộ lọc mới mà KHÔNG phải sửa dòng nào.
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { CalendarRange, X } from "lucide-react"
import { RANGE_PRESETS, toYMD } from "@/lib/date-range"

export function DateRangeFilter({
  /** Nhãn hiện khi chưa lọc gì — mỗi trang một mặc định khác nhau */
  defaultLabel = "Tất cả thời gian",
}: {
  defaultLabel?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const sp = useSearchParams()

  const from = sp.get("from") ?? ""
  const to = sp.get("to") ?? ""
  const hasFilter = !!(from || to)

  const [f, setF] = useState(from)
  const [t, setT] = useState(to)
  const [showCustom, setShowCustom] = useState(false)

  /** Ghi from/to lên URL, giữ nguyên mọi bộ lọc khác, về trang 1 */
  function push(nf: string, nt: string) {
    const p = new URLSearchParams(sp.toString())
    if (nf) p.set("from", nf)
    else p.delete("from")
    if (nt) p.set("to", nt)
    else p.delete("to")
    p.delete("page")
    p.delete("range") // bỏ preset cũ của trang Báo cáo bán hàng
    const s = p.toString()
    router.push(s ? `${pathname}?${s}` : pathname)
  }

  function pickPreset(key: string) {
    const preset = RANGE_PRESETS.find((r) => r.key === key)
    if (!preset) return
    const { from: a, to: b } = preset.calc(new Date())
    const na = toYMD(a)
    const nb = toYMD(b)
    setF(na)
    setT(nb)
    setShowCustom(false)
    push(na, nb)
  }

  function clear() {
    setF("")
    setT("")
    setShowCustom(false)
    push("", "")
  }

  /** Mốc nào đang được chọn? (so khớp chính xác from + to) */
  const activeKey = (() => {
    if (!from || !to) return null
    const now = new Date()
    for (const p of RANGE_PRESETS) {
      const { from: a, to: b } = p.calc(now)
      if (toYMD(a) === from && toYMD(b) === to) return p.key
    }
    return "custom"
  })()

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 text-xs font-medium transition ${
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-gray-300 hover:bg-secondary"
    }`

  const viDate = (s: string) => s.split("-").reverse().join("/")

  return (
    <div className="mb-4 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
          <CalendarRange className="h-3.5 w-3.5" /> Thời gian:
        </span>

        {RANGE_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => pickPreset(p.key)}
            className={chip(activeKey === p.key)}
          >
            {p.label}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setShowCustom((v) => !v)}
          className={chip(activeKey === "custom" || showCustom)}
        >
          Tuỳ chỉnh
        </button>

        {hasFilter && (
          <button
            type="button"
            onClick={clear}
            className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-3 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary"
          >
            <X className="h-3 w-3" /> Bỏ lọc
          </button>
        )}
      </div>

      {/* Khoảng ngày tự chọn */}
      {(showCustom || activeKey === "custom") && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border bg-secondary/30 p-2.5">
          <div>
            <label className="block text-[11px] text-muted-foreground">Từ ngày</label>
            <Input
              type="date"
              value={f}
              onChange={(e) => setF(e.target.value)}
              className="h-9 w-40"
            />
          </div>
          <div>
            <label className="block text-[11px] text-muted-foreground">Đến ngày</label>
            <Input
              type="date"
              value={t}
              onChange={(e) => setT(e.target.value)}
              className="h-9 w-40"
            />
          </div>
          <Button type="button" size="sm" onClick={() => push(f, t)}>
            Áp dụng
          </Button>
        </div>
      )}

      {/* Đang xem khoảng nào */}
      <p className="text-xs text-muted-foreground">
        Đang xem:{" "}
        <b className="text-foreground">
          {hasFilter
            ? from && to
              ? `${viDate(from)} – ${viDate(to)}`
              : from
              ? `từ ${viDate(from)}`
              : `đến ${viDate(to)}`
            : defaultLabel}
        </b>
      </p>
    </div>
  )
}