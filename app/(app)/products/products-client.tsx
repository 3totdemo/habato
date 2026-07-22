"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { toggleProductActive } from "@/actions/product"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatVND } from "@/lib/utils"
import {
  Search,
  Package,
  Smartphone,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Power,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react"

type Row = {
  id: string
  sku: string
  name: string
  categoryName: string
  supplierName: string
  hasImei: boolean
  salePrice: number
  marketPrice: number | null
  active: boolean
  stock: number
  /** 🆕 Tồn tách theo từng chi nhánh — biết hàng đang nằm ở shop nào */
  byBranch?: { branchId: string; branchName: string; qty: number }[]
  stockValue: number
  lastImportAt: Date | null
  createdAt: Date
  missing: string[]
}

const FILTERS = [
  { v: "all", label: "Tất cả" },
  { v: "selling", label: "Đang kinh doanh" },
  { v: "zero", label: "🟠 Hết hàng" },
  { v: "stopped", label: "Ngừng KD" },
]

const SORTS = [
  { v: "newest", label: "Mới nhập nhất" },
  { v: "stock", label: "Tồn nhiều nhất" },
  { v: "price", label: "Giá cao nhất" },
  { v: "name", label: "Tên A→Z" },
]

export function ProductsClient({
  branches = [],
  selectedBranchId = "all",
  rows,
  categories,
  canEdit,
  total,
  page,
  totalPages,
  stats,
  searchParams,
}: {
  branches?: { id: string; name: string }[]
  selectedBranchId?: string
  rows: Row[]
  categories: { id: string; name: string }[]
  canEdit: boolean
  total: number
  page: number
  totalPages: number
  stats: any
  searchParams: Record<string, string | undefined>
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const activeFilter = searchParams.filter || "all"
  const activeSort = searchParams.sort || "newest"

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { ...searchParams, ...patch, page: undefined }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const s = p.toString()
    return s ? `/products?${s}` : "/products"
  }

  const pageHref = (n: number) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(searchParams)) if (v && k !== "page") p.set(k, String(v))
    if (n > 1) p.set("page", String(n))
    const s = p.toString()
    return s ? `/products?${s}` : "/products"
  }

  async function toggle(id: string, name: string, next: boolean) {
    setMsg(null)
    setBusyId(id)
    start(async () => {
      const r = await toggleProductActive(id, next)
      setBusyId(null)
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({
          ok: true,
          text: next ? `Đã mở lại kinh doanh "${name}"` : `Đã ngừng kinh doanh "${name}"`,
        })
        router.refresh()
      }
    })
  }

  return (
    <>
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

      {/* ===== LỌC ===== */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {FILTERS.map((f) => (
          <Link
            key={f.v}
            href={href({ filter: f.v === "all" ? undefined : f.v })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              activeFilter === f.v
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:bg-secondary"
            )}
          >
            {f.label}
            {f.v === "zero" && stats?.zero > 0 && ` (${stats.zero})`}
            {f.v === "stopped" && stats?.stopped > 0 && ` (${stats.stopped})`}
          </Link>
        ))}

        <span className="mx-1 text-muted-foreground">·</span>

        {SORTS.map((s) => (
          <Link
            key={s.v}
            href={href({ sort: s.v === "newest" ? undefined : s.v })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              activeSort === s.v
                ? "border-slate-800 bg-slate-800 text-white"
                : "hover:bg-secondary"
            )}
          >
            {s.label}
          </Link>
        ))}
      </div>

      {/* ===== TÌM + DANH MỤC ===== */}
      <form method="GET" className="mb-3 flex flex-wrap gap-2">
        {activeFilter !== "all" && <input type="hidden" name="filter" value={activeFilter} />}
        {activeSort !== "newest" && <input type="hidden" name="sort" value={activeSort} />}

        <div className="relative min-w-[220px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="q"
            defaultValue={searchParams.q || ""}
            placeholder="Tìm theo tên hoặc mã hàng (SKU)..."
            className="h-10 w-full rounded-md border border-gray-300 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <select
          name="cat"
          defaultValue={searchParams.cat || ""}
          className="h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
        >
          <option value="">Tất cả danh mục</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <Button type="submit" variant="outline">
          Tìm
        </Button>
      </form>

      {/* 🆕 CHỌN CHI NHÁNH — tồn kho là con số RIÊNG TỪNG SHOP */}
      {branches.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted-foreground">
            Xem tồn kho của:
          </span>
          {branches.map((b) => (
            <Link
              key={b.id}
              href={href({ branch: b.id })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                selectedBranchId === b.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-secondary"
              )}
            >
              {b.name}
            </Link>
          ))}
          <Link
            href={href({ branch: "all" })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              selectedBranchId === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:bg-secondary"
            )}
          >
            Tất cả (gộp 2 shop)
          </Link>
        </div>
      )}

      <p className="mb-3 text-xs text-muted-foreground">
        Hiển thị{" "}
        <b className="text-foreground">
          {rows.length > 0
            ? `${(page - 1) * 30 + 1}–${(page - 1) * 30 + rows.length}`
            : "0"}
        </b>{" "}
        trong {total.toLocaleString("vi-VN")} mã hàng · Trang {page}/{totalPages}
      </p>

      {/* ===== BẢNG ===== */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Sản phẩm</th>
              <th className="px-4 py-3 font-medium">Danh mục</th>
              <th className="px-4 py-3 text-right font-medium">Giá bán</th>
              <th className="px-4 py-3 text-right font-medium">Tồn kho</th>
              {canEdit && <th className="px-4 py-3 text-right font-medium">Vốn tồn</th>}
              <th className="px-4 py-3 font-medium">Nhập gần nhất</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  <p>Không có sản phẩm nào.</p>
                  <p className="mt-1 text-xs">
                    {searchParams.q
                      ? "Thử từ khoá khác."
                      : "Thêm sản phẩm, hoặc tạo nhanh ngay ở màn Nhập hàng."}
                  </p>
                </td>
              </tr>
            ) : (
              rows.map((p, i) => (
                <tr
                  key={p.id}
                  className={cn(
                    "border-t transition-colors hover:bg-secondary/30",
                    !p.active && "opacity-50",
                    i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                  )}
                >
                  {/* Sản phẩm */}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {p.hasImei ? (
                        <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                      )}
                      <Link
                        href={`/products/${p.id}`}
                        className="font-medium hover:underline"
                      >
                        {p.name}
                      </Link>
                      {!p.active && (
                        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                          NGỪNG KD
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                      {p.sku}
                      {p.supplierName && ` · ${p.supplierName}`}
                    </p>

                    {/* Nhắc bổ sung thông tin còn thiếu */}
                    {canEdit && p.missing.length > 0 && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-700">
                        <Info className="h-3 w-3" />
                        Thiếu: {p.missing.join(" · ")}
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3 text-muted-foreground">{p.categoryName}</td>

                  <td className="px-4 py-3 text-right font-bold tabular text-primary">
                    {formatVND(p.salePrice)}
                  </td>

                  {/* Tồn kho THẬT */}
                  <td className="px-4 py-3 text-right">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold tabular",
                        p.stock === 0
                          ? "bg-red-100 text-red-700"
                          : p.stock <= 3
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      )}
                    >
                      {p.stock}
                    </span>

                    {/* 🆕 Hàng đang nằm ở shop nào — hiện khi có nhiều hơn 1 shop
                        hoặc khi shop đang xem đã hết mà shop khác vẫn còn */}
                    {p.byBranch && p.byBranch.length > 0 && (
                      <p className="mt-1 text-[10px] leading-tight text-muted-foreground">
                        {p.byBranch.map((b, i) => (
                          <span key={b.branchId}>
                            {i > 0 && " · "}
                            {b.branchName.replace(/^Shop\s*/i, "S").split("·")[0].trim()}:{" "}
                            <b className="text-foreground">{b.qty}</b>
                          </span>
                        ))}
                      </p>
                    )}
                  </td>

                  {canEdit && (
                    <td className="px-4 py-3 text-right tabular text-muted-foreground">
                      {p.stockValue > 0 ? formatVND(p.stockValue) : "—"}
                    </td>
                  )}

                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {p.lastImportAt
                      ? new Date(p.lastImportAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
                      : "—"}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {canEdit && (
                        <button
                          onClick={() => toggle(p.id, p.name, !p.active)}
                          disabled={pending && busyId === p.id}
                          title={
                            p.active
                              ? "Ngừng kinh doanh (ẩn khỏi màn bán hàng)"
                              : "Mở lại kinh doanh"
                          }
                          className={cn(
                            "inline-flex h-8 w-8 items-center justify-center rounded-md border transition",
                            p.active
                              ? "border-slate-200 text-slate-500 hover:bg-slate-100"
                              : "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          )}
                        >
                          {pending && busyId === p.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Power className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}

                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/products/${p.id}`}>Chi tiết</Link>
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table></div>
      </Card>

      {/* ===== PHÂN TRANG ===== */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button asChild size="sm" variant="outline" disabled={page <= 1}>
            <Link href={pageHref(Math.max(1, page - 1))}>
              <ChevronLeft className="h-4 w-4" /> Trước
            </Link>
          </Button>

          {Array.from(new Set([1, page - 1, page, page + 1, totalPages]))
            .filter((n) => n >= 1 && n <= totalPages)
            .sort((a, b) => a - b)
            .map((n, idx, arr) => (
              <span key={n} className="flex items-center gap-2">
                {idx > 0 && arr[idx - 1] < n - 1 && (
                  <span className="text-xs text-muted-foreground">…</span>
                )}
                <Link
                  href={pageHref(n)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition",
                    n === page
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-secondary"
                  )}
                >
                  {n}
                </Link>
              </span>
            ))}

          <Button asChild size="sm" variant="outline" disabled={page >= totalPages}>
            <Link href={pageHref(Math.min(totalPages, page + 1))}>
              Sau <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      {/* ===== GỢI Ý HÀNH ĐỘNG ===== */}
      {canEdit && stats?.zero > 0 && (
        <Card className="mt-4 border-amber-300 bg-amber-50/60 p-4">
          <p className="mb-1 text-xs font-bold uppercase text-amber-900">
            Việc nên làm ngay
          </p>
          <p className="text-sm text-amber-900">
            🟠 <b>{stats.zero} mã hàng đang HẾT SẠCH</b> nhưng vẫn bật kinh doanh.
            Nhân viên tìm thấy trên POS mà không có hàng để bán →{" "}
            <b>mất khách ngay tại quầy</b>.{" "}
            <Link href={href({ filter: "zero" })} className="font-semibold underline">
              Xem danh sách →
            </Link>
          </p>
        </Card>
      )}
    </>
  )
}