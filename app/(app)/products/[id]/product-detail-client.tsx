"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { updateProduct, toggleProductActive, renameProduct } from "@/actions/product"
import {
  DuplicateNameWarning,
  type DuplicateProduct,
} from "@/components/shared/duplicate-name-warning"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatVND } from "@/lib/utils"
import {
  ArrowLeft,
  Package,
  Smartphone,
  Pencil,
  Save,
  X,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Power,
  Info,
} from "lucide-react"

type Unit = {
  id: string
  imei: string
  conditionLabel: string
  note: string
  costPrice: number
  profit: number
  branchName: string
  daysInStock: number
}

type Data = {
  canEdit: boolean
  canRename?: boolean // 🆕 NV Kho được sửa TÊN (không được sửa giá)
  product: {
    id: string
    sku: string
    name: string
    categoryId: string
    categoryName: string
    supplierId: string | null
    supplierName: string
    hasImei: boolean
    salePrice: number
    marketPrice: number | null
    description: string
    imageUrl: string
    active: boolean
    missing: string[]
  }
  stock: number
  soldCount: number
  units: Unit[]
}

export function ProductDetailClient({
  data,
  categories,
  suppliers,
}: {
  data: Data
  categories: { id: string; name: string }[]
  suppliers: { id: string; name: string }[]
}) {
  const router = useRouter()
  const p = data.product
  const [edit, setEdit] = useState(false)
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [f, setF] = useState({
    name: p.name,
    categoryId: p.categoryId,
    supplierId: p.supplierId ?? "",
    salePrice: String(p.salePrice),
    marketPrice: p.marketPrice ? String(p.marketPrice) : "",
    description: p.description,
    imageUrl: p.imageUrl,
  })

  const num = (s: string) => parseInt(s.replace(/\D/g, "")) || 0

  // 🆕 Cảnh báo trùng tên (dùng chung cho cả form sửa đầy đủ lẫn ô sửa tên nhanh)
  const [dups, setDups] = useState<DuplicateProduct[]>([])
  // 🆕 Ô SỬA TÊN NHANH — dành cho NV Kho, chỉ đổi được mỗi cái tên
  const [renaming, setRenaming] = useState(false)
  const [newName, setNewName] = useState(p.name)

  function save(force = false) {
    setMsg(null)
    start(async () => {
      const r: any = await updateProduct({
        id: p.id,
        name: f.name,
        categoryId: f.categoryId,
        supplierId: f.supplierId || null,
        salePrice: num(f.salePrice),
        marketPrice: f.marketPrice ? num(f.marketPrice) : null,
        description: f.description,
        imageUrl: f.imageUrl,
        force,
      })
      if (r.duplicateWarning) {
        setDups(r.duplicates)
        return
      }
      setDups([])
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: "Đã lưu thay đổi" })
        setEdit(false)
        router.refresh()
      }
    })
  }

  /** 🆕 Chỉ đổi TÊN — vai nhập hàng (gồm NV Kho) dùng được */
  function doRename(force = false) {
    setMsg(null)
    start(async () => {
      const r: any = await renameProduct({ id: p.id, name: newName, force })
      if (r.duplicateWarning) {
        setDups(r.duplicates)
        return
      }
      setDups([])
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: `Đã đổi tên thành "${newName.trim()}"` })
        setRenaming(false)
        router.refresh()
      }
    })
  }

  function toggle() {
    setMsg(null)
    start(async () => {
      const r = await toggleProductActive(p.id, !p.active)
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({
          ok: true,
          text: p.active ? "Đã ngừng kinh doanh" : "Đã mở lại kinh doanh",
        })
        router.refresh()
      }
    })
  }

  const totalCost = data.units.reduce((s, u) => s + u.costPrice, 0)
  const totalProfit = data.units.reduce((s, u) => s + u.profit, 0)

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/products"
            className="flex h-10 w-10 items-center justify-center rounded-md border hover:bg-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              {p.hasImei ? (
                <Smartphone className="h-5 w-5 text-muted-foreground" />
              ) : (
                <Package className="h-5 w-5 text-muted-foreground" />
              )}
              <h1 className="text-2xl font-bold">{p.name}</h1>
              {!p.active && (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                  NGỪNG KD
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-sm text-muted-foreground">
              {p.sku} · {p.categoryName}
              {p.supplierName && ` · ${p.supplierName}`}
            </p>
          </div>
        </div>

        {/* 🆕 NV Kho: không sửa được giá, nhưng SỬA ĐƯỢC TÊN.
            Người gõ sai tên lúc nhập hàng chính là người cần sửa. */}
        {!data.canEdit && data.canRename && !renaming && (
          <Button
            onClick={() => {
              setNewName(p.name)
              setDups([])
              setRenaming(true)
            }}
          >
            <Pencil className="mr-1 h-4 w-4" /> Sửa tên
          </Button>
        )}

        {data.canEdit && !edit && (
          <div className="flex gap-2">
            <button
              onClick={toggle}
              disabled={pending}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition",
                p.active
                  ? "border-slate-300 hover:bg-slate-100"
                  : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              )}
            >
              <Power className="h-4 w-4" />
              {p.active ? "Ngừng kinh doanh" : "Mở lại kinh doanh"}
            </button>

            <Button onClick={() => setEdit(true)}>
              <Pencil className="mr-1 h-4 w-4" /> Sửa thông tin
            </Button>
          </div>
        )}
      </div>

      {msg && (
        <div
          className={cn(
            "mb-4 flex items-start gap-2 rounded-lg border p-3 text-sm",
            msg.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          )}
        >
          {msg.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="font-medium leading-relaxed">{msg.text}</span>
        </div>
      )}

      {/* 🆕 Ô SỬA TÊN NHANH (NV Kho) */}
      {renaming && (
        <Card className="mb-4 border-primary/40 bg-primary/5 p-4">
          <label className="mb-1 block text-xs font-semibold">
            Tên sản phẩm
          </label>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            autoFocus
            className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm outline-none focus:border-primary"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Tên cũ: <span className="font-medium">{p.name}</span> · Mã hàng{" "}
            <span className="font-mono">{p.sku}</span> giữ nguyên, mọi đơn hàng và
            tồn kho không đổi. Việc đổi tên được ghi vào Nhật ký.
          </p>

          {dups.length > 0 && (
            <div className="mt-3">
              <DuplicateNameWarning
                duplicates={dups}
                pending={pending}
                forceLabel="Vẫn đổi sang tên này"
                onCancel={() => setDups([])}
                onForce={() => doRename(true)}
              />
            </div>
          )}

          {dups.length === 0 && (
            <div className="mt-3 flex gap-2">
              <Button
                onClick={() => doRename(false)}
                disabled={pending || !newName.trim() || newName.trim() === p.name}
              >
                {pending ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Save className="mr-1 h-4 w-4" />
                )}
                Lưu tên mới
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setRenaming(false)
                  setDups([])
                }}
                disabled={pending}
              >
                <X className="mr-1 h-4 w-4" /> Huỷ
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* 🆕 Cảnh báo trùng tên khi sửa bằng FORM ĐẦY ĐỦ */}
      {edit && dups.length > 0 && (
        <div className="mb-4">
          <DuplicateNameWarning
            duplicates={dups}
            pending={pending}
            forceLabel="Vẫn lưu tên này"
            onCancel={() => setDups([])}
            onForce={() => save(true)}
          />
        </div>
      )}

      {/* ===== NHẮC THÔNG TIN CÒN THIẾU ===== */}
      {data.canEdit && !edit && p.missing.length > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50/60 p-4">
          <p className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-amber-900">
            <Info className="h-3 w-3" /> Hồ sơ sản phẩm còn thiếu
          </p>
          <p className="text-sm text-amber-900">
            Thiếu: <b>{p.missing.join(" · ")}</b>.{" "}
            <button onClick={() => setEdit(true)} className="font-semibold underline">
              Bổ sung ngay →
            </button>
          </p>
        </Card>
      )}

      {/* ===== 4 CHỈ SỐ ===== */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Tồn kho</p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              data.stock === 0 ? "text-red-600" : "text-emerald-700"
            )}
          >
            {data.stock}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {data.stock === 0 ? "HẾT HÀNG" : p.hasImei ? "máy" : "món"}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Giá bán</p>
          <p className="mt-1 text-2xl font-bold tabular text-primary">
            {formatVND(p.salePrice)}
          </p>
          {p.marketPrice ? (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Thị trường {formatVND(p.marketPrice)}
            </p>
          ) : (
            <p className="mt-0.5 text-xs text-amber-700">Chưa có giá thị trường</p>
          )}
        </Card>

        {data.canEdit && (
          <Card className="p-4">
            <p className="text-xs uppercase text-muted-foreground">Vốn nằm trong kho</p>
            <p className="mt-1 text-2xl font-bold tabular">{formatVND(totalCost)}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Tiền đang chôn ở đây</p>
          </Card>
        )}

        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Đã bán</p>
          <p className="mt-1 text-2xl font-bold tabular">{data.soldCount}</p>
          {data.canEdit && totalProfit > 0 && (
            <p className="mt-0.5 text-xs text-emerald-700">
              Lãi dự kiến còn lại: {formatVND(totalProfit)}
            </p>
          )}
        </Card>
      </div>

      {/* ===== FORM SỬA ===== */}
      {edit && (
        <Card className="mb-5 p-5">
          <h2 className="mb-4 text-sm font-bold uppercase">Sửa thông tin sản phẩm</h2>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium">Tên sản phẩm *</label>
              <input
                value={f.name}
                onChange={(e) => setF({ ...f, name: e.target.value })}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Danh mục *</label>
              <select
                value={f.categoryId}
                onChange={(e) => setF({ ...f, categoryId: e.target.value })}
                className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Nhà cung cấp</label>
              <select
                value={f.supplierId}
                onChange={(e) => setF({ ...f, supplierId: e.target.value })}
                className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
              >
                <option value="">— Chưa có —</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Giá bán (đ) *</label>
              <input
                value={f.salePrice}
                onChange={(e) => setF({ ...f, salePrice: e.target.value })}
                inputMode="numeric"
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm tabular outline-none focus:border-primary"
              />
              {num(f.salePrice) !== p.salePrice && num(f.salePrice) > 0 && (
                <p className="mt-1 text-[11px] font-medium text-amber-700">
                  ⚠ Đổi giá: {formatVND(p.salePrice)} → {formatVND(num(f.salePrice))}.
                  Việc này được ghi vào Nhật ký.
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">
                Giá thị trường (đ) — để so sánh
              </label>
              <input
                value={f.marketPrice}
                onChange={(e) => setF({ ...f, marketPrice: e.target.value })}
                inputMode="numeric"
                placeholder="Bỏ trống nếu chưa biết"
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm tabular outline-none focus:border-primary"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium">Mô tả chi tiết</label>
              <textarea
                value={f.description}
                onChange={(e) => setF({ ...f, description: e.target.value })}
                rows={3}
                placeholder="Cấu hình, màu sắc, phụ kiện kèm theo, điểm khác biệt..."
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-primary"
              />
            </div>

            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium">Link ảnh sản phẩm</label>
              <input
                value={f.imageUrl}
                onChange={(e) => setF({ ...f, imageUrl: e.target.value })}
                placeholder="https://..."
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <Button onClick={() => save(false)} disabled={pending}>
              {pending ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-1 h-4 w-4" />
              )}
              Lưu thay đổi
            </Button>
            <Button variant="outline" onClick={() => setEdit(false)} disabled={pending}>
              <X className="mr-1 h-4 w-4" /> Huỷ
            </Button>
          </div>
        </Card>
      )}

      {/* ===== TỪNG CHIẾC MÁY TRONG KHO ===== */}
      {p.hasImei && (
        <Card className="overflow-hidden">
          <div className="border-b bg-secondary/30 px-4 py-3">
            <h2 className="text-sm font-bold">
              Máy còn trong kho ({data.units.length})
            </h2>
            <p className="text-xs text-muted-foreground">
              Mỗi chiếc một hồ sơ riêng — tình trạng riêng, giá vốn riêng
            </p>
          </div>

          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">IMEI</th>
                <th className="px-4 py-3 font-medium">Tình trạng</th>
                <th className="px-4 py-3 font-medium">Chi nhánh</th>
                {data.canEdit && (
                  <>
                    <th className="px-4 py-3 text-right font-medium">Giá vốn</th>
                    <th className="px-4 py-3 text-right font-medium">Lãi dự kiến</th>
                  </>
                )}
                <th className="px-4 py-3 text-right font-medium">Nằm kho</th>
              </tr>
            </thead>
            <tbody>
              {data.units.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    <Package className="mx-auto mb-2 h-7 w-7 opacity-40" />
                    Không còn máy nào trong kho.
                  </td>
                </tr>
              ) : (
                data.units.map((u, i) => (
                  <tr
                    key={u.id}
                    className={cn("border-t", i % 2 === 0 ? "" : "bg-secondary/10")}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-medium">{u.imei}</td>
                    <td className="px-4 py-3">
                      <p>{u.conditionLabel}</p>
                      {u.note && (
                        <p className="mt-0.5 text-xs text-muted-foreground">{u.note}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{u.branchName}</td>
                    {data.canEdit && (
                      <>
                        <td className="px-4 py-3 text-right tabular">
                          {formatVND(u.costPrice)}
                        </td>
                        <td
                          className={cn(
                            "px-4 py-3 text-right font-semibold tabular",
                            u.profit > 0 ? "text-emerald-700" : "text-red-600"
                          )}
                        >
                          {formatVND(u.profit)}
                        </td>
                      </>
                    )}
                    <td
                      className={cn(
                        "px-4 py-3 text-right tabular",
                        u.daysInStock > 90 && "font-bold text-amber-700"
                      )}
                    >
                      {u.daysInStock} ngày
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  )
}