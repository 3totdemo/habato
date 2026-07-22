"use client"

import { useState, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  findOrderForReturn,
  createReturn,
  createExchange,
} from "@/actions/return"
import { findUnitByIMEI, searchProductsInStock } from "@/actions/product"
import { formatVND, formatNumber, parseVND, formatDateTime } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Undo2,
  Search,
  Package,
  ArrowRightLeft,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"

/* ===================== TYPES ===================== */
type Branch = { id: string; name: string; address: string | null }

type ReturnRow = {
  id: string
  code: string
  total: number
  createdAt: Date
  note: string
  refOrderCode: string
  customerName: string
  customerPhone: string
  staffName: string
  branchName: string
  itemCount: number
}

/** Tình trạng máy trả — nhân viên chọn */
const CONDITIONS = [
  { value: "OK", label: "Không vấn đề gì", hint: "Về kho, bán lại như mới" },
  { value: "RESELL", label: "Bán lại (máy lướt)", hint: "Về kho hàng lướt · nhớ ghi lại tình trạng máy" },
  { value: "BROKEN", label: "Máy lỗi", hint: "Về kho hỏng, không bán được" },
]

export default function ReturnClient({
  returns,
  currentBranch,
  branchCount,
}: {
  returns: ReturnRow[]
  currentBranch: Branch
  branchCount: number
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [mode, setMode] = useState<"list" | "new">("list")
  const [msg, setMsg] = useState<any>(null)

  // Bước 1: tra đơn
  const [keyword, setKeyword] = useState("")
  const [order, setOrder] = useState<any>(null)

  // Bước 2: chọn món trả
  const [picked, setPicked] = useState<any>({}) // { orderItemId: {qty, refundPrice, condition} }

  // Bước 3 (tuỳ chọn): máy mới để đổi
  const [isExchange, setIsExchange] = useState(false)
  const [newImei, setNewImei] = useState("")
  const [newItems, setNewItems] = useState<any[]>([])
  const [warrantyMonths, setWarrantyMonths] = useState(12)

  const [reason, setReason] = useState("")
  const [page, setPage] = useState(1)

  // Phân trang 15 dòng/trang cho danh sách phiếu trả (chế độ Lịch sử).
  useEffect(() => {
    setPage(1)
  }, [returns.length])

  const PAGE_SIZE = 15
  const totalPages = Math.max(1, Math.ceil(returns.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedReturns = returns.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  )

  /* ---------- Tra đơn ---------- */
  const handleSearch = () => {
    setMsg(null)
    setOrder(null)
    setPicked({})
    setNewItems([])

    startTransition(async () => {
      const res: any = await findOrderForReturn(keyword)
      if (res.error) {
        setMsg({ type: "err", text: res.error })
      } else {
        setOrder(res.order)
      }
    })
  }

  /* ---------- Tick chọn món ---------- */
  const toggleItem = (it: any) => {
    setPicked((prev: any) => {
      const next = { ...prev }
      if (next[it.orderItemId]) {
        delete next[it.orderItemId]
      } else {
        next[it.orderItemId] = {
          ...it,
          qty: it.hasImei ? 1 : it.maxQty,
          refundPrice: it.soldPrice,
          condition: "OK",
        }
      }
      return next
    })
  }

  const updatePicked = (id: string, field: string, value: any) => {
    setPicked((prev: any) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }))
  }

  /* ---------- Quét máy mới (đổi máy) ---------- */
  const handleScanNew = () => {
    setMsg(null)
    startTransition(async () => {
      const res: any = await findUnitByIMEI(newImei, currentBranch.id)
      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }
      const u = res.unit
      if (newItems.some((i) => i.unitId === u.id)) {
        setMsg({ type: "err", text: "Máy này đã có trong danh sách" })
        return
      }
      setNewItems((prev) => [
        ...prev,
        {
          productId: u.productId,
          unitId: u.id,
          imei: u.imei,
          productName: u.productName,
          qty: 1,
          price: u.salePrice,
          warrantyMonths,
        },
      ])
      setNewImei("")
    })
  }

  /* ---------- Tính tiền ---------- */
  const pickedList: any[] = Object.values(picked)
  const totalRefund = pickedList.reduce(
    (s, i) => s + Number(i.refundPrice || 0) * Number(i.qty || 0),
    0
  )
  const totalNew = newItems.reduce((s, i) => s + i.price * i.qty, 0)
  const balance = totalNew - totalRefund // >0 khách bù · <0 shop hoàn

  /* ---------- Xác nhận ---------- */
  const handleSubmit = () => {
    setMsg(null)

    if (pickedList.length === 0) {
      setMsg({ type: "err", text: "Chưa chọn món nào để trả" })
      return
    }
    if (!reason.trim()) {
      setMsg({ type: "err", text: "Phải ghi lý do trả hàng" })
      return
    }
    if (isExchange && newItems.length === 0) {
      setMsg({ type: "err", text: "Chưa quét máy mới để đổi" })
      return
    }

    const returnItems = pickedList.map((i) => ({
      productId: i.productId,
      unitId: i.unitId,
      qty: Number(i.qty),
      refundPrice: Number(i.refundPrice),
      soldPrice: Number(i.soldPrice),
      condition: i.condition,
      productName: i.productName,
    }))

    startTransition(async () => {
      const res: any = isExchange
        ? await createExchange({
            refOrderId: order.id,
            branchId: currentBranch.id,
            returnItems,
            newItems: newItems.map((i) => ({
              productId: i.productId,
              unitId: i.unitId,
              qty: i.qty,
              price: i.price,
              warrantyMonths: i.warrantyMonths,
              productName: i.productName,
            })),
            reason: reason.trim(),
          })
        : await createReturn({
            refOrderId: order.id,
            branchId: currentBranch.id,
            items: returnItems,
            reason: reason.trim(),
          })

      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }

      const summary = isExchange
        ? `Đổi máy xong · Phiếu trả ${res.returnCode} · Đơn mới ${res.saleCode} · ${
            res.balance >= 0
              ? "Thu thêm của khách " + formatVND(res.balance)
              : "Hoàn lại khách " + formatVND(Math.abs(res.balance))
          }`
        : `Đã tạo phiếu trả ${res.returnCode} · Hoàn khách ${formatVND(
            res.totalRefund
          )}`

      setMsg({ type: "ok", text: summary })
      setOrder(null)
      setPicked({})
      setNewItems([])
      setReason("")
      setIsExchange(false)
      setKeyword("")
      router.refresh()
    })
  }

  /* ===================== RENDER ===================== */
  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Undo2 className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold">Trả hàng &amp; Đổi máy</h1>
            <p className="text-sm text-gray-500">
              Máy trả sẽ về kho:{" "}
              <span className="font-medium text-gray-800">
                {currentBranch.name}
              </span>
              {branchCount > 1 && " (đổi chi nhánh ở thanh bên trái)"}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button
            variant={mode === "new" ? "default" : "outline"}
            onClick={() => setMode("new")}
          >
            Tạo phiếu trả
          </Button>
          <Button
            variant={mode === "list" ? "default" : "outline"}
            onClick={() => setMode("list")}
          >
            Lịch sử ({returns.length})
          </Button>
        </div>
      </div>

      {msg && (
        <div
          className={`flex items-start gap-2 rounded-md border px-4 py-3 text-sm ${
            msg.type === "ok"
              ? "border-green-200 bg-green-50 text-green-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {msg.type === "ok" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {/* ================= TẠO PHIẾU TRẢ ================= */}
      {mode === "new" && (
        <div className="space-y-5">
          {/* Bước 1 — tra đơn */}
          <div className="rounded-lg border p-4">
            <div className="mb-2 text-sm font-semibold text-gray-700">
              Bước 1 · Tra đơn gốc
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1 max-w-lg">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <Input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                  placeholder="Quét IMEI hoặc nhập mã đơn (HD-...)"
                  className="pl-9"
                />
              </div>
              <Button onClick={handleSearch} disabled={isPending}>
                {isPending ? "Đang tra…" : "Tra đơn"}
              </Button>
            </div>
          </div>

          {/* Bước 2 — chọn món */}
          {order && (
            <div className="rounded-lg border p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                <div>
                  <div className="font-mono font-semibold">{order.code}</div>
                  <div className="text-xs text-gray-500">
                    {formatDateTime(order.createdAt)} · {order.branchName} ·{" "}
                    {order.staffName}
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-medium">{order.customerName}</div>
                  <div className="text-xs text-gray-500">
                    {order.customerPhone || "—"}
                  </div>
                </div>
              </div>

              <div className="text-sm font-semibold text-gray-700">
                Bước 2 · Chọn món khách trả
              </div>

              <div className="space-y-2">
                {order.items.map((it: any) => {
                  const sel = picked[it.orderItemId]
                  return (
                    <div
                      key={it.orderItemId}
                      className={`rounded-md border p-3 ${
                        !it.canReturn
                          ? "bg-gray-50 opacity-60"
                          : sel
                          ? "border-blue-300 bg-blue-50"
                          : "bg-white"
                      }`}
                    >
                      <label className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          disabled={!it.canReturn}
                          checked={!!sel}
                          onChange={() => toggleItem(it)}
                          className="mt-1 h-4 w-4"
                        />
                        <div className="flex-1">
                          <div className="font-medium">{it.productName}</div>
                          <div className="text-xs text-gray-500">
                            {it.hasImei ? (
                              <span className="font-mono">{it.imei}</span>
                            ) : (
                              <span>
                                {it.sku} · đã mua {it.qty} · còn trả được{" "}
                                {it.maxQty}
                              </span>
                            )}
                            {" · Giá bán "}
                            {formatVND(it.soldPrice)}
                          </div>
                          {!it.canReturn && (
                            <div className="mt-1 text-xs font-medium text-red-600">
                              {it.reason}
                            </div>
                          )}
                        </div>
                      </label>

                      {/* Chi tiết khi đã tick */}
                      {sel && (
                        <div className="mt-3 grid gap-3 border-t pt-3 md:grid-cols-3">
                          {!it.hasImei && (
                            <div>
                              <label className="text-xs text-gray-600">
                                Số lượng trả (tối đa {it.maxQty})
                              </label>
                              <Input
                                type="number"
                                min={1}
                                max={it.maxQty}
                                value={sel.qty}
                                onChange={(e) =>
                                  updatePicked(
                                    it.orderItemId,
                                    "qty",
                                    Math.min(
                                      Math.max(1, Number(e.target.value) || 1),
                                      it.maxQty
                                    )
                                  )
                                }
                                className="mt-1"
                              />
                            </div>
                          )}

                          <div>
                            <label className="text-xs text-gray-600">
                              Tiền hoàn / món (tối đa{" "}
                              {formatNumber(it.soldPrice)})
                            </label>
                            <Input
                              value={formatNumber(sel.refundPrice)}
                              onChange={(e) => {
                                const v = Math.min(
                                  parseVND(e.target.value),
                                  it.soldPrice
                                )
                                updatePicked(it.orderItemId, "refundPrice", v)
                              }}
                              className="mt-1"
                            />
                            {sel.refundPrice < it.soldPrice && (
                              <p className="mt-1 text-xs text-amber-700">
                                Trừ phí{" "}
                                {formatVND(it.soldPrice - sel.refundPrice)}
                              </p>
                            )}
                          </div>

                          <div>
                            <label className="text-xs text-gray-600">
                              Tình trạng máy
                            </label>
                            <select
                              value={sel.condition}
                              onChange={(e) =>
                                updatePicked(
                                  it.orderItemId,
                                  "condition",
                                  e.target.value
                                )
                              }
                              className="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-2 text-sm"
                            >
                              {CONDITIONS.map((c) => (
                                <option key={c.value} value={c.value}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <p className="mt-1 text-xs text-gray-500">
                              {
                                CONDITIONS.find((c) => c.value === sel.condition)
                                  ?.hint
                              }
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Bước 3 — đổi máy (tuỳ chọn) */}
              <div className="rounded-md border border-dashed p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={isExchange}
                    onChange={(e) => {
                      setIsExchange(e.target.checked)
                      if (!e.target.checked) setNewItems([])
                    }}
                    className="h-4 w-4"
                  />
                  <ArrowRightLeft className="h-4 w-4 text-blue-600" />
                  Khách đổi sang máy khác
                </label>

                {isExchange && (
                  <div className="mt-3 space-y-3">
                    <div className="flex flex-wrap gap-2">
                      <Input
                        value={newImei}
                        onChange={(e) => setNewImei(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleScanNew()}
                        placeholder="Quét IMEI máy mới…"
                        className="max-w-xs"
                      />
                      <select
                        value={warrantyMonths}
                        onChange={(e) =>
                          setWarrantyMonths(Number(e.target.value))
                        }
                        className="h-10 rounded-md border border-gray-300 bg-white px-2 text-sm"
                      >
                        {[3, 6, 12, 18, 24].map((m) => (
                          <option key={m} value={m}>
                            BH {m} tháng
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="outline"
                        onClick={handleScanNew}
                        disabled={isPending}
                      >
                        <Package className="mr-1 h-4 w-4" /> Thêm máy mới
                      </Button>
                    </div>

                    {newItems.map((n, idx) => (
                      <div
                        key={n.unitId}
                        className="flex items-center gap-3 rounded-md border bg-green-50 p-2 text-sm"
                      >
                        <div className="flex-1">
                          <div className="font-medium">{n.productName}</div>
                          <div className="font-mono text-xs text-gray-500">
                            {n.imei} · BH {n.warrantyMonths} tháng
                          </div>
                        </div>
                        <Input
                          value={formatNumber(n.price)}
                          onChange={(e) => {
                            const v = parseVND(e.target.value)
                            setNewItems((prev) =>
                              prev.map((x, i) =>
                                i === idx ? { ...x, price: v } : x
                              )
                            )
                          }}
                          className="w-40"
                        />
                        <button
                          onClick={() =>
                            setNewItems((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Lý do */}
              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Lý do trả hàng (bắt buộc)
                </label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="VD: Máy lỗi cảm ứng, khách đổi sang bản 256GB…"
                  className="mt-1"
                />
              </div>

              {/* Tổng kết tiền */}
              <div className="rounded-md bg-gray-50 p-4 text-sm">
                <div className="flex justify-between">
                  <span>Tiền hoàn máy cũ</span>
                  <span className="font-semibold">
                    {formatVND(totalRefund)}
                  </span>
                </div>

                {isExchange && (
                  <>
                    <div className="mt-1 flex justify-between">
                      <span>Tiền máy mới</span>
                      <span className="font-semibold">
                        {formatVND(totalNew)}
                      </span>
                    </div>
                    <div className="mt-2 flex justify-between border-t pt-2 text-base">
                      <span className="font-semibold">
                        {balance >= 0 ? "Khách bù thêm" : "Shop hoàn lại khách"}
                      </span>
                      <span
                        className={`font-bold ${
                          balance >= 0 ? "text-blue-700" : "text-green-700"
                        }`}
                      >
                        {formatVND(Math.abs(balance))}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <Button
                onClick={handleSubmit}
                disabled={isPending}
                size="lg"
                className="w-full"
              >
                {isPending
                  ? "Đang xử lý…"
                  : isExchange
                  ? "Xác nhận ĐỔI MÁY"
                  : "Xác nhận TRẢ HÀNG"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ================= LỊCH SỬ ================= */}
      {mode === "list" && (
        <>
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2">Mã phiếu</th>
                <th className="px-3 py-2">Đơn gốc</th>
                <th className="px-3 py-2">Khách</th>
                <th className="px-3 py-2">Chi nhánh</th>
                <th className="px-3 py-2 text-center">Số món</th>
                <th className="px-3 py-2 text-right">Tiền hoàn</th>
                <th className="px-3 py-2">Ngày</th>
              </tr>
            </thead>
            <tbody>
              {returns.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="px-3 py-10 text-center text-gray-500"
                  >
                    <Undo2 className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Chưa có phiếu trả hàng nào
                  </td>
                </tr>
              )}
              {pagedReturns.map((r) => (
                <tr key={r.id} className="border-t hover:bg-gray-50">
                  <td className="px-3 py-2 font-mono text-xs font-semibold">
                    {r.code}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-500">
                    {r.refOrderCode}
                  </td>
                  <td className="px-3 py-2">
                    {r.customerName}
                    <div className="text-xs text-gray-500">
                      {r.customerPhone}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-gray-600">{r.branchName}</td>
                  <td className="px-3 py-2 text-center">{r.itemCount}</td>
                  <td className="px-3 py-2 text-right font-semibold text-red-600">
                    -{formatVND(r.total)}
                  </td>
                  <td className="px-3 py-2 text-xs text-gray-500">
                    {formatDateTime(r.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage(Math.max(1, safePage - 1))}
            >
              <ChevronLeft className="h-4 w-4" /> Trước
            </Button>

            {Array.from(new Set([1, safePage - 1, safePage, safePage + 1, totalPages]))
              .filter((n) => n >= 1 && n <= totalPages)
              .sort((a, b) => a - b)
              .map((n, idx, arr) => (
                <span key={n} className="flex items-center gap-2">
                  {idx > 0 && arr[idx - 1] < n - 1 && (
                    <span className="text-xs text-muted-foreground">…</span>
                  )}
                  <button
                    onClick={() => setPage(n)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                      n === safePage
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
              disabled={safePage >= totalPages}
              onClick={() => setPage(Math.min(totalPages, safePage + 1))}
            >
              Sau <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}
        </>
      )}
    </div>
  )
}