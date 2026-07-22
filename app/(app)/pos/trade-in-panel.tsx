"use client"

import { useState, useEffect } from "react"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { suggestTradeInPrice } from "@/actions/trade-in"
import { formatNumber, parseVND, formatVND, cn } from "@/lib/utils"
import { Recycle, X, ShieldAlert, TrendingUp } from "lucide-react"

/**
 * ============================================================================
 * THU CŨ ĐỔI MỚI — NGAY TRONG MÀN BÁN HÀNG
 * ----------------------------------------------------------------------------
 * 🔴 MÁY CŨ KHÔNG LÀM GIẢM DOANH THU.
 *    Khách mua máy 20tr, đưa máy cũ 5tr, trả thêm 15tr → doanh thu vẫn 20tr.
 *    Máy cũ là hình thức thanh toán bằng hiện vật, đồng thời là một lần shop
 *    MUA HÀNG (nhập kho, giá vốn 5tr).
 *
 * 🔴 Máy cũ vào kho ở trạng thái CHỜ KIỂM — không bán lại được ngay.
 * ============================================================================
 */

export type TradeInPayload = {
  deviceName: string
  imei: string
  condition?: string
  quotedPrice: number
  customerIdCard: string
  productId?: string
  /** Hình thức trả lại tiền dư khi máy cũ đắt hơn đơn */
  cashBackMethod?: "CASH" | "TRANSFER"
} | null

const CONDITIONS = [
  "Zin All · HT 98-99%",
  "Zin All · HT 95-97%",
  "Đã thay pin",
  "Đã thay màn",
  "Có lỗi nhẹ",
]

