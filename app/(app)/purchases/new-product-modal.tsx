"use client"
import { useState, useTransition, useEffect } from "react"
import {
  createPurchase,
  quickCreateProduct,
  quickCreateSupplier,
  getCategoriesForSelect,
} from "@/actions/purchase"
import { formatVND, formatNumber, parseVND, formatDate } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { matchWords } from "@/lib/search"
import { SearchableSelect } from "@/components/shared/searchable-select"
import { BarcodeScanner } from "@/components/shared/barcode-scanner"
import {
  MobileList,
  MobileCard,
  FilterSheet,
  SheetGroup,
} from "@/components/shared/mobile-ui"
import {
  DuplicateNameWarning,
  type DuplicateProduct,
} from "@/components/shared/duplicate-name-warning"
import {
  PackagePlus,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Truck,
  Clock,
  X,
  Copy,
  ClipboardPaste,
  Smartphone,
  Undo2,
  ChevronLeft,
  ChevronRight,
  Camera,
  SlidersHorizontal,
  Search,
  ChevronDown,
} from "lucide-react"


/**
 * TẠO NHANH SẢN PHẨM — tách khỏi purchase-client.tsx ngày 21/07/2026.
 *
 * Vì sao tách: file gốc 2.011 dòng gộp 4 việc khác nhau. Sửa ô nhập giá vốn
 * mà lỡ tay chạm vào modal tạo sản phẩm là gãy chỗ không ngờ tới — chuyện đã
 * xảy ra vài lần. Mỗi file một việc thì sửa ở đâu chỉ ảnh hưởng ở đó.
 */

/* ==========================================================================
 * MODAL — TẠO NHANH SẢN PHẨM
 * 🆕 3 loại: Máy IMEI (điện thoại) · Máy Serial (iPad/Mac/Watch) · Phụ kiện
 * ========================================================================== */
export function NewProductModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (p: any) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [cats, setCats] = useState<any[]>([])
  const [name, setName] = useState("")
  const [sku, setSku] = useState("")
  const [categoryId, setCategoryId] = useState("")
  // 🆕 3 lựa chọn thay cho boolean hasImei cũ
  const [kind, setKind] = useState<"IMEI" | "SERIAL" | "ACC">("IMEI")
  const [salePrice, setSalePrice] = useState("")
  const [err, setErr] = useState("")
  // 🆕 Mã hàng đã mang tên này — hiện lên trước khi đẻ thêm mã trùng
  const [dups, setDups] = useState<DuplicateProduct[]>([])

  useEffect(() => {
    getCategoriesForSelect().then((c: any) => {
      setCats(c)
      if (c?.length) setCategoryId(c[0].id)
    })
  }, [])

  const save = (force = false) => {
    setErr("")
    startTransition(async () => {
      const res: any = await quickCreateProduct({
        name,
        sku: sku || undefined,
        categoryId,
        hasImei: kind !== "ACC",
        idType: kind === "SERIAL" ? "SERIAL" : "IMEI", // 🆕
        salePrice: parseVND(salePrice),
        force,
      })

      // 🆕 Trùng tên → dừng lại, hiện mã đã có kèm tồn kho
      if (res.duplicateWarning) {
        setDups(res.duplicates)
        setErr("")
        return
      }
      setDups([])

      if (res.error) {
        setErr(res.error)
        return
      }
      onCreated(res.product)
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">Tạo sản phẩm mới</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        {err && (
          <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {err}
          </div>
        )}

        {/* 🆕 CẢNH BÁO TRÙNG TÊN — "Dùng mã này" đưa thẳng vào phiếu nhập */}
        {dups.length > 0 && (
          <div className="mb-3">
            <DuplicateNameWarning
              duplicates={dups}
              pending={isPending}
              forceLabel="Vẫn tạo mã mới"
              onCancel={() => setDups([])}
              onForce={() => save(true)}
              onPick={(d) =>
                onCreated({
                  id: d.id,
                  sku: d.sku,
                  name: d.name,
                  hasImei: d.hasImei,
                  idType: "IMEI",
                  salePrice: d.salePrice,
                })
              }
            />
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-600">Tên sản phẩm *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: iPad Air 5 M1 Wi-Fi 64GB"
              className="mt-1"
              autoFocus
            />
          </div>

          <div>
            <label className="text-xs text-gray-600">Danh mục *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            >
              {cats.length === 0 && <option value="">Đang tải…</option>}
              {cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600">
                Giá bán <span className="text-gray-400">(để trống cũng được)</span>
              </label>
              <Input
                value={formatNumber(parseVND(salePrice))}
                onChange={(e) => setSalePrice(e.target.value)}
                placeholder="0"
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-gray-600">Mã SKU (tự sinh nếu trống)</label>
              <Input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="tự động"
                className="mt-1"
              />
            </div>
          </div>

          {/* 🆕 3 loại định danh — chọn 1 */}
          <div>
            <label className="text-xs text-gray-600">Loại hàng · cách theo dõi</label>
            <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setKind("IMEI")}
                className={`rounded-md border px-2 py-2 text-center text-xs leading-tight ${
                  kind === "IMEI"
                    ? "border-blue-500 bg-blue-50 font-semibold text-blue-700"
                    : "border-gray-300"
                }`}
              >
                Máy · IMEI
                <span className="mt-0.5 block text-[10px] font-normal text-gray-500">
                  điện thoại
                </span>
              </button>
              <button
                type="button"
                onClick={() => setKind("SERIAL")}
                className={`rounded-md border px-2 py-2 text-center text-xs leading-tight ${
                  kind === "SERIAL"
                    ? "border-violet-500 bg-violet-50 font-semibold text-violet-700"
                    : "border-gray-300"
                }`}
              >
                Máy · Serial
                <span className="mt-0.5 block text-[10px] font-normal text-gray-500">
                  iPad Wi-Fi, Mac, Watch
                </span>
              </button>
              <button
                type="button"
                onClick={() => setKind("ACC")}
                className={`rounded-md border px-2 py-2 text-center text-xs leading-tight ${
                  kind === "ACC"
                    ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-700"
                    : "border-gray-300"
                }`}
              >
                Phụ kiện
                <span className="mt-0.5 block text-[10px] font-normal text-gray-500">
                  ốp, cáp, sạc
                </span>
              </button>
            </div>
            <p className="mt-1 text-[11px] text-gray-500">
              {kind === "IMEI" &&
                "Nhập theo IMEI 15 chữ số, theo dõi từng máy."}
              {kind === "SERIAL" &&
                "Nhập theo Serial (chữ + số), theo dõi từng máy — dùng cho iPad Wi-Fi, MacBook, Watch."}
              {kind === "ACC" && "Không định danh, nhập theo số lượng."}
            </p>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={() => save(false)} disabled={isPending} className="flex-1">
              {isPending ? "Đang lưu…" : "Tạo sản phẩm"}
            </Button>
            <Button variant="outline" onClick={onClose}>
              Huỷ
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
