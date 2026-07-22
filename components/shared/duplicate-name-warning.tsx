"use client"

import { AlertTriangle, Package, ArrowRight } from "lucide-react"
import { formatVND } from "@/lib/utils"

/**
 * ============================================================================
 * CẢNH BÁO TRÙNG TÊN SẢN PHẨM — dùng chung cho 3 màn hình
 *   • Hàng hoá → Thêm sản phẩm
 *   • Nhập hàng → Tạo nhanh sản phẩm
 *   • Chi tiết sản phẩm → Sửa tên
 *
 * KHÔNG chặn cứng. Có trường hợp thật sự cần 2 mã cùng tên (khác nguồn hàng,
 * khác đợt giá). Nhiệm vụ của khối này là bắt người dùng NHÌN THẤY mã đã có,
 * kèm tồn kho và giá bán, rồi tự quyết.
 * ============================================================================
 */

export type DuplicateProduct = {
  id: string
  sku: string
  name: string
  hasImei: boolean
  salePrice: number
  stock: number
}

export function DuplicateNameWarning({
  duplicates,
  onPick,
  onForce,
  onCancel,
  forceLabel = "Vẫn tạo mã mới",
  pending,
}: {
  duplicates: DuplicateProduct[]
  /** Có truyền = hiện nút "Dùng mã này" trên từng dòng */
  onPick?: (p: DuplicateProduct) => void
  onForce: () => void
  onCancel: () => void
  forceLabel?: string
  pending?: boolean
}) {
  if (!duplicates?.length) return null

  return (
    <div className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4">
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="flex-1">
          <p className="font-bold text-amber-900">
            Đã có {duplicates.length} mã hàng mang tên này
          </p>
          <p className="mt-0.5 text-xs text-amber-800">
            Tạo thêm mã mới sẽ làm tồn kho bị chia nhỏ, báo cáo bán chạy sai, và
            khi bán hàng sẽ hiện nhiều dòng giống hệt nhau.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {duplicates.map((d) => (
          <div
            key={d.id}
            className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-white p-2.5"
          >
            <Package className="h-4 w-4 shrink-0 text-amber-600" />

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{d.name}</p>
              <p className="font-mono text-[11px] text-muted-foreground">
                {d.sku} · {d.hasImei ? "Hàng IMEI" : "Phụ kiện"} ·{" "}
                {formatVND(d.salePrice)}
              </p>
            </div>

            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                d.stock > 0
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-stone-100 text-stone-500"
              }`}
            >
              {d.stock > 0 ? `Còn ${d.stock}` : "Hết hàng"}
            </span>

            {onPick && (
              <button
                type="button"
                disabled={pending}
                onClick={() => onPick(d)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
              >
                Dùng mã này <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={onCancel}
          className="rounded-md border border-stone-300 bg-white px-4 py-2 text-sm font-medium transition hover:bg-stone-50 disabled:opacity-50"
        >
          Quay lại sửa
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onForce}
          className="rounded-md border border-amber-500 bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-900 transition hover:bg-amber-200 disabled:opacity-50"
        >
          {pending ? "Đang lưu…" : forceLabel}
        </button>
      </div>
    </div>
  )
}