export function TradeInPanel({
  products,
  value,
  onChange,
}: {
  /** Model có IMEI — để xếp máy cũ vào danh mục */
  products: { id: string; name: string; sku: string; hasImei: boolean }[]
  value: TradeInPayload
  onChange: (v: TradeInPayload) => void
}) {
  const [open, setOpen] = useState(false)
  const [deviceName, setDeviceName] = useState("")
  const [productId, setProductId] = useState("")
  const [imei, setImei] = useState("")
  const [condition, setCondition] = useState(CONDITIONS[0])
  const [price, setPrice] = useState("")
  const [cccd, setCccd] = useState("")
  const [hint, setHint] = useState<any>(null)

  useEffect(() => {
    const q = deviceName.trim()
    if (q.length < 3) {
      setHint(null)
      return
    }
    const t = setTimeout(async () => setHint(await suggestTradeInPrice(q)), 500)
    return () => clearTimeout(t)
  }, [deviceName])

  const priceNum = parseVND(price)
  const ready =
    deviceName.trim() &&
    imei.replace(/\s/g, "").length >= 6 &&
    priceNum > 0 &&
    cccd.replace(/\s/g, "").length >= 9

  function apply() {
    if (!ready) return
    onChange({
      deviceName: deviceName.trim(),
      imei: imei.trim(),
      condition,
      quotedPrice: priceNum,
      customerIdCard: cccd.trim(),
      productId: productId || undefined,
    })
    setOpen(false)
  }

  function clear() {
    onChange(null)
    setDeviceName(""); setProductId(""); setImei("")
    setPrice(""); setCccd(""); setHint(null)
  }

  // Đã chốt → hiện gọn
  if (value) {
    return (
      <div className="border-t bg-teal-50/60 p-4">
        <div className="flex items-start gap-2">
          <Recycle className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-teal-900">
              Thu máy cũ · {value.deviceName}
            </p>
            <p className="font-mono text-[11px] text-teal-800">{value.imei}</p>
            <p className="mt-0.5 text-[11px] text-teal-800">
              Trừ vào đơn <b>{formatVND(value.quotedPrice)}</b> · máy vào kho
              chờ kỹ thuật kiểm
            </p>
          </div>
          <button
            type="button"
            onClick={clear}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-teal-700 active:bg-teal-100"
            aria-label="Bỏ thu cũ"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    )
  }

  if (!open) {
    return (
      <div className="border-t p-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-teal-400 text-sm font-semibold text-teal-800 active:bg-teal-50"
        >
          <Recycle className="h-4 w-4" /> Khách có máy cũ đổi?
        </button>
      </div>
    )
  }

  return (
    <div className="border-t bg-teal-50/40 p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-bold text-teal-900">Thu máy cũ đổi mới</p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="grid h-8 w-8 place-items-center rounded-full text-teal-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <input
        value={deviceName}
        onChange={(e) => setDeviceName(e.target.value)}
        placeholder="Tên máy cũ · VD: iPhone 12 Pro Max 256G"
        className="h-11 w-full rounded-md border border-gray-300 px-3 text-sm"
      />

      <div className="mt-2">
        <SearchableSelect
          value={productId}
          onChange={setProductId}
          placeholder="Xếp vào model nào (bỏ trống cũng được)..."
          options={products
            .filter((p) => p.hasImei)
            .map((p) => ({ value: p.id, label: p.name, sub: p.sku }))}
        />
      </div>

      <p className="mt-1 text-[10px] text-teal-800">
        Không thấy model phù hợp thì bỏ trống — kỹ thuật xếp lúc kiểm máy.
      </p>

      <input
        value={imei}
        onChange={(e) => setImei(e.target.value.toUpperCase())}
        placeholder="IMEI / Serial máy cũ"
        className="mt-2 h-11 w-full rounded-md border border-gray-300 px-3 font-mono text-sm"
      />

      {/* 🔴 SỬA 21/07 — TÌNH TRẠNG PHẢI GÕ TAY ĐƯỢC.
          Máy cũ mỗi con một kiểu: "Zin All, cấn nhẹ góc trên, pin 87%, đã
          thay kính lưng". Mấy nút bấm sẵn không bao giờ đủ — chúng chỉ là
          lối tắt cho trường hợp phổ biến, còn ô gõ tay mới là chính. */}
      <input
        value={condition}
        onChange={(e) => setCondition(e.target.value)}
        placeholder="Tình trạng máy — mô tả đúng thực tế"
        className="mt-2 h-11 w-full rounded-md border border-gray-300 px-3 text-sm"
      />

      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {CONDITIONS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCondition(c)}
            className={cn(
              "rounded-full border px-2.5 py-1.5 text-[11px] font-medium",
              condition.trim() === c
                ? "border-teal-600 bg-teal-600 text-white"
                : "border-gray-300 bg-white"
            )}
          >
            {c}
          </button>
        ))}
      </div>

      <input
        value={price ? formatNumber(parseVND(price)) : ""}
        onChange={(e) => setPrice(e.target.value)}
        placeholder="Giá thu máy cũ"
        inputMode="numeric"
        className="mt-2 h-12 w-full rounded-md border-2 border-teal-400 px-3 text-right text-lg font-bold tabular"
      />

      {hint?.found && (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-teal-800">
          <TrendingUp className="h-3 w-3" />
          Đã thu {hint.count} máy tương tự · TB {formatNumber(hint.avg)}đ · từ{" "}
          {formatNumber(hint.min)}đ đến {formatNumber(hint.max)}đ
        </p>
      )}

      <div className="mt-2 rounded-md border-2 border-amber-400 bg-amber-50 p-2.5">
        <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-900">
          <ShieldAlert className="h-3.5 w-3.5" /> CCCD khách (bắt buộc)
        </label>
        <input
          value={cccd}
          onChange={(e) => setCccd(e.target.value.replace(/[^\d]/g, ""))}
          placeholder="12 số trên căn cước"
          inputMode="numeric"
          className="mt-1 h-11 w-full rounded-md border border-amber-300 px-3 font-mono text-sm"
        />
        <p className="mt-1 text-[10px] text-amber-900">
          Bằng chứng nguồn gốc máy — thu phải máy không rõ nguồn gốc là rắc rối
          pháp lý thật.
        </p>
      </div>

      <button
        type="button"
        onClick={apply}
        disabled={!ready}
        className="mt-3 h-11 w-full rounded-lg bg-teal-600 text-sm font-bold text-white disabled:opacity-40"
      >
        {priceNum > 0
          ? `Trừ ${formatVND(priceNum)} vào đơn`
          : "Nhập đủ thông tin máy cũ"}
      </button>
    </div>
  )
}
