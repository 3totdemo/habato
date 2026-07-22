"use client"

import Link from "next/link"
import { useState, useMemo, useTransition, useEffect, Fragment } from "react"
import { useRouter } from "next/navigation"
import { transferUnits } from "@/actions/inventory"
import { formatVND } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ExportExcelButton } from "@/components/shared/export-excel-button"
import { Input } from "@/components/ui/input"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import { matchWords, matchScore } from "@/lib/search"
import { voidPurchaseUnit } from "@/actions/purchase"
import {
  Package,
  Warehouse,
  ArrowRightLeft,
  History,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Search,
  MapPin,
} from "lucide-react"

/**
 * 🔄 CẬP NHẬT 14/07/2026 — GỠ BỎ HOÀN TOÀN A/B/C
 *    Trước đây có hàm showCondition() lo việc "có chữ tự do thì hiện,
 *    không thì lùi về Loại A/B/C". Giờ không còn A/B/C → hàm đó thành rác.
 *
 *    Server (actions/inventory.ts) đã tính sẵn `conditionLabel` rồi:
 *        conditionLabel: u.condition?.trim() || "Chưa ghi tình trạng"
 *    → Ở đây chỉ việc HIỆN RA. Không tính lại, không có hàm trung gian.
 *
 * 🐛 SỬA LUÔN 1 BUG REACT: vòng rows.map() trả về <>...</> không có key.
 *    React cảnh báo và render SAI khi lọc/tìm kiếm (dòng mở rộng nhảy nhầm
 *    sản phẩm). Đổi sang <Fragment key={p.id}>.
 */

/* ===================== TYPES ===================== */
type Branch = { id: string; name: string; address: string | null }

type Unit = {
  id: string
  imei: string
  costPrice: number
  condition?: string | null // tình trạng chữ tự do — VD "Zin All · HT 98-99%"
  conditionLabel?: string // nhãn hiển thị (server đã tính sẵn)
  note?: string | null // ghi chú riêng máy
  branchId: string
  createdAt: Date
  branch: { id: string; name: string }
}

type BranchStockRow = {
  qty: number
  branchId: string
  branch: { id: string; name: string }
}

type InventoryRow = {
  id: string
  sku: string
  name: string
  categoryName: string
  hasImei: boolean
  salePrice: number
  stockCount: number
  avgCost: number
  totalValue: number
  daysInStock: number
  isSlowMoving: boolean
  units: Unit[]
  branchStocks: BranchStockRow[]
}

type SlowUnit = {
  id: string
  imei: string
  productName: string
  sku: string
  salePrice: number
  costPrice: number
  condition?: string | null
  conditionLabel?: string
  note?: string | null
  branchName: string
  branchId: string
  createdAt: Date
  daysInStock: number
}

