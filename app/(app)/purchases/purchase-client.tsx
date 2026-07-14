"use client"

import { useState, useTransition, useMemo, useEffect } from "react"
import { useRouter } from "next/navigation"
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
} from "lucide-react"
/* ====== 1 máy trong bảng nhập ====== */
type UnitRow = {
  imei: string
  condition: string // CHỮ TỰ DO — được để trống
  cost: string // giá vốn riêng — trống = lấy giá mặc định
  note: string
}

const emptyUnit = (): UnitRow => ({ imei: "", condition: "", cost: "", note: "" })

export default function PurchaseClient({
  purchases,
  suppliers,
  products,
  currentBranch,
  canSeeDebt,
}: {
  purchases: any[]
  suppliers: any[]
  products: any[]
  currentBranch: any
  canSeeDebt: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [tab, setTab] = useState<"list" | "new">("list")
  const [msg, setMsg] = useState<any>(null)

  // Danh sách có thể được bổ sung tại chỗ (tạo mới model / NCC)
  const [productList, setProductList] = useState<any[]>(products)
  const [supplierList, setSupplierList] = useState<any[]>(suppliers)

  // ===== Phiếu nhập =====
  const [supplierId, setSupplierId] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [paidAmount, setPaidAmount] = useState("0")
  const [payMethod, setPayMethod] = useState("CASH")
  const [note, setNote] = useState("")
  const [items, setItems] = useState<any[]>([])

  // ===== Dòng đang soạn =====
  const [pickProductId, setPickProductId] = useState("")
  const [pickCost, setPickCost] = useState("") // giá vốn MẶC ĐỊNH
  const [pickQty, setPickQty] = useState("1") // phụ kiện
  const [unitRows, setUnitRows] = useState<UnitRow[]>([emptyUnit()])
  const [pasteBox, setPasteBox] = useState("")
  const [showPaste, setShowPaste] = useState(false)

  // ===== Modal tạo mới =====
  const [showNewProduct, setShowNewProduct] = useState(false)
  const [showNewSupplier, setShowNewSupplier] = useState(false)

  const pickedProduct = productList.find((p) => p.id === pickProductId)
  const selectedSupplier = supplierList.find((s) => s.id === supplierId)

  /* ---------- Tiền ---------- */
  const totalAmount = useMemo(
    () => items.reduce((s, i) => s + (i.lineTotal ?? i.costPrice * i.qty), 0),
    [items]
  )
  const paid = parseVND(paidAmount)
  const debt = totalAmount - paid
  const isNoSupplier = !supplierId

  /* ---------- Chọn NCC → gợi ý hạn trả ---------- */
  const handleSupplierChange = (id: string) => {
    setSupplierId(id)
    const s = supplierList.find((x) => x.id === id)
    if (s?.paymentTermDays) {
      const d = new Date()
      d.setDate(d.getDate() + s.paymentTermDays)
      setDueDate(d.toISOString().slice(0, 10))
    } else {
      setDueDate("")
    }
    if (!id) setPaidAmount(String(totalAmount))
  }

  /* ---------- Reset dòng soạn khi đổi sản phẩm ---------- */
  const handlePickProduct = (id: string) => {
    setPickProductId(id)
    setPickCost("")
    setPickQty("1")
    setUnitRows([emptyUnit()])
    setPasteBox("")
    setShowPaste(false)
    setMsg(null)
  }

  /* ---------- Dán nhiều IMEI ---------- */
  const applyPaste = () => {
    const list = pasteBox
      .split(/[\s,;\n\t]+/)
      .map((i) => i.replace(/\D/g, ""))
      .filter((i) => i.length === 15)

    if (list.length === 0) {
      setMsg({ type: "err", text: "Không tìm thấy IMEI hợp lệ (15 chữ số) trong ô dán" })
      return
    }
    const seen = new Set<string>()
    const rows: UnitRow[] = []
    for (const imei of list) {
      if (seen.has(imei)) continue
      seen.add(imei)
      rows.push({ ...emptyUnit(), imei })
    }
    setUnitRows(rows)
    setPasteBox("")
    setShowPaste(false)
    setMsg({ type: "ok", text: `Đã tạo ${rows.length} dòng máy. Giờ điền tình trạng từng máy.` })
  }

  /* ---------- Chỉnh 1 ô trong bảng máy ---------- */
  const setUnit = (idx: number, key: keyof UnitRow, val: string) => {
    setUnitRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: val } : r)))
  }

  /* ---------- Áp dụng dòng 1 cho tất cả ---------- */
  const applyFirstToAll = () => {
    if (unitRows.length < 2) return
    const f = unitRows[0]
    setUnitRows((prev) =>
      prev.map((r, i) =>
        i === 0 ? r : { ...r, condition: f.condition, cost: f.cost, note: f.note }
      )
    )
    setMsg({ type: "ok", text: "Đã áp dụng tình trạng · giá vốn · ghi chú của dòng 1 cho tất cả máy" })
  }

  /* ---------- Thêm dòng hàng vào phiếu ---------- */
  const addItem = () => {
    setMsg(null)
    if (!pickedProduct) {
      setMsg({ type: "err", text: "Chưa chọn sản phẩm" })
      return
    }
    const defCost = parseVND(pickCost)

    /* ===== Hàng IMEI ===== */
    if (pickedProduct.hasImei) {
      const seen = new Set<string>()
      const units: any[] = []

      for (const r of unitRows) {
        const imei = r.imei.replace(/\D/g, "")
        if (imei.length !== 15) continue
        if (seen.has(imei)) {
          setMsg({ type: "err", text: `IMEI ${imei} bị lặp lại` })
          return
        }
        seen.add(imei)

        const c = parseVND(r.cost)
        const finalCost = c > 0 ? c : defCost
        if (finalCost <= 0) {
          setMsg({
            type: "err",
            text: `Máy ${imei} chưa có giá vốn — điền "Giá vốn mặc định" hoặc giá riêng cho máy này`,
          })
          return
        }

        units.push({
          imei,
          condition: r.condition.trim() || null, // ✅ để trống được
          costPrice: finalCost,
          note: r.note.trim() || null, // ✅ để trống được
        })
      }

      if (units.length === 0) {
        setMsg({ type: "err", text: "Chưa có IMEI hợp lệ nào (phải đủ 15 chữ số)" })
        return
      }

      const lineTotal = units.reduce((s, u) => s + u.costPrice, 0)

      setItems((prev) => [
        ...prev,
        {
          productId: pickedProduct.id,
          productName: pickedProduct.name,
          sku: pickedProduct.sku,
          hasImei: true,
          costPrice: Math.round(lineTotal / units.length),
          qty: units.length,
          units,
          lineTotal,
        },
      ])
    } else {
      /* ===== Phụ kiện ===== */
      const qty = Number(pickQty) || 0
      if (defCost <= 0) {
        setMsg({ type: "err", text: "Giá vốn phải lớn hơn 0" })
        return
      }
      if (qty <= 0) {
        setMsg({ type: "err", text: "Số lượng phải lớn hơn 0" })
        return
      }
      setItems((prev) => [
        ...prev,
        {
          productId: pickedProduct.id,
          productName: pickedProduct.name,
          sku: pickedProduct.sku,
          hasImei: false,
          costPrice: defCost,
          qty,
          units: [],
          lineTotal: defCost * qty,
        },
      ])
    }

    handlePickProduct("")
  }

  /* ---------- Lưu phiếu ---------- */
  const handleSubmit = () => {
    setMsg(null)
    if (items.length === 0) {
      setMsg({ type: "err", text: "Chưa có món nào để nhập" })
      return
    }
    if (paid > totalAmount) {
      setMsg({ type: "err", text: "Trả trước không được lớn hơn tổng tiền" })
      return
    }
    if (isNoSupplier && paid !== totalAmount) {
      setMsg({
        type: "err",
        text: "Hàng lẻ (không có NCC) phải thanh toán đủ — không thể ghi nợ",
      })
      return
    }

    startTransition(async () => {
      const res: any = await createPurchase({
        supplierId: supplierId || null,
        branchId: currentBranch.id,
        dueDate: dueDate || null,
        paidAmount: paid,
        paymentMethod: payMethod as any,
        note: note.trim() || undefined,
        items: items.map((i) => ({
          productId: i.productId,
          productName: i.productName,
          hasImei: i.hasImei,
          costPrice: i.costPrice,
          qty: i.qty,
          units: i.units,
        })),
      })

      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }

      setMsg({
        type: "ok",
        text: `Đã nhập phiếu ${res.purchaseCode} · ${res.unitCount} máy · Tổng ${formatVND(
          res.totalAmount
        )} · Đã trả ${formatVND(res.paidAmount)}${
          res.debt > 0 ? ` · CÒN NỢ ${formatVND(res.debt)}` : " · Đã trả đủ"
        }`,
      })

      setItems([])
      setSupplierId("")
      setDueDate("")
      setPaidAmount("0")
      setNote("")
      handlePickProduct("")
      setTab("list")
      router.refresh()
    })
  }

  const validImeiCount = unitRows.filter((r) => r.imei.replace(/\D/g, "").length === 15).length

  /* ===================== RENDER ===================== */
  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <PackagePlus className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold">Nhập hàng</h1>
            <p className="text-sm text-gray-500">
              Hàng vào kho:{" "}
              <span className="font-medium text-gray-800">{currentBranch.name}</span> · mỗi
              máy một tình trạng riêng
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant={tab === "new" ? "default" : "outline"} onClick={() => setTab("new")}>
            Tạo phiếu nhập
          </Button>
          <Link
            href="/purchases/tra-hang"
            className="inline-flex h-10 items-center gap-1.5 rounded-md border border-orange-300 bg-orange-50 px-3 text-sm font-semibold text-orange-800 hover:bg-orange-100"
            >
             <Undo2 className="h-4 w-4" />
             Trả hàng NCC
          </Link>
          <Button variant={tab === "list" ? "default" : "outline"} onClick={() => setTab("list")}>
            Lịch sử ({purchases.length})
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
          <button onClick={() => setMsg(null)} className="ml-auto opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ================= TẠO PHIẾU NHẬP ================= */}
      {tab === "new" && (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* ---------------- CỘT TRÁI ---------------- */}
          <div className="space-y-4 lg:col-span-2">
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">
                Bước 1 · Chọn sản phẩm
              </div>

              <div>
                <label className="text-xs text-gray-600">Sản phẩm / Model</label>
                <div className="mt-1 flex gap-2">
                  <select
                    value={pickProductId}
                    onChange={(e) => handlePickProduct(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-gray-300 bg-white px-3 text-sm"
                  >
                    <option value="">— Chọn sản phẩm —</option>
                    {productList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku}) {p.hasImei ? "· máy" : "· phụ kiện"}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowNewProduct(true)}
                    className="shrink-0"
                  >
                    <Plus className="mr-1 h-4 w-4" /> Tạo mới
                  </Button>
                </div>
              </div>

              {pickedProduct && (
                <>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <label className="text-xs text-gray-600">
                        Giá vốn mặc định / máy
                        {pickedProduct.hasImei && (
                          <span className="text-gray-400"> (máy nào có giá riêng thì ghi đè)</span>
                        )}
                      </label>
                      <Input
                        value={formatNumber(parseVND(pickCost))}
                        onChange={(e) => setPickCost(e.target.value)}
                        placeholder="0"
                        className="mt-1"
                      />
                    </div>

                    {!pickedProduct.hasImei && (
                      <div>
                        <label className="text-xs text-gray-600">Số lượng</label>
                        <Input
                          type="number"
                          min={1}
                          value={pickQty}
                          onChange={(e) => setPickQty(e.target.value)}
                          className="mt-1"
                        />
                      </div>
                    )}
                  </div>

                  {/* ===== BẢNG MÁY — mỗi IMEI 1 dòng ===== */}
                  {pickedProduct.hasImei && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-sm font-semibold text-gray-700">
                          <Smartphone className="h-4 w-4 text-blue-600" />
                          Danh sách máy ({validImeiCount} IMEI hợp lệ)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowPaste((v) => !v)}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50"
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" /> Dán nhiều IMEI
                          </button>
                          <button
                            type="button"
                            onClick={applyFirstToAll}
                            disabled={unitRows.length < 2}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50 disabled:opacity-40"
                          >
                            <Copy className="h-3.5 w-3.5" /> Áp dụng dòng 1 cho tất cả
                          </button>
                          <button
                            type="button"
                            onClick={() => setUnitRows((p) => [...p, emptyUnit()])}
                            className="inline-flex items-center gap-1 rounded border px-2 py-1 text-xs hover:bg-gray-50"
                          >
                            <Plus className="h-3.5 w-3.5" /> Thêm 1 máy
                          </button>
                        </div>
                      </div>

                      {showPaste && (
                        <div className="rounded-md border bg-gray-50 p-3">
                          <textarea
                            value={pasteBox}
                            onChange={(e) => setPasteBox(e.target.value)}
                            rows={4}
                            placeholder={"Dán IMEI từ Excel — mỗi IMEI 1 dòng\n354569110123456\n354569110123457"}
                            className="w-full rounded-md border border-gray-300 p-2 font-mono text-xs"
                          />
                          <div className="mt-2 flex gap-2">
                            <Button size="sm" onClick={applyPaste}>
                              Tạo bảng từ IMEI đã dán
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setShowPaste(false)}>
                              Huỷ
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="overflow-x-auto rounded-md border">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 text-left text-xs text-gray-600">
                            <tr>
                              <th className="w-8 px-2 py-2">#</th>
                              <th className="px-2 py-2">IMEI *</th>
                              <th className="px-2 py-2">
                                Tình trạng máy{" "}
                                <span className="font-normal text-gray-400">(gõ tự do)</span>
                              </th>
                              <th className="px-2 py-2">Giá vốn riêng</th>
                              <th className="px-2 py-2">Ghi chú</th>
                              <th className="w-8 px-2 py-2"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {unitRows.map((r, idx) => {
                              const ok = r.imei.replace(/\D/g, "").length === 15
                              return (
                                <tr key={idx} className="border-t align-top">
                                  <td className="px-2 py-1.5 text-xs text-gray-400">{idx + 1}</td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.imei}
                                      onChange={(e) => setUnit(idx, "imei", e.target.value)}
                                      placeholder="15 chữ số"
                                      className={`h-9 w-40 rounded-md border px-2 font-mono text-xs ${
                                        r.imei && !ok ? "border-red-300 bg-red-50" : "border-gray-300"
                                      }`}
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.condition}
                                      onChange={(e) => setUnit(idx, "condition", e.target.value)}
                                      placeholder="VD: Máy đẹp 99%, zin all, còn BH 3 tháng"
                                      className="h-9 w-full min-w-[240px] rounded-md border border-gray-300 px-2 text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.cost ? formatNumber(parseVND(r.cost)) : ""}
                                      onChange={(e) => setUnit(idx, "cost", e.target.value)}
                                      placeholder="theo mặc định"
                                      className="h-9 w-28 rounded-md border border-gray-300 px-2 text-right text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <input
                                      value={r.note}
                                      onChange={(e) => setUnit(idx, "note", e.target.value)}
                                      placeholder="—"
                                      className="h-9 w-32 rounded-md border border-gray-300 px-2 text-xs"
                                    />
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnitRows((p) =>
                                          p.length === 1
                                            ? [emptyUnit()]
                                            : p.filter((_, i) => i !== idx)
                                        )
                                      }
                                      className="text-red-500 hover:text-red-700"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>

                      <p className="text-xs text-gray-500">
                        Chỉ IMEI là bắt buộc. Tình trạng · giá vốn riêng · ghi chú — để trống thoải mái.
                      </p>
                    </div>
                  )}

                  <Button onClick={addItem} variant="outline" className="w-full">
                    <Plus className="mr-1 h-4 w-4" /> Thêm vào phiếu
                  </Button>
                </>
              )}
            </div>

            {/* ===== Hàng đã thêm ===== */}
            {items.length > 0 && (
              <div className="rounded-lg border">
                <div className="border-b bg-gray-50 px-4 py-2 text-sm font-semibold">
                  Hàng trong phiếu ({items.length} dòng ·{" "}
                  {items.reduce((s, i) => s + i.qty, 0)} món)
                </div>

                <div className="divide-y">
                  {items.map((it, idx) => (
                    <div key={idx} className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium">{it.productName}</div>
                          <div className="text-xs text-gray-500">
                            {it.sku} · SL {it.qty} · TB {formatVND(it.costPrice)}/cái
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-semibold">{formatVND(it.lineTotal)}</span>
                          <button
                            onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
                            className="text-red-500 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      {it.hasImei && (
                        <div className="mt-2 space-y-1">
                          {it.units.map((u: any) => (
                            <div
                              key={u.imei}
                              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded bg-gray-50 px-2 py-1 text-xs"
                            >
                              <span className="font-mono font-semibold">{u.imei}</span>
                              <span className="text-gray-400">·</span>
                              <span className={u.condition ? "text-gray-800" : "text-gray-400"}>
                                {u.condition || "chưa ghi tình trạng"}
                              </span>
                              <span className="ml-auto font-semibold text-gray-700">
                                {formatVND(u.costPrice)}
                              </span>
                              {u.note && (
                                <span className="w-full text-gray-500">Ghi chú: {u.note}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ---------------- CỘT PHẢI ---------------- */}
          <div className="space-y-4">
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">Bước 2 · Nhà cung cấp</div>

              <div>
                <label className="text-xs text-gray-600">Nhà cung cấp</label>
                <div className="mt-1 flex gap-2">
                  <select
                    value={supplierId}
                    onChange={(e) => handleSupplierChange(e.target.value)}
                    className="h-10 flex-1 rounded-md border border-gray-300 bg-white px-3 text-sm"
                  >
                    <option value="">— Hàng lẻ (không có NCC) —</option>
                    {supplierList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {s.paymentTermDays ? ` · kỳ hạn ${s.paymentTermDays} ngày` : ""}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowNewSupplier(true)}
                    className="shrink-0 px-3"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
                {isNoSupplier && (
                  <p className="mt-1 text-xs text-amber-700">
                    Hàng lẻ phải thanh toán đủ — không ghi nợ được
                  </p>
                )}
              </div>

              {!isNoSupplier && (
                <div>
                  <label className="text-xs text-gray-600">
                    Hạn trả nợ
                    {selectedSupplier?.paymentTermDays && (
                      <> (gợi ý {selectedSupplier.paymentTermDays} ngày)</>
                    )}
                  </label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1"
                  />
                </div>
              )}

              <div>
                <label className="text-xs text-gray-600">Ghi chú phiếu</label>
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Lô hàng tháng 7"
                  className="mt-1"
                />
              </div>
            </div>

            {/* Thanh toán */}
            <div className="rounded-lg border p-4 space-y-3">
              <div className="text-sm font-semibold text-gray-700">Bước 3 · Thanh toán</div>

              <div className="flex justify-between text-sm">
                <span className="text-gray-600">Tổng tiền hàng</span>
                <span className="font-bold">{formatVND(totalAmount)}</span>
              </div>

              <div>
                <label className="text-xs text-gray-600">Trả trước</label>
                <Input
                  value={formatNumber(paid)}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="mt-1"
                />
                <div className="mt-1 flex gap-1">
                  <button
                    onClick={() => setPaidAmount("0")}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Nợ hết
                  </button>
                  <button
                    onClick={() => setPaidAmount(String(totalAmount))}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Trả đủ
                  </button>
                  <button
                    onClick={() => setPaidAmount(String(Math.round(totalAmount / 2)))}
                    className="rounded border px-2 py-0.5 text-xs hover:bg-gray-50"
                  >
                    Trả 50%
                  </button>
                </div>
              </div>

              {paid > 0 && (
                <div>
                  <label className="text-xs text-gray-600">Hình thức</label>
                  <div className="mt-1 flex gap-1">
                    {[
                      { v: "CASH", l: "Tiền mặt" },
                      { v: "TRANSFER", l: "CK" },
                      { v: "CARD", l: "Thẻ" },
                    ].map((m) => (
                      <button
                        key={m.v}
                        onClick={() => setPayMethod(m.v)}
                        className={`flex-1 rounded-md border px-2 py-1.5 text-xs ${
                          payMethod === m.v
                            ? "border-blue-500 bg-blue-50 font-semibold text-blue-700"
                            : "border-gray-300"
                        }`}
                      >
                        {m.l}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={`flex justify-between rounded-md p-3 ${
                  debt > 0 ? "bg-red-50" : "bg-green-50"
                }`}
              >
                <span className="font-semibold">{debt > 0 ? "CÒN NỢ NCC" : "Đã trả đủ"}</span>
                <span className={`font-bold ${debt > 0 ? "text-red-600" : "text-green-700"}`}>
                  {formatVND(debt)}
                </span>
              </div>

              <Button
                onClick={handleSubmit}
                disabled={isPending || items.length === 0}
                size="lg"
                className="w-full"
              >
                {isPending ? "Đang lưu…" : "Xác nhận nhập hàng"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ================= LỊCH SỬ ================= */}
      {tab === "list" && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600">
              <tr>
                <th className="px-3 py-2">Mã phiếu</th>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Nhà cung cấp</th>
                <th className="px-3 py-2 text-center">Máy</th>
                <th className="px-3 py-2 text-right">Tổng tiền</th>
                {canSeeDebt && (
                  <>
                    <th className="px-3 py-2 text-right">Đã trả</th>
                    <th className="px-3 py-2 text-right">Còn nợ</th>
                    <th className="px-3 py-2">Hạn trả</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {purchases.length === 0 && (
                <tr>
                  <td
                    colSpan={canSeeDebt ? 8 : 5}
                    className="px-3 py-10 text-center text-gray-500"
                  >
                    <PackagePlus className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Chưa có phiếu nhập nào
                  </td>
                </tr>
              )}

              {purchases.map((p) => (
                <tr
                  key={p.id}
                  className={`border-t hover:bg-gray-50 ${p.isOverdue ? "bg-red-50/40" : ""}`}
                >
                  <td className="px-3 py-2 font-mono text-xs font-semibold">{p.code}</td>
                  <td className="px-3 py-2 text-xs text-gray-500">{formatDate(p.createdAt)}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-1">
                      {p.supplierId && <Truck className="h-3 w-3 text-gray-400" />}
                      {p.supplierName}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">{p.unitCount ?? p.itemCount}</td>
                  <td className="px-3 py-2 text-right font-semibold">
                    {formatVND(p.totalAmount)}
                  </td>

                  {canSeeDebt && (
                    <>
                      <td className="px-3 py-2 text-right text-green-700">
                        {formatVND(p.paidAmount)}
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-bold ${
                          p.debt > 0 ? "text-red-600" : "text-gray-400"
                        }`}
                      >
                        {p.debt > 0 ? formatVND(p.debt) : "Đã trả đủ"}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {p.dueDate ? (
                          <span
                            className={
                              p.isOverdue
                                ? "font-bold text-red-600"
                                : p.isDueSoon
                                ? "font-semibold text-amber-700"
                                : "text-gray-500"
                            }
                          >
                            {formatDate(p.dueDate)}
                            {p.isOverdue && (
                              <span className="ml-1 inline-flex items-center gap-0.5">
                                <AlertTriangle className="h-3 w-3" /> quá {Math.abs(p.daysLeft)}{" "}
                                ngày
                              </span>
                            )}
                            {p.isDueSoon && (
                              <span className="ml-1 inline-flex items-center gap-0.5">
                                <Clock className="h-3 w-3" /> còn {p.daysLeft} ngày
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ================= MODAL: TẠO SẢN PHẨM MỚI ================= */}
      {showNewProduct && (
        <NewProductModal
          onClose={() => setShowNewProduct(false)}
          onCreated={(p) => {
            setProductList((prev) => [...prev, p].sort((a, b) => a.name.localeCompare(b.name)))
            handlePickProduct(p.id)
            setShowNewProduct(false)
            setMsg({ type: "ok", text: `Đã tạo sản phẩm ${p.name} (${p.sku})` })
          }}
        />
      )}

      {/* ================= MODAL: TẠO NCC MỚI ================= */}
      {showNewSupplier && (
        <NewSupplierModal
          onClose={() => setShowNewSupplier(false)}
          onCreated={(s) => {
            setSupplierList((prev) => [...prev, s].sort((a, b) => a.name.localeCompare(b.name)))
            handleSupplierChange(s.id)
            setShowNewSupplier(false)
            setMsg({ type: "ok", text: `Đã tạo nhà cung cấp ${s.name}` })
          }}
        />
      )}
    </div>
  )
}

/* ==========================================================================
 * MODAL — TẠO NHANH SẢN PHẨM
 * ========================================================================== */
function NewProductModal({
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
  const [hasImei, setHasImei] = useState(true)
  const [salePrice, setSalePrice] = useState("")
  const [err, setErr] = useState("")

  useEffect(() => {
    getCategoriesForSelect().then((c: any) => {
      setCats(c)
      if (c?.length) setCategoryId(c[0].id)
    })
  }, [])

  const save = () => {
    setErr("")
    startTransition(async () => {
      const res: any = await quickCreateProduct({
        name,
        sku: sku || undefined,
        categoryId,
        hasImei,
        salePrice: parseVND(salePrice),
      })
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

        <div className="space-y-3">
          <div>
            <label className="text-xs text-gray-600">Tên sản phẩm *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: iPhone 13 Pro Max 128GB"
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
              <label className="text-xs text-gray-600">Giá bán *</label>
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

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setHasImei(true)}
              className={`flex-1 rounded-md border px-3 py-2 text-sm ${
                hasImei ? "border-blue-500 bg-blue-50 font-semibold text-blue-700" : "border-gray-300"
              }`}
            >
              Máy (có IMEI)
            </button>
            <button
              type="button"
              onClick={() => setHasImei(false)}
              className={`flex-1 rounded-md border px-3 py-2 text-sm ${
                !hasImei ? "border-blue-500 bg-blue-50 font-semibold text-blue-700" : "border-gray-300"
              }`}
            >
              Phụ kiện
            </button>
          </div>

          <div className="flex gap-2 pt-2">
            <Button onClick={save} disabled={isPending} className="flex-1">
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

/* ==========================================================================
 * MODAL — TẠO NHANH NHÀ CUNG CẤP
 * ========================================================================== */
function NewSupplierModal({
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