"use client"

import { useState, useMemo, useTransition } from "react"
import { useRouter } from "next/navigation"
import { transferUnits } from "@/actions/inventory"
import { formatVND } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ExportExcelButton } from "@/components/shared/export-excel-button"
import { Input } from "@/components/ui/input"
import {
  Package,
  Warehouse,
  ArrowRightLeft,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Search,
} from "lucide-react"

/* ===================== TYPES ===================== */
type Branch = { id: string; name: string; address: string | null }

type Unit = {
  id: string
  imei: string
  costPrice: number
  qualityGrade: string // ⚠️ giữ cho máy cũ — không còn dùng để hiển thị
  condition?: string | null // 🆕 tình trạng chữ tự do
  conditionLabel?: string // 🆕 nhãn hiển thị (server đã tính sẵn)
  note?: string | null // 🆕 ghi chú riêng máy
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
  qualityGrade: string
  condition?: string | null // 🆕
  conditionLabel?: string // 🆕
  note?: string | null // 🆕
  branchName: string
  branchId: string
  createdAt: Date
  daysInStock: number
}

/** Quy tắc vàng: chữ tự do trước, A/B/C chỉ là dự phòng cho máy cũ */
function showCondition(u: { conditionLabel?: string; condition?: string | null; qualityGrade: string }) {
  return u.conditionLabel || u.condition?.trim() || `Loại ${u.qualityGrade}`
}

/* ===================== COMPONENT ===================== */
export default function InventoryClient({
  inventory,
  branches,
  slowMoving,
  canSeeCost,
  canTransfer,
}: {
  inventory: InventoryRow[]
  branches: Branch[]
  slowMoving: SlowUnit[]
  canSeeCost: boolean
  canTransfer: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [tab, setTab] = useState<"stock" | "slow">("stock")
  const [branchId, setBranchId] = useState<string>("ALL")
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<string | null>(null)

  // Điều chuyển
  const [selectedUnits, setSelectedUnits] = useState<string[]>([])
  const [toBranchId, setToBranchId] = useState<string>("")
  const [note, setNote] = useState("")
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  )

  /* ---------- Lọc tồn kho theo CN đang chọn (tính lại phía client) ---------- */
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()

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
          p.units.some((u) => u.imei.includes(q)) ||
          // 🆕 tìm được cả theo TÌNH TRẠNG — gõ "zin all" ra hết máy zin
          p.units.some((u) => (u.condition ?? "").toLowerCase().includes(q))
      )
  }, [inventory, branchId, query])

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

        <div className="flex items-center gap-2">
          <ExportExcelButton type="inventory" />

          <select
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value)
              setSelectedUnits([])
            }}
            className="h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
          >
            <option value="ALL">Tất cả chi nhánh</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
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
      <div className="flex gap-2 border-b">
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
      </div>

      {/* ---------- TAB TỒN KHO ---------- */}
      {tab === "stock" && (
        <>
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, mã hàng, IMEI hoặc tình trạng máy…"
              className="pl-9"
            />
          </div>

          {/* Thanh điều chuyển — hiện khi có máy được chọn */}
          {canTransfer && selectedUnits.length > 0 && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 space-y-3">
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

          {/* Bảng tồn kho */}
          <div className="overflow-x-auto rounded-lg border">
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
                    </td>
                  </tr>
                )}

                {rows.map((p) => (
                  <>
                    <tr
                      key={p.id}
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
                      <tr key={p.id + "-detail"} className="bg-gray-50">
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

                                  {/* 🆕 TÌNH TRẠNG — nguyên câu người nhập gõ */}
                                  <div className="mt-0.5 text-xs text-gray-700">
                                    {showCondition(u)}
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
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ---------- TAB MÁY TỒN LÂU ---------- */}
      {tab === "slow" && (
        <div className="overflow-x-auto rounded-lg border">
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
                      {/* 🆕 tình trạng — để chủ shop biết máy này xả giá bao nhiêu là hợp lý */}
                      <div className="text-xs text-gray-500">
                        {showCondition(u)}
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