/* ===================== COMPONENT ===================== */
export default function InventoryClient({
  inventory,
  branches,
  slowMoving,
  canSeeCost,
  canTransfer,
  canVoid = false,
}: {
  inventory: InventoryRow[]
  branches: Branch[]
  slowMoving: SlowUnit[]
  canSeeCost: boolean
  canTransfer: boolean
  /** 🆕 Quản lý trở lên mới được huỷ máy nhập nhầm */
  canVoid?: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [tab, setTab] = useState<"stock" | "slow" | "elsewhere">("stock")
  const [branchId, setBranchId] = useState<string>("ALL")
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)

  // Điều chuyển
  const [selectedUnits, setSelectedUnits] = useState<string[]>([])
  const [toBranchId, setToBranchId] = useState<string>("")
  const [note, setNote] = useState("")
  const [page, setPage] = useState(1)
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  )

  /* 🆕 HUỶ MÁY NHẬP NHẦM
   * Trước đây nhân viên phải dùng tạm "Trả hàng về NCC" để gỡ máy gõ sai —
   * mà chức năng đó TRỪ THẲNG CÔNG NỢ nhà cung cấp, làm sai sổ. Đây là đường
   * đúng: xoá dòng máy, giải phóng IMEI, GIỮ NGUYÊN công nợ. */
  const handleVoid = (unitId: string, imei: string, name: string) => {
    const reason = window.prompt(
      `Huỷ máy nhập nhầm\n\n${name}\nIMEI: ${imei}\n\n` +
        `⚠ Chỉ dùng khi GÕ SAI lúc nhập — máy vẫn ở shop.\n` +
        `Nếu đã TRẢ máy về nhà cung cấp thì dùng "Trả hàng NCC" bên Nhập hàng.\n\n` +
        `Nhập lý do:`
    )
    if (!reason?.trim()) return

    startTransition(async () => {
      const r: any = await voidPurchaseUnit({ unitId, reason: reason.trim() })
      if (r?.error) {
        setMsg({ type: "err", text: r.error })
      } else {
        setMsg({
          type: "ok",
          text: `Đã huỷ máy ${imei} · IMEI này nhập lại được ngay · công nợ NCC giữ nguyên`,
        })
        router.refresh()
      }
    })
  }

  /* ---------- Lọc tồn kho theo CN đang chọn (tính lại phía client) ---------- */
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    // 🆕 định danh IMEI/Serial (viết hoa, bỏ ký tự lạ) — serial lưu dạng chữ hoa
    const qId = query.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")

    return inventory
      .map((p) => {
        const units =
          branchId === "ALL"
            ? p.units
            : p.units.filter((u) => u.branchId === branchId)

        const stocks =
          branchId === "ALL"
            ? p.branchStocks
            : p.branchStocks.filter((b) => b.branchId === branchId)

        const stockCount = p.hasImei
          ? units.length
          : stocks.reduce((s, b) => s + b.qty, 0)

        const avgCost =
          p.hasImei && units.length > 0
            ? Math.round(
                units.reduce((s, u) => s + u.costPrice, 0) / units.length
              )
            : 0

        return {
          ...p,
          units,
          branchStocks: stocks,
          stockCount,
          avgCost,
          totalValue: p.hasImei ? avgCost * stockCount : 0,
        }
      })
      .filter((p) => p.stockCount > 0)
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (qId.length >= 3 &&
            p.units.some((u) => (u.imei || "").toUpperCase().includes(qId))) ||
          // Tìm được cả theo TÌNH TRẠNG — gõ "zin all" ra hết máy zin
          p.units.some((u) => (u.condition ?? "").toLowerCase().includes(q))
      )
  }, [inventory, branchId, query])

  /* ==========================================================================
   * 🆕 HÀNG SHOP KHÁC ĐANG CÓ — SHOP NÀY HẾT SẠCH
   *
   * Bảng tồn kho ở trên có dòng .filter(stockCount > 0) — mã nào hết ở chi
   * nhánh đang chọn thì BIẾN MẤT HOÀN TOÀN khỏi màn hình. Đứng ở Shop 2 tìm
   * "Bảo vệ cam" không thấy gì → tưởng shop chưa từng có mã hàng này → bấm
   * "Tạo mới" → đẻ ra mã trùng tên. Đây chính là cơ chế đã sinh ra 24 nhóm
   * trùng tên trong dữ liệu thật.
   *
   * Khối này lấy đúng những mã đó ra, kèm "shop nào còn bao nhiêu".
   * ========================================================================== */
  const elsewhereRows = useMemo(() => {
    if (branchId === "ALL") return [] as any[]
    const q = query.trim().toLowerCase()

    return inventory
      .map((p) => {
        const here = p.hasImei
          ? p.units.filter((u) => u.branchId === branchId).length
          : p.branchStocks
              .filter((b) => b.branchId === branchId)
              .reduce((s, b) => s + b.qty, 0)
        if (here > 0) return null // shop này vẫn còn → không thuộc nhóm này

        const bag = new Map<string, number>()
        if (p.hasImei) {
          for (const u of p.units) {
            if (u.branchId === branchId) continue
            bag.set(u.branch.name, (bag.get(u.branch.name) ?? 0) + 1)
          }
        } else {
          for (const b of p.branchStocks) {
            if (b.branchId === branchId || b.qty <= 0) continue
            bag.set(b.branch.name, (bag.get(b.branch.name) ?? 0) + b.qty)
          }
        }

        const others = Array.from(bag, ([branchName, qty]) => ({ branchName, qty }))
        const otherTotal = others.reduce((s, o) => s + o.qty, 0)
        if (otherTotal <= 0) return null

        return { ...p, others, otherTotal }
      })
      .filter(Boolean)
      // 🔄 Tìm rời từ + bỏ dấu, đồng bộ với tab Tồn kho
      .filter((p: any) => !q || matchWords(`${p.name} ${p.sku}`, query)) as any[]
  }, [inventory, branchId, query])

  // ===== PHÂN TRANG 15 DÒNG/TRANG (tab Tồn kho) =====
  useEffect(() => {
    setPage(1)
  }, [query, branchId, tab])

  const PAGE_SIZE = 15
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // 🆕 Phân trang riêng cho tab "Shop khác đang có" — dùng chung biến `page`,
  //    vì useEffect ở trên đã reset page = 1 mỗi khi đổi tab.
  const elsewhereTotalPages = Math.max(
    1,
    Math.ceil(elsewhereRows.length / PAGE_SIZE)
  )
  const elsewhereSafePage = Math.min(page, elsewhereTotalPages)
  const pagedElsewhere = elsewhereRows.slice(
    (elsewhereSafePage - 1) * PAGE_SIZE,
    elsewhereSafePage * PAGE_SIZE
  )

  /* ---------- Số liệu tổng ---------- */
  const totals = useMemo(() => {
    const imeiCount = rows
      .filter((r) => r.hasImei)
      .reduce((s, r) => s + r.stockCount, 0)
    const accCount = rows
      .filter((r) => !r.hasImei)
      .reduce((s, r) => s + r.stockCount, 0)
    const value = rows.reduce((s, r) => s + r.totalValue, 0)
    return { imeiCount, accCount, value }
  }, [rows])

  /* ---------- Chọn máy để chuyển ---------- */
  const toggleUnit = (unitId: string) => {
    setSelectedUnits((prev) =>
      prev.includes(unitId)
        ? prev.filter((i) => i !== unitId)
        : [...prev, unitId]
    )
  }

  // Chi nhánh nguồn = CN của các máy đang chọn (phải cùng 1 CN)
  const fromBranchId = useMemo(() => {
    if (selectedUnits.length === 0) return null
    const all = inventory.flatMap((p) => p.units)
    const picked = all.filter((u) => selectedUnits.includes(u.id))
    const ids = Array.from(new Set(picked.map((u) => u.branchId)))
    return ids.length === 1 ? ids[0] : null // null = chọn lẫn nhiều CN
  }, [selectedUnits, inventory])

  const handleTransfer = () => {
    setMsg(null)
    if (!fromBranchId) {
      setMsg({
        type: "err",
        text: "Các máy đang chọn nằm ở nhiều chi nhánh khác nhau — chỉ chọn máy cùng 1 chi nhánh.",
      })
      return
    }
    if (!toBranchId) {
      setMsg({ type: "err", text: "Chưa chọn chi nhánh nhận" })
      return
    }

    startTransition(async () => {
      const res = await transferUnits({
        unitIds: selectedUnits,
        fromBranchId,
        toBranchId,
        note: note.trim() || undefined,
      })
      if ((res as any).error) {
        setMsg({ type: "err", text: (res as any).error })
      } else {
        setMsg({
          type: "ok",
          text: `Đã điều chuyển ${(res as any).count} máy thành công`,
        })
        setSelectedUnits([])
        setNote("")
        router.refresh()
      }
    })
  }

  /* ===================== RENDER ===================== */
  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Warehouse className="h-6 w-6 text-blue-600" />
          <h1 className="text-2xl font-bold">Kho hàng</h1>
        </div>

        {/* 📱 Điện thoại: ô chọn chi nhánh chiếm cả hàng (dùng nhiều nhất),
            3 nút phụ chia đều bên dưới. Máy tính: giữ nguyên hàng ngang. */}
        <div className="grid w-full grid-cols-3 items-center gap-2 sm:flex sm:w-auto">
          <select
            value={branchId}
            onChange={(e) => {
              const v = e.target.value
              setBranchId(v)
              setSelectedUnits([])
              // 🆕 "Tất cả chi nhánh" thì không còn khái niệm "shop khác" —
              //    nút tab sẽ biến mất, nên phải đưa người dùng về tab Tồn kho,
              //    tránh kẹt ở một tab không có nút nào sáng.
              if (v === "ALL") setTab("stock")
            }}
            className="col-span-3 h-11 rounded-md border border-gray-300 bg-white px-3 text-sm font-medium sm:order-4 sm:h-10"
          >
            <option value="ALL">Tất cả chi nhánh</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <Button asChild variant="outline" className="sm:order-1">
            <Link href="/inventory/transfer">
              <ArrowRightLeft className="mr-1 h-4 w-4" />
              <span className="truncate">Chuyển kho</span>
            </Link>
          </Button>
          <Button asChild variant="outline" className="sm:order-2">
            <Link href="/inventory/history">
              <History className="mr-1 h-4 w-4" /> Lịch sử
            </Link>
          </Button>
          <div className="sm:order-3">
            <ExportExcelButton type="inventory" />
          </div>
        </div>
      </div>

      {/* Thẻ số liệu */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card label="Máy (IMEI) tồn" value={`${totals.imeiCount} máy`} />
        <Card label="Phụ kiện tồn" value={`${totals.accCount} cái`} />
        {canSeeCost && (
          <Card
            label="Giá trị tồn kho"
            value={formatVND(totals.value)}
            highlight
          />
        )}
      </div>

      {/* Tabs */}
      <div className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 md:mx-0 md:gap-2 md:px-0">
        <TabBtn
          active={tab === "stock"}
          onClick={() => setTab("stock")}
          icon={<Package className="h-4 w-4" />}
          label="Tồn kho"
        />
        <TabBtn
          active={tab === "slow"}
          onClick={() => setTab("slow")}
          icon={<AlertTriangle className="h-4 w-4" />}
          label={`Máy tồn lâu (${slowMoving.length})`}
        />
        {/* 🆕 Chỉ hiện khi đang xem MỘT chi nhánh cụ thể */}
        {branchId !== "ALL" && elsewhereRows.length > 0 && (
          <TabBtn
            active={tab === "elsewhere"}
            onClick={() => setTab("elsewhere")}
            icon={<MapPin className="h-4 w-4" />}
            label={`Shop khác đang có (${elsewhereRows.length})`}
          />
        )}
      </div>

      {/* ---------- TAB TỒN KHO ---------- */}
      {tab === "stock" && (
        <>
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, mã hàng, IMEI/Serial hoặc tình trạng máy…"
              className="pl-9"
            />
          </div>

          {/* Thanh điều chuyển — hiện khi có máy được chọn */}
          {canTransfer && selectedUnits.length > 0 && (
            <div
              className="sticky bottom-0 z-30 -mx-4 border-t-2 border-blue-300 bg-blue-50 p-4 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] space-y-3 md:static md:mx-0 md:rounded-lg md:border md:shadow-none"
              style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
            >
              <div className="flex items-center gap-2 font-medium text-blue-900">
                <ArrowRightLeft className="h-4 w-4" />
                Điều chuyển {selectedUnits.length} máy
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={toBranchId}
                  onChange={(e) => setToBranchId(e.target.value)}
                  className="h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                >
                  <option value="">— Chuyển đến chi nhánh —</option>
                  {branches
                    .filter((b) => b.id !== fromBranchId)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>

                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ghi chú (không bắt buộc)"
                  className="max-w-xs"
                />

                <Button onClick={handleTransfer} disabled={isPending}>
                  {isPending ? "Đang chuyển…" : "Xác nhận điều chuyển"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelectedUnits([])
                    setMsg(null)
                  }}
                >
                  Bỏ chọn
                </Button>
              </div>
            </div>
          )}

          {msg && (
            <div
              className={`rounded-md px-4 py-2 text-sm ${
                msg.type === "ok"
                  ? "bg-green-50 text-green-800 border border-green-200"
                  : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {msg.text}
            </div>
          )}

          {/* 📱 ĐIỆN THOẠI — thẻ xếp dọc, không cuộn ngang */}
          <MobileList
            empty={
              <div className="rounded-xl border p-8 text-center text-gray-500">
                <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
                <p className="text-sm">Không có hàng tồn ở chi nhánh này</p>
                {branchId !== "ALL" && elsewhereRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTab("elsewhere")}
                    className="mt-2 text-sm font-semibold text-amber-700 underline"
                  >
                    Xem {elsewhereRows.length} mã shop khác đang có
                  </button>
                )}
              </div>
            }
          >
            {pagedRows.map((p) => (
              <MobileCard
                key={p.id}
                accent={
                  p.stockCount === 0
                    ? "border-l-red-400"
                    : p.stockCount <= 3
                    ? "border-l-amber-400"
                    : "border-l-emerald-500"
                }
                title={p.name}
                subtitle={p.sku}
                right={
                  <>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-sm font-bold tabular ${
                        p.stockCount === 0
                          ? "bg-red-100 text-red-700"
                          : p.stockCount <= 3
                          ? "bg-amber-100 text-amber-800"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {p.stockCount}
                    </span>
                    <p className="mt-1 text-xs font-semibold tabular text-primary">
                      {formatVND(p.salePrice)}
                    </p>
                  </>
                }
                badges={
                  <>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        p.hasImei
                          ? "bg-blue-100 text-blue-700"
                          : "bg-gray-100 text-gray-700"
                      }`}
                    >
                      {p.hasImei ? "IMEI" : "Phụ kiện"}
                    </span>
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                      {p.categoryName}
                    </span>
                    {p.isSlowMoving && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        ⚠ tồn {p.daysInStock} ngày
                      </span>
                    )}
                  </>
                }
                meta={
                  canSeeCost && p.avgCost > 0 ? (
                    <>Giá vốn TB {formatVND(p.avgCost)}</>
                  ) : undefined
                }
              >
                {/* Máy IMEI: liệt kê từng chiếc, tick chọn để chuyển kho */}
                {p.hasImei && p.units.length > 0 && (
                  <details className="rounded-lg bg-secondary/40 p-2">
                    <summary className="cursor-pointer list-none text-xs font-semibold text-primary">
                      Xem {p.units.length} máy →
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {p.units.map((u) => (
                        <label
                          key={u.id}
                          className="flex items-start gap-2 rounded-md bg-background p-2"
                        >
                          {canTransfer && (
                            <input
                              type="checkbox"
                              checked={selectedUnits.includes(u.id)}
                              onChange={() => toggleUnit(u.id)}
                              className="mt-0.5 h-5 w-5 shrink-0"
                            />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block font-mono text-[11px] font-semibold">
                              {u.imei}
                            </span>
                            <span className="block text-[11px] text-gray-600">
                              {u.conditionLabel ||
                                u.condition?.trim() ||
                                "Chưa ghi tình trạng"}
                            </span>
                            <span className="block text-[10px] text-gray-400">
                              {u.branch.name}
                              {canSeeCost && ` · vốn ${formatVND(u.costPrice)}`}
                            </span>
                          </span>

                          {/* 🆕 Huỷ máy gõ sai lúc nhập */}
                          {canVoid && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={(e) => {
                                e.preventDefault()
                                handleVoid(u.id, u.imei, p.name)
                              }}
                              className="shrink-0 rounded px-2 py-1.5 text-xs font-medium text-red-600 active:bg-red-50 disabled:opacity-40"
                            >
                              Huỷ
                            </button>
                          )}
                        </label>
                      ))}
                    </div>
                  </details>
                )}
              </MobileCard>
            ))}
          </MobileList>

          {/* 💻 MÁY TÍNH — bảng đầy đủ */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="w-8 px-3 py-2"></th>
                  <th className="px-3 py-2">Sản phẩm</th>
                  <th className="px-3 py-2">Nhóm</th>
                  <th className="px-3 py-2 text-center">Loại</th>
                  <th className="px-3 py-2 text-right">Tồn</th>
                  {canSeeCost && (
                    <th className="px-3 py-2 text-right">Giá vốn TB</th>
                  )}
                  <th className="px-3 py-2 text-right">Giá bán</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={canSeeCost ? 7 : 6}
                      className="px-3 py-8 text-center text-gray-500"
                    >
                      Không có hàng tồn ở chi nhánh này
                      {/* 🆕 Chỉ đường sang tab mới thay vì để nhân viên tưởng chưa có mã hàng */}
                      {branchId !== "ALL" && elsewhereRows.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setTab("elsewhere")}
                          className="ml-1 font-semibold text-amber-700 underline"
                        >
                          — xem {elsewhereRows.length} mã shop khác đang có
                        </button>
                      )}
                    </td>
                  </tr>
                )}

                {/* 🐛 key phải nằm trên Fragment — bản cũ để <> trống, React
                    render sai dòng mở rộng khi lọc/tìm kiếm */}
                {pagedRows.map((p) => (
                  <Fragment key={p.id}>
                    <tr
                      className="border-t hover:bg-gray-50 cursor-pointer"
                      onClick={() =>
                        setExpanded(expanded === p.id ? null : p.id)
                      }
                    >
                      <td className="px-3 py-2 text-gray-400">
                        {p.hasImei ? (
                          expanded === p.id ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )
                        ) : null}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{p.name}</div>
                        <div className="text-xs text-gray-500">{p.sku}</div>
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {p.categoryName}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`rounded px-2 py-0.5 text-xs ${
                            p.hasImei
                              ? "bg-blue-100 text-blue-700"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {p.hasImei ? "IMEI" : "Phụ kiện"}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {p.stockCount}
                        {p.isSlowMoving && (
                          <span className="ml-1 text-amber-500" title="Tồn lâu">
                            ⚠
                          </span>
                        )}
                      </td>
                      {canSeeCost && (
                        <td className="px-3 py-2 text-right text-gray-600">
                          {p.avgCost ? formatVND(p.avgCost) : "—"}
                        </td>
                      )}
                      <td className="px-3 py-2 text-right">
                        {formatVND(p.salePrice)}
                      </td>
                    </tr>

                    {/* Dòng mở rộng: danh sách IMEI — mỗi máy 1 tình trạng riêng */}
                    {expanded === p.id && p.hasImei && (
                      <tr className="bg-gray-50">
                        <td colSpan={canSeeCost ? 7 : 6} className="px-6 py-3">
                          <div className="space-y-1">
                            {p.units.map((u) => (
                              <label
                                key={u.id}
                                className="flex items-start gap-3 rounded px-2 py-1.5 hover:bg-white"
                              >
                                {canTransfer && (
                                  <input
                                    type="checkbox"
                                    checked={selectedUnits.includes(u.id)}
                                    onChange={() => toggleUnit(u.id)}
                                    className="mt-0.5 h-4 w-4 shrink-0"
                                  />
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono text-xs font-semibold">
                                      {u.imei}
                                    </span>
                                    <span className="text-xs text-gray-500">
                                      {u.branch.name}
                                    </span>
                                  </div>

                                  {/* TÌNH TRẠNG — server đã tính sẵn conditionLabel */}
                                  <div className="mt-0.5 text-xs text-gray-700">
                                    {u.conditionLabel ||
                                      u.condition?.trim() ||
                                      "Chưa ghi tình trạng"}
                                  </div>

                                  {u.note && (
                                    <div className="mt-0.5 text-xs italic text-gray-400">
                                      Ghi chú: {u.note}
                                    </div>
                                  )}
                                </div>

                                {canSeeCost && (
                                  <span className="shrink-0 text-xs text-gray-600">
                                    Vốn {formatVND(u.costPrice)}
                                  </span>
                                )}
                              </label>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
          <Pager page={safePage} totalPages={totalPages} onChange={setPage} />
        </>
      )}

      {/* ---------- 🆕 TAB: SHOP KHÁC ĐANG CÓ ---------- */}
      {tab === "elsewhere" && branchId !== "ALL" && (
        <>
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên hoặc mã hàng..."
              className="pl-9"
            />
          </div>

          <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3">
            <p className="text-sm font-bold text-amber-900">
              {elsewhereRows.length} mã hàng shop này ĐÃ HẾT, nhưng shop khác vẫn còn
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              Đây là những mã đã có sẵn trong hệ thống —{" "}
              <b>đừng bấm &quot;Tạo mới&quot;</b>, vì sẽ sinh ra mã trùng tên làm tồn kho
              bị chia nhỏ. Cần bán thì điều chuyển sang, hoặc nhập thêm vào đúng mã cũ.
            </p>
          </div>

          <p className="text-xs text-muted-foreground">
            Hiển thị{" "}
            <b className="text-foreground">
              {elsewhereRows.length > 0
                ? `${(elsewhereSafePage - 1) * PAGE_SIZE + 1}–${
                    (elsewhereSafePage - 1) * PAGE_SIZE + pagedElsewhere.length
                  }`
                : "0"}
            </b>{" "}
            trong {elsewhereRows.length} mã · Trang {elsewhereSafePage}/
            {elsewhereTotalPages}
          </p>

          {/* 📱 ĐIỆN THOẠI — thẻ */}
          <MobileList
            empty={
              <div className="rounded-xl border p-8 text-center text-gray-500">
                <p className="text-sm">Shop này có đủ hàng như shop kia 👍</p>
              </div>
            }
          >
            {pagedElsewhere.map((p: any) => (
              <MobileCard
                key={p.id}
                accent="border-l-amber-400"
                title={p.name}
                subtitle={p.sku}
                right={
                  <>
                    <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-sm font-bold text-red-700">
                      0
                    </span>
                    <p className="mt-1 text-xs tabular text-muted-foreground">
                      {formatVND(p.salePrice)}
                    </p>
                  </>
                }
                badges={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      p.hasImei
                        ? "bg-blue-100 text-blue-700"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {p.hasImei ? "IMEI" : "Phụ kiện"}
                  </span>
                }
                meta={
                  <span className="flex flex-wrap gap-x-2 text-emerald-700">
                    {p.others.map((o: any, i: number) => (
                      <span key={i}>
                        📍 {o.branchName}: <b>{o.qty}</b>
                      </span>
                    ))}
                  </span>
                }
              />
            ))}
          </MobileList>

          {/* 💻 MÁY TÍNH */}
          <div className="hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th className="px-3 py-2">Sản phẩm</th>
                  <th className="px-3 py-2">Nhóm</th>
                  <th className="px-3 py-2 text-center">Loại</th>
                  <th className="px-3 py-2 text-right">Shop này</th>
                  <th className="px-3 py-2">Shop khác đang có</th>
                  <th className="px-3 py-2 text-right">Giá bán</th>
                </tr>
              </thead>
              <tbody>
                {elsewhereRows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-gray-500">
                      Không có mã nào — shop này có đủ hàng như shop kia 👍
                    </td>
                  </tr>
                )}
                {pagedElsewhere.map((p: any) => (
                  <tr key={p.id} className="border-t hover:bg-gray-50">
                    <td className="px-3 py-2">
                      <p className="font-medium">{p.name}</p>
                      <p className="font-mono text-[11px] text-gray-400">{p.sku}</p>
                    </td>
                    <td className="px-3 py-2 text-gray-600">{p.categoryName}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px]">
                        {p.hasImei ? "IMEI" : "Phụ kiện"}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                        0
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {p.others.map((o: any, i: number) => (
                        <span key={i} className="mr-2 inline-flex items-center gap-1 text-xs">
                          <MapPin className="h-3 w-3 text-emerald-600" />
                          {o.branchName}:{" "}
                          <b className="text-emerald-700">{o.qty}</b>
                        </span>
                      ))}
                    </td>
                    <td className="px-3 py-2 text-right tabular">
                      {formatVND(p.salePrice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pager
            page={elsewhereSafePage}
            totalPages={elsewhereTotalPages}
            onChange={setPage}
          />

          {canTransfer && (
            <div className="flex justify-end">
              <Button asChild>
                <Link href="/inventory/transfer">
                  <ArrowRightLeft className="mr-1 h-4 w-4" /> Đi tới Chuyển kho
                </Link>
              </Button>
            </div>
          )}
        </>
      )}

      {/* ---------- TAB MÁY TỒN LÂU ---------- */}
      {tab === "slow" && (
        <>
        {/* 📱 ĐIỆN THOẠI — thẻ */}
        <MobileList
          empty={
            <div className="rounded-xl border p-8 text-center text-gray-500">
              <p className="text-sm">Không có máy nào tồn quá 90 ngày — kho khoẻ 👍</p>
            </div>
          }
        >
          {slowMoving
            .filter((u) => branchId === "ALL" || u.branchId === branchId)
            .map((u) => (
              <MobileCard
                key={u.id}
                accent="border-l-amber-500"
                title={u.productName}
                subtitle={u.imei}
                right={
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-800">
                    {u.daysInStock}n
                  </span>
                }
                badges={
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                    {u.branchName}
                  </span>
                }
                meta={
                  <>
                    {u.conditionLabel || u.condition?.trim() || "Chưa ghi tình trạng"}
                    <span className="float-right font-semibold text-primary">
                      {formatVND(u.salePrice)}
                    </span>
                  </>
                }
              />
            ))}
        </MobileList>

        {/* 💻 MÁY TÍNH */}
        <div className="hidden overflow-x-auto rounded-lg border md:block">
          <table className="w-full text-sm">
            <thead className="bg-amber-50 text-left text-amber-900">
              <tr>
                <th className="px-3 py-2">Máy</th>
                <th className="px-3 py-2">IMEI</th>
                <th className="px-3 py-2">Chi nhánh</th>
                <th className="px-3 py-2 text-right">Số ngày tồn</th>
                {canSeeCost && (
                  <th className="px-3 py-2 text-right">Giá vốn</th>
                )}
                <th className="px-3 py-2 text-right">Giá bán</th>
              </tr>
            </thead>
            <tbody>
              {slowMoving.length === 0 && (
                <tr>
                  <td
                    colSpan={canSeeCost ? 6 : 5}
                    className="px-3 py-8 text-center text-gray-500"
                  >
                    Không có máy nào tồn quá 90 ngày — kho đang khoẻ 👍
                  </td>
                </tr>
              )}
              {slowMoving
                .filter((u) => branchId === "ALL" || u.branchId === branchId)
                .map((u) => (
                  <tr key={u.id} className="border-t hover:bg-amber-50/50">
                    <td className="px-3 py-2">
                      <div className="font-medium">{u.productName}</div>
                      {/* Tình trạng — để chủ shop biết máy này xả giá bao nhiêu là hợp lý */}
                      <div className="text-xs text-gray-500">
                        {u.conditionLabel ||
                          u.condition?.trim() ||
                          "Chưa ghi tình trạng"}
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{u.imei}</td>
                    <td className="px-3 py-2 text-gray-600">{u.branchName}</td>
                    <td className="px-3 py-2 text-right font-semibold text-amber-700">
                      {u.daysInStock} ngày
                    </td>
                    {canSeeCost && (
                      <td className="px-3 py-2 text-right text-gray-600">
                        {formatVND(u.costPrice)}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right">
                      {formatVND(u.salePrice)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  )
}

/* ===================== SUB COMPONENTS ===================== */
function Card({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div
      className={`rounded-lg border p-4 ${
        highlight ? "bg-blue-50 border-blue-200" : "bg-white"
      }`}
    >
      <div className="text-xs text-gray-500">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  )
}

/**
 * 🆕 THANH PHÂN TRANG DÙNG CHUNG
 * Markup lấy nguyên từ khối phân trang sẵn có của tab Tồn kho — không đổi
 * một lớp CSS nào, để hai tab nhìn giống hệt nhau.
 */
function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (n: number) => void
}) {
  if (totalPages <= 1) return null

  return (
    <div className="mt-4 flex items-center justify-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={page <= 1}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        <ChevronLeft className="h-4 w-4" /> Trước
      </Button>

      {Array.from(new Set([1, page - 1, page, page + 1, totalPages]))
        .filter((n) => n >= 1 && n <= totalPages)
        .sort((a, b) => a - b)
        .map((n, idx, arr) => (
          <span key={n} className="flex items-center gap-2">
            {idx > 0 && arr[idx - 1] < n - 1 && (
              <span className="text-xs text-muted-foreground">…</span>
            )}
            <button
              onClick={() => onChange(n)}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                n === page
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-secondary"
              }`}
            >
              {n}
            </button>
          </span>
        ))}

      <Button
        size="sm"
        variant="outline"
        disabled={page >= totalPages}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
      >
        Sau <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )
}

function TabBtn({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium transition ${
        active
          ? "border-blue-600 text-blue-600"
          : "border-transparent text-gray-500 hover:text-gray-800"
      }`}
    >
      {icon}
      {label}
    </button>
  )
}