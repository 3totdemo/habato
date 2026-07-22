"use client"

import { useState, useTransition, useMemo } from "react"
import { AdjustDebtButton } from "./adjust-debt-button"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import { useRouter } from "next/navigation"
import { paySupplier, upsertSupplier } from "@/actions/purchase"
import { formatVND, formatNumber, parseVND, formatDate, cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Truck,
  Wallet,
  AlertTriangle,
  Clock,
  Plus,
  X,
  CheckCircle2,
  Phone,
  ChevronDown,
  ChevronRight,
} from "lucide-react"

export default function SupplierClient({
  suppliers,
  summary,
  purchases,
  canAdjust = false,
}: {
  suppliers: any[]
  summary: any
  purchases: any[]
  /** 🆕 Chủ shop / Quản trị / Kế toán mới được điều chỉnh công nợ */
  canAdjust?: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [msg, setMsg] = useState<any>(null)
  const [expanded, setExpanded] = useState<string | null>(null)

  // Modal trả tiền
  const [payTarget, setPayTarget] = useState<any>(null)
  const [payPurchaseId, setPayPurchaseId] = useState("")
  const [payAmount, setPayAmount] = useState("")
  const [payMethod, setPayMethod] = useState("CASH")
  const [payNote, setPayNote] = useState("")

  // Modal thêm NCC
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState<any>({
    name: "",
    phone: "",
    address: "",
    paymentTermDays: "",
    note: "",
  })

  /* ---------- Phiếu nhập còn nợ của 1 NCC ---------- */
  const unpaidOf = (supplierId: string) =>
    purchases.filter((p) => p.supplierId === supplierId && !p.isPaid)

  const allOf = (supplierId: string) =>
    purchases.filter((p) => p.supplierId === supplierId)

  /* ---------- Mở modal trả tiền ---------- */
  const openPay = (s: any, purchaseId?: string) => {
    setMsg(null)
    setPayTarget(s)
    const list = unpaidOf(s.id)
    const target = purchaseId
      ? list.find((p) => p.id === purchaseId)
      : list[0]
    setPayPurchaseId(target?.id || "")
    setPayAmount(target ? String(target.debt) : "")
    setPayMethod("CASH")
    setPayNote("")
  }

  const selectedPurchase = useMemo(() => {
    if (!payTarget) return null
    return unpaidOf(payTarget.id).find((p) => p.id === payPurchaseId) || null
  }, [payTarget, payPurchaseId, purchases])

  /* ---------- Xác nhận trả tiền ---------- */
  const handlePay = () => {
    setMsg(null)
    const amount = parseVND(payAmount)

    if (amount <= 0) {
      setMsg({ type: "err", text: "Số tiền phải lớn hơn 0" })
      return
    }
    if (selectedPurchase && amount > selectedPurchase.debt) {
      setMsg({
        type: "err",
        text: `Phiếu ${selectedPurchase.code} chỉ còn nợ ${formatVND(
          selectedPurchase.debt
        )}`,
      })
      return
    }

    startTransition(async () => {
      const res: any = await paySupplier({
        supplierId: payTarget.id,
        purchaseOrderId: payPurchaseId || null,
        amount,
        method: payMethod as any,
        note: payNote.trim() || undefined,
      })
      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }
      setMsg({
        type: "ok",
        text: `Đã chi ${formatVND(amount)} cho ${payTarget.name} · Phiếu ${
          res.paymentCode
        }`,
      })
      setPayTarget(null)
      router.refresh()
    })
  }

  /* ---------- Thêm NCC ---------- */
  const handleAdd = () => {
    setMsg(null)
    if (!form.name.trim()) {
      setMsg({ type: "err", text: "Phải nhập tên nhà cung cấp" })
      return
    }
    startTransition(async () => {
      const res: any = await upsertSupplier({
        name: form.name,
        phone: form.phone,
        address: form.address,
        paymentTermDays: form.paymentTermDays
          ? Number(form.paymentTermDays)
          : null,
        note: form.note,
      })
      if (res.error) {
        setMsg({ type: "err", text: res.error })
        return
      }
      setMsg({ type: "ok", text: `Đã thêm nhà cung cấp "${form.name}"` })
      setShowAdd(false)
      setForm({
        name: "",
        phone: "",
        address: "",
        paymentTermDays: "",
        note: "",
      })
      router.refresh()
    })
  }

  /* ===================== RENDER ===================== */
  return (
    <div className="p-4 md:p-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Truck className="h-6 w-6 text-blue-600" />
          <div>
            <h1 className="text-2xl font-bold">Công nợ nhà cung cấp</h1>
            <p className="text-sm text-gray-500">
              Nợ ai bao nhiêu · hạn khi nào · đã trả những lần nào
            </p>
          </div>
        </div>
        <Button onClick={() => setShowAdd(true)}>
          <Plus className="mr-1 h-4 w-4" /> Thêm NCC
        </Button>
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

      {/* Thẻ số liệu */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-lg border bg-white p-4">
            <p className="text-xs text-gray-500">Tổng công nợ</p>
            <p className="mt-1 text-xl font-bold">
              {formatVND(summary.totalDebt)}
            </p>
          </div>

          <div
            className={`rounded-lg border p-4 ${
              summary.overdueDebt > 0
                ? "border-red-300 bg-red-50"
                : "bg-white"
            }`}
          >
            <p className="flex items-center gap-1 text-xs text-gray-500">
              <AlertTriangle className="h-3 w-3" /> Nợ QUÁ HẠN
            </p>
            <p
              className={`mt-1 text-xl font-bold ${
                summary.overdueDebt > 0 ? "text-red-600" : ""
              }`}
            >
              {formatVND(summary.overdueDebt)}
            </p>
          </div>

          <div
            className={`rounded-lg border p-4 ${
              summary.dueSoonDebt > 0
                ? "border-amber-300 bg-amber-50"
                : "bg-white"
            }`}
          >
            <p className="flex items-center gap-1 text-xs text-gray-500">
              <Clock className="h-3 w-3" /> Sắp đến hạn (≤3 ngày)
            </p>
            <p
              className={`mt-1 text-xl font-bold ${
                summary.dueSoonDebt > 0 ? "text-amber-700" : ""
              }`}
            >
              {formatVND(summary.dueSoonDebt)}
            </p>
          </div>

          <div className="rounded-lg border bg-white p-4">
            <p className="text-xs text-gray-500">NCC đang nợ</p>
            <p className="mt-1 text-xl font-bold">
              {summary.supplierWithDebt} / {suppliers.length}
            </p>
          </div>
        </div>
      )}

      {/* 📱 ĐIỆN THOẠI — thẻ dọc.
          Bảng 8 cột không đọc nổi trên màn 6 inch. Chủ shop hay xem công nợ
          lúc đang ở ngoài, cần thấy ngay: nợ ai, bao nhiêu, có quá hạn không. */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <p className="text-sm">Chưa có nhà cung cấp nào</p>
          </div>
        }
      >
        {suppliers.map((s: any) => (
          <MobileCard
            key={s.id}
            accent={
              s.overdueDebt > 0
                ? "border-l-red-500"
                : s.totalDebt > 0
                ? "border-l-amber-400"
                : "border-l-emerald-500"
            }
            title={s.name}
            subtitle={s.phone ?? undefined}
            right={
              <>
                <span
                  className={cn(
                    "text-sm font-bold tabular",
                    s.totalDebt > 0
                      ? "text-red-600"
                      : s.totalDebt < 0
                      ? "text-emerald-700"
                      : "text-muted-foreground"
                  )}
                >
                  {formatVND(s.totalDebt)}
                </span>
                <p className="text-[10px] text-muted-foreground">còn nợ</p>
              </>
            }
            badges={
              <>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                  {s.purchaseCount} phiếu
                </span>
                {s.overdueDebt > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                    QUÁ HẠN {formatVND(s.overdueDebt)}
                  </span>
                )}
                {s.dueSoonDebt > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    sắp hạn {formatVND(s.dueSoonDebt)}
                  </span>
                )}
                {s.totalAdjust !== 0 && s.totalAdjust != null && (
                  <span className="rounded-full border px-2 py-0.5 text-[10px] text-muted-foreground">
                    đã chỉnh {s.totalAdjust > 0 ? "+" : ""}
                    {formatVND(s.totalAdjust)}
                  </span>
                )}
              </>
            }
            meta={
              <>
                Đã nhập {formatVND(s.totalPurchased)} · đã trả{" "}
                {formatVND(s.totalPaid)}
              </>
            }
          >
            <div className="flex flex-wrap gap-2">
              {s.totalDebt > 0 && (
                <Button size="sm" className="flex-1" onClick={() => openPay(s)}>
                  <Wallet className="mr-1 h-3.5 w-3.5" /> Trả tiền
                </Button>
              )}
              {canAdjust && (
                <AdjustDebtButton
                  supplierId={s.id}
                  supplierName={s.name}
                  currentDebt={s.totalDebt}
                />
              )}
            </div>
          </MobileCard>
        ))}
      </MobileList>

      {/* 💻 MÁY TÍNH — bảng đầy đủ */}
      <div className="hidden overflow-x-auto rounded-lg border md:block">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-600">
            <tr>
              <th className="w-8 px-3 py-2"></th>
              <th className="px-3 py-2">Nhà cung cấp</th>
              <th className="px-3 py-2 text-center">Số phiếu</th>
              <th className="px-3 py-2 text-right">Đã nhập</th>
              <th className="px-3 py-2 text-right">Đã trả</th>
              <th className="px-3 py-2 text-right">CÒN NỢ</th>
              <th className="px-3 py-2">Cảnh báo</th>
              <th className="px-3 py-2 text-right"></th>
            </tr>
          </thead>
          <tbody>
            {suppliers.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-gray-500">
                  <Truck className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  Chưa có nhà cung cấp nào
                </td>
              </tr>
            )}

            {suppliers.map((s) => {
              const open = expanded === s.id
              const list = allOf(s.id)

              return (
                <>
                  <tr
                    key={s.id}
                    className={`border-t hover:bg-gray-50 ${
                      s.overdueDebt > 0 ? "bg-red-50/40" : ""
                    }`}
                  >
                    <td
                      className="cursor-pointer px-3 py-2 text-gray-400"
                      onClick={() => setExpanded(open ? null : s.id)}
                    >
                      {list.length > 0 &&
                        (open ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        ))}
                    </td>

                    <td className="px-3 py-2">
                      <div className="font-medium">{s.name}</div>
                      <div className="flex items-center gap-2 text-xs text-gray-500">
                        {s.phone && (
                          <span className="flex items-center gap-0.5">
                            <Phone className="h-3 w-3" /> {s.phone}
                          </span>
                        )}
                        {s.paymentTermDays && (
                          <span>· Kỳ hạn {s.paymentTermDays} ngày</span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2 text-center">
                      {s.purchaseCount}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-600">
                      {formatVND(s.totalPurchased)}
                    </td>
                    <td className="px-3 py-2 text-right text-green-700">
                      {formatVND(s.totalPaid)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-bold ${
                        s.totalDebt > 0 ? "text-red-600" : "text-gray-400"
                      }`}
                    >
                      {formatVND(s.totalDebt)}
                      {/* 🆕 Cho biết số này đã qua điều chỉnh tay */}
                      {s.totalAdjust !== 0 && s.totalAdjust != null && (
                        <span
                          className="ml-1 text-[10px] font-normal text-muted-foreground"
                          title="Công nợ đã được điều chỉnh tay"
                        >
                          (đã chỉnh {s.totalAdjust > 0 ? "+" : ""}
                          {formatVND(s.totalAdjust)})
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2">
                      {s.overdueDebt > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                          <AlertTriangle className="h-3 w-3" /> QUÁ HẠN{" "}
                          {formatVND(s.overdueDebt)}
                        </span>
                      )}
                      {s.overdueDebt === 0 && s.dueSoonDebt > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          <Clock className="h-3 w-3" /> Sắp đến hạn
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        {s.totalDebt > 0 && (
                          <Button size="sm" onClick={() => openPay(s)}>
                            <Wallet className="mr-1 h-3 w-3" /> Trả tiền
                          </Button>
                        )}
                        {/* 🆕 Điều chỉnh công nợ khi đối chiếu lệch */}
                        {canAdjust && (
                          <AdjustDebtButton
                            supplierId={s.id}
                            supplierName={s.name}
                            currentDebt={s.totalDebt}
                          />
                        )}
                      </div>
                    </td>
                  </tr>

                  {/* Chi tiết phiếu nhập */}
                  {open && (
                    <tr key={s.id + "-d"} className="bg-gray-50">
                      <td colSpan={8} className="px-6 py-3">
                        <div className="overflow-x-auto"><table className="w-full text-xs">
                          <thead className="text-gray-500">
                            <tr>
                              <th className="py-1 text-left">Phiếu nhập</th>
                              <th className="py-1 text-left">Ngày</th>
                              <th className="py-1 text-left">Hạn trả</th>
                              <th className="py-1 text-right">Tổng</th>
                              <th className="py-1 text-right">Đã trả</th>
                              <th className="py-1 text-right">Còn nợ</th>
                              <th className="py-1"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((p) => (
                              <tr key={p.id} className="border-t border-gray-200">
                                <td className="py-1.5 font-mono font-medium">
                                  {p.code}
                                </td>
                                <td className="py-1.5 text-gray-500">
                                  {formatDate(p.createdAt)}
                                </td>
                                <td className="py-1.5">
                                  {p.dueDate ? (
                                    <span
                                      className={
                                        p.isOverdue
                                          ? "font-bold text-red-600"
                                          : p.isDueSoon
                                          ? "font-semibold text-amber-700"
                                          : "text-gray-600"
                                      }
                                    >
                                      {formatDate(p.dueDate)}
                                      {p.isOverdue && (
                                        <> · quá {Math.abs(p.daysLeft)} ngày</>
                                      )}
                                      {p.isDueSoon && (
                                        <> · còn {p.daysLeft} ngày</>
                                      )}
                                    </span>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="py-1.5 text-right">
                                  {formatVND(p.totalAmount)}
                                </td>
                                <td className="py-1.5 text-right text-green-700">
                                  {formatVND(p.paidAmount)}
                                </td>
                                <td
                                  className={`py-1.5 text-right font-semibold ${
                                    p.debt > 0
                                      ? "text-red-600"
                                      : "text-gray-400"
                                  }`}
                                >
                                  {p.debt > 0 ? formatVND(p.debt) : "Đã trả đủ"}
                                </td>
                                <td className="py-1.5 text-right">
                                  {p.debt > 0 && (
                                    <button
                                      onClick={() => openPay(s, p.id)}
                                      className="text-blue-600 hover:underline"
                                    >
                                      Trả
                                    </button>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table></div>
                      </td>
                    </tr>
                  )}
                </>
              )
            })}
          </tbody>
        </table></div>
      </div>

      {/* ============ MODAL TRẢ TIỀN ============ */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-blue-600" />
                <h2 className="text-lg font-bold">
                  Chi trả — {payTarget.name}
                </h2>
              </div>
              <button
                onClick={() => setPayTarget(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <div className="rounded-md bg-red-50 p-3 text-sm">
                <span className="text-gray-600">Tổng còn nợ: </span>
                <span className="font-bold text-red-600">
                  {formatVND(payTarget.totalDebt)}
                </span>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Trả cho phiếu nhập
                </label>
                <select
                  value={payPurchaseId}
                  onChange={(e) => {
                    setPayPurchaseId(e.target.value)
                    const p = unpaidOf(payTarget.id).find(
                      (x) => x.id === e.target.value
                    )
                    setPayAmount(p ? String(p.debt) : "")
                  }}
                  className="mt-1 h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
                >
                  <option value="">— Trả chung (không gắn phiếu) —</option>
                  {unpaidOf(payTarget.id).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · còn nợ {formatNumber(p.debt)}đ
                      {p.isOverdue ? " · QUÁ HẠN" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Số tiền chi
                  {selectedPurchase && (
                    <> (tối đa {formatNumber(selectedPurchase.debt)})</>
                  )}
                </label>
                <Input
                  value={formatNumber(parseVND(payAmount))}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="mt-1"
                  autoFocus
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Hình thức
                </label>
                <div className="mt-1 flex gap-2">
                  {[
                    { v: "CASH", l: "Tiền mặt" },
                    { v: "TRANSFER", l: "Chuyển khoản" },
                    { v: "CARD", l: "Thẻ" },
                  ].map((m) => (
                    <button
                      key={m.v}
                      onClick={() => setPayMethod(m.v)}
                      className={`flex-1 rounded-md border px-3 py-2 text-sm ${
                        payMethod === m.v
                          ? "border-blue-500 bg-blue-50 font-semibold text-blue-700"
                          : "border-gray-300 bg-white"
                      }`}
                    >
                      {m.l}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Ghi chú
                </label>
                <Input
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="VD: CK Vietcombank, anh Tuấn xác nhận…"
                  className="mt-1"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <Button
                variant="outline"
                onClick={() => setPayTarget(null)}
                disabled={isPending}
              >
                Huỷ
              </Button>
              <Button onClick={handlePay} disabled={isPending}>
                {isPending ? "Đang chi…" : "Xác nhận chi tiền"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ============ MODAL THÊM NCC ============ */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h2 className="text-lg font-bold">Thêm nhà cung cấp</h2>
              <button
                onClick={() => setShowAdd(false)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Tên nhà cung cấp *
                </label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="VD: Công ty ABC Mobile"
                  className="mt-1"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold uppercase text-gray-600">
                    Điện thoại
                  </label>
                  <Input
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                    className="mt-1"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-gray-600">
                    Kỳ hạn trả (ngày)
                  </label>
                  <Input
                    type="number"
                    value={form.paymentTermDays}
                    onChange={(e) =>
                      setForm({ ...form, paymentTermDays: e.target.value })
                    }
                    placeholder="VD: 30"
                    className="mt-1"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Dùng để gợi ý hạn trả khi nhập hàng
                  </p>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Địa chỉ
                </label>
                <Input
                  value={form.address}
                  onChange={(e) =>
                    setForm({ ...form, address: e.target.value })
                  }
                  className="mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Ghi chú
                </label>
                <Input
                  value={form.note}
                  onChange={(e) => setForm({ ...form, note: e.target.value })}
                  placeholder="VD: Chỉ nhận CK · giao hàng thứ 3, thứ 6"
                  className="mt-1"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <Button
                variant="outline"
                onClick={() => setShowAdd(false)}
                disabled={isPending}
              >
                Huỷ
              </Button>
              <Button onClick={handleAdd} disabled={isPending}>
                {isPending ? "Đang lưu…" : "Thêm nhà cung cấp"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}