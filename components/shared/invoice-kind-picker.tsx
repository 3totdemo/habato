"use client"

import { cn } from "@/lib/utils"
import { ShoppingBag, Wrench, ShieldCheck, AlertTriangle } from "lucide-react"

/**
 * LOẠI HOÁ ĐƠN — bắt buộc chọn trước khi thanh toán
 *
 * VÌ SAO CẦN:
 *   CSKH đang gọi CHUNG CHUNG. Khách vừa MUA MÁY MỚI và khách vừa mang máy
 *   đi SỬA MÀN HÌNH là hai người khác hẳn nhau — nhưng hệ thống đọc CÙNG
 *   MỘT kịch bản cho cả hai.
 *
 *   "Anh dùng máy mới ổn không ạ?" — gọi cho người vừa sửa màn.
 *   Khách nghe xong biết ngay: shop KHÔNG NHỚ họ là ai.
 *
 * KHÔNG CHỌN SẴN MẶC ĐỊNH.
 *   Chọn sẵn "Mua hàng mới" thì 100% hoá đơn sẽ là "Mua hàng mới" — nhân viên
 *   không bao giờ đổi. Ta có thêm một cột dữ liệu, và cột đó NÓI DỐI.
 *   Bắt chọn tay thì mất 1 giây, nhưng dữ liệu là thật.
 */

export const INVOICE_KINDS = [
  {
    value: "NEW_SALE" as const,
    label: "Mua hàng mới",
    hint: "Máy mới, phụ kiện — khách mua lần đầu hoặc mua thêm",
    icon: ShoppingBag,
    color: "border-emerald-400 bg-emerald-50 text-emerald-900",
    dot: "bg-emerald-600",
  },
  {
    value: "REPAIR" as const,
    label: "Sửa chữa · Kỹ thuật",
    hint: "Thay màn, pin, camera, ép kính, cài phần mềm...",
    icon: Wrench,
    color: "border-orange-400 bg-orange-50 text-orange-900",
    dot: "bg-orange-600",
  },
  {
    value: "WARRANTY" as const,
    label: "Bảo hành",
    hint: "Xử lý trong thời hạn bảo hành — thường không thu tiền máy",
    icon: ShieldCheck,
    color: "border-blue-400 bg-blue-50 text-blue-900",
    dot: "bg-blue-600",
  },
]

export type InvoiceKind = "NEW_SALE" | "REPAIR" | "WARRANTY"

export function InvoiceKindPicker({
  value,
  onChange,
}: {
  value: InvoiceKind | null
  onChange: (v: InvoiceKind) => void
}) {
  return (
    <div
      className={cn(
        "rounded-lg border-2 p-3 transition",
        value ? "border-slate-200 bg-slate-50/60" : "border-red-400 bg-red-50"
      )}
    >
      <p
        className={cn(
          "mb-2 flex items-center gap-1.5 text-xs font-bold uppercase",
          value ? "text-slate-700" : "text-red-800"
        )}
      >
        {!value && <AlertTriangle className="h-3.5 w-3.5" />}
        Loại hoá đơn <span className="text-red-600">*</span>
        {!value && <span className="font-normal normal-case">— bắt buộc chọn</span>}
      </p>

      <div className="grid gap-1.5 sm:grid-cols-3">
        {INVOICE_KINDS.map((k) => {
          const Icon = k.icon
          const on = value === k.value
          return (
            <button
              key={k.value}
              type="button"
              onClick={() => onChange(k.value)}
              className={cn(
                "flex flex-col items-start gap-1 rounded-md border-2 p-2.5 text-left transition",
                on
                  ? k.color
                  : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50"
              )}
            >
              <span className="flex items-center gap-1.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-xs font-bold leading-tight">{k.label}</span>
                {on && <span className={cn("h-2 w-2 rounded-full", k.dot)} />}
              </span>
              <span className="text-[10px] leading-tight opacity-70">{k.hint}</span>
            </button>
          )
        })}
      </div>

      {!value && (
        <p className="mt-2 text-[11px] leading-relaxed text-red-800">
          CSKH sẽ gọi lại khách này sau 3 ngày. <b>Không chọn đúng loại</b> thì họ đọc
          nhầm kịch bản — hỏi <i>"máy mới dùng ổn không ạ"</i> với người vừa đi{" "}
          <b>sửa màn hình</b>. Khách nghe xong biết ngay shop không nhớ họ là ai.
        </p>
      )}
    </div>
  )
}