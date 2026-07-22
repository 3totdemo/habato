"use client"
import { useState, useTransition } from "react"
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


/** TẠO NHANH NHÀ CUNG CẤP — tách khỏi purchase-client.tsx ngày 21/07/2026. */

/* ==========================================================================
 * MODAL — TẠO NHANH NHÀ CUNG CẤP
 * ========================================================================== */
export function NewSupplierModal({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (s: any) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [term, setTerm] = useState("")
  const [err, setErr] = useState("")

  const save = () => {
    setErr("")
    startTransition(async () => {
      const res: any = await quickCreateSupplier({
        name,
        phone: phone || undefined,
        paymentTermDays: term ? Number(term) : null,
      })
      if (res.error) {
        setErr(res.error)
        return
      }
      onCreated(res.supplier)
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold">Thêm nhà cung cấp</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        {err && (
          <div className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {err}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-600">Tên NCC *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Anh Tuấn - chợ Nhật Tảo"
              className="mt-1"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-600">Điện thoại</label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1" />
            </div>
            <div>
              <label className="text-xs text-gray-600">Kỳ hạn nợ (ngày)</label>
              <Input
                type="number"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="VD: 30"
                className="mt-1"
              />
            </div>
          </div>
          <div className="flex gap-2 pt-2">
            <Button onClick={save} disabled={isPending} className="flex-1">
              {isPending ? "Đang lưu…" : "Tạo NCC"}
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
