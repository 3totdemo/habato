"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  updatePurchaseUnit,
  removeUnitFromPurchase,
  updatePurchaseHeader,
  deletePurchase,
} from "@/actions/purchase"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatVND } from "@/lib/utils"
import {
  ArrowLeft,
  PackagePlus,
  Truck,
  Pencil,
  Save,
  X,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Undo2,
  Calendar,
  User,
  Building2,
} from "lucide-react"

type Unit = {
  id: string
  imei: string
  status: string
  condition: string | null
  costPrice: number
  note: string | null
  product: { name: string }
}

type PO = {
  id: string
  code: string
  totalAmount: number
  paidAmount: number
  debt: number
  isPaid: boolean
  dueDate: Date | null
  daysLeft: number | null
  isOverdue: boolean
  note: string | null
  createdAt: Date
  supplierId: string | null
  supplier: { id: string; name: string; phone: string | null } | null
  branch: { name: string }
  staff: { name: string }
  items: { id: string; qty: number; costPrice: number; product: { name: string; sku: string; hasImei: boolean } }[]
  units: Unit[]
  payments: { id: string; code: string; amount: number; method: string; paidAt: Date; staff: { name: string } }[]
}

const STATUS_VI: Record<string, string> = {
  IN_STOCK: "Còn trong kho",
  SOLD: "Đã bán",
  WARRANTY: "Đang bảo hành",
  RETURNED: "Khách trả",
  DAMAGED: "Hỏng",
  RETURNED_TO_SUPPLIER: "Đã trả NCC",
}

const STATUS_STYLE: Record<string, string> = {
  IN_STOCK: "bg-emerald-100 text-emerald-700",
  SOLD: "bg-slate-200 text-slate-600",
  WARRANTY: "bg-blue-100 text-blue-700",
  RETURNED: "bg-amber-100 text-amber-800",
  DAMAGED: "bg-red-100 text-red-700",
  RETURNED_TO_SUPPLIER: "bg-orange-100 text-orange-700",
}

export function PurchaseDetailClient({
  po,
  suppliers,
  canEdit,
}: {
  po: PO
  suppliers: { id: string; name: string }[]
  canEdit: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [editUnit, setEditUnit] = useState<string | null>(null)
  const [uf, setUf] = useState({ condition: "", note: "", costPrice: "" })

  const [editHead, setEditHead] = useState(false)
  const [hf, setHf] = useState({
    supplierId: po.supplierId ?? "",
    dueDate: po.dueDate ? new Date(po.dueDate).toISOString().slice(0, 10) : "",
    note: po.note ?? "",
  })

  const [confirmDel, setConfirmDel] = useState(false)
  const [confirmUnit, setConfirmUnit] = useState<string | null>(null)

  const num = (s: string) => parseInt(s.replace(/\D/g, "")) || 0

  function openEdit(u: Unit) {
    setEditUnit(u.id)
    setUf({
      condition: u.condition ?? "",
      note: u.note ?? "",
      costPrice: String(u.costPrice),
    })
  }

  function saveUnit(id: string) {
    setMsg(null)
    start(async () => {
      const r = await updatePurchaseUnit({
        unitId: id,
        condition: uf.condition,
        note: uf.note,
        costPrice: num(uf.costPrice),
      })
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: "Đã lưu. Công nợ NCC đã được tính lại." })
        setEditUnit(null)
        router.refresh()
      }
    })
  }

  function removeUnit(id: string) {
    setMsg(null)
    start(async () => {
      const r = await removeUnitFromPurchase(id)
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: "Đã xoá máy khỏi phiếu. Công nợ giảm tương ứng." })
        setConfirmUnit(null)
        router.refresh()
      }
    })
  }

  function saveHead() {
    setMsg(null)
    start(async () => {
      const r = await updatePurchaseHeader({
        id: po.id,
        supplierId: hf.supplierId || null,
        dueDate: hf.dueDate || null,
        note: hf.note,
      })
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setMsg({ ok: true, text: "Đã lưu thông tin phiếu" })
        setEditHead(false)
        router.refresh()
      }
    })
  }

  function delPO() {
    setMsg(null)
    start(async () => {
      const r = await deletePurchase(po.id)
      if (r.error) {
        setMsg({ ok: false, text: r.error })
        setConfirmDel(false)
      } else {
        router.push("/purchases")
      }
    })
  }

  const inStock = po.units.filter((u) => u.status === "IN_STOCK").length
  const canDelete = canEdit && po.paidAmount === 0 && inStock === po.units.length

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/purchases"
            className="flex h-10 w-10 items-center justify-center rounded-md border hover:bg-secondary"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <PackagePlus className="h-5 w-5 text-primary" />
              <h1 className="font-mono text-2xl font-bold">{po.code}</h1>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {new Date(po.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
              </span>
              <span className="flex items-center gap-1">
                <Truck className="h-3 w-3" />
                {po.supplier?.name ?? "Hàng lẻ (không NCC)"}
              </span>
              <span className="flex items-center gap-1">
                <Building2 className="h-3 w-3" />
                {po.branch.name}
              </span>
              <span className="flex items-center gap-1">
                <User className="h-3 w-3" />
                {po.staff.name}
              </span>
            </p>
          </div>
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {!editHead && (
              <Button variant="outline" onClick={() => setEditHead(true)}>
                <Pencil className="mr-1 h-4 w-4" /> Sửa phiếu
              </Button>
            )}

            <Link
              href="/purchases/tra-hang"
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-orange-300 bg-orange-50 px-3 text-sm font-semibold text-orange-800 hover:bg-orange-100"
            >
              <Undo2 className="h-4 w-4" /> Trả hàng NCC
            </Link>

            <button
              onClick={() => setConfirmDel(true)}
              disabled={!canDelete}
              title={
                !canDelete
                  ? po.paidAmount > 0
                    ? "Đã trả tiền cho NCC — không xoá được. Dùng Trả hàng NCC."
                    : "Có máy đã rời kho — không xoá được."
                  : "Xoá cả phiếu nhập"
              }
              className="inline-flex h-10 items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-3 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 className="h-4 w-4" /> Xoá phiếu
            </button>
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

      {/* ===== XÁC NHẬN XOÁ PHIẾU ===== */}
      {confirmDel && (
        <Card className="mb-4 border-2 border-red-400 bg-red-50 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-red-900">
            <AlertTriangle className="h-4 w-4" />
            Xoá vĩnh viễn phiếu {po.code}?
          </p>
          <ul className="mb-3 space-y-1 text-sm text-red-900">
            <li>• Xoá <b>{po.units.length} máy</b> khỏi kho — IMEI biến mất khỏi hệ thống</li>
            <li>• Xoá khoản nợ <b>{formatVND(po.totalAmount)}</b> với {po.supplier?.name ?? "hàng lẻ"}</li>
            <li>• <b>Không hoàn tác được.</b> Nhật ký sẽ ghi lại toàn bộ IMEI đã xoá.</li>
          </ul>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setConfirmDel(false)} disabled={pending}>
              Huỷ
            </Button>
            <button
              onClick={delPO}
              disabled={pending}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-red-600 px-4 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              Xoá phiếu {po.code}
            </button>
          </div>
        </Card>
      )}

      {/* ===== 4 CHỈ SỐ ===== */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Tổng tiền phiếu</p>
          <p className="mt-1 text-2xl font-bold tabular">{formatVND(po.totalAmount)}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{po.units.length} máy</p>
        </Card>

        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Đã trả</p>
          <p className="mt-1 text-2xl font-bold tabular text-emerald-700">
            {formatVND(po.paidAmount)}
          </p>
        </Card>

        <Card
          className={cn(
            "p-4",
            po.debt > 0 && (po.isOverdue ? "border-red-300 bg-red-50/60" : "border-amber-300 bg-amber-50/60")
          )}
        >
          <p className="text-xs uppercase text-muted-foreground">Còn nợ</p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              po.debt > 0 ? "text-red-700" : po.debt < 0 ? "text-emerald-700" : ""
            )}
          >
            {formatVND(po.debt)}
          </p>
          {po.debt < 0 && (
            <p className="mt-0.5 text-xs font-medium text-emerald-700">
              NCC nợ ngược lại shop
            </p>
          )}
          {po.dueDate && po.debt > 0 && (
            <p
              className={cn(
                "mt-0.5 text-xs",
                po.isOverdue ? "font-bold text-red-700" : "text-muted-foreground"
              )}
            >
              {po.isOverdue
                ? `QUÁ HẠN ${Math.abs(po.daysLeft ?? 0)} ngày`
                : `Còn ${po.daysLeft} ngày`}
            </p>
          )}
        </Card>

        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Còn trong kho</p>
          <p className="mt-1 text-2xl font-bold tabular">
            {inStock}/{po.units.length}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {inStock === po.units.length ? "Chưa bán máy nào" : `${po.units.length - inStock} máy đã rời kho`}
          </p>
        </Card>
      </div>

      {/* ===== SỬA THÔNG TIN PHIẾU ===== */}
      {editHead && (
        <Card className="mb-5 p-5">
          <h2 className="mb-4 text-sm font-bold uppercase">Sửa thông tin phiếu</h2>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Nhà cung cấp</label>
              <select
                value={hf.supplierId}
                onChange={(e) => setHf({ ...hf, supplierId: e.target.value })}
                disabled={po.paidAmount > 0}
                className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm disabled:bg-slate-100"
              >
                <option value="">Hàng lẻ (không NCC)</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {po.paidAmount > 0 && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Đã trả tiền cho NCC hiện tại → không đổi được
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Hạn trả nợ</label>
              <input
                type="date"
                value={hf.dueDate}
                onChange={(e) => setHf({ ...hf, dueDate: e.target.value })}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Ghi chú</label>
              <input
                value={hf.note}
                onChange={(e) => setHf({ ...hf, note: e.target.value })}
                className="h-10 w-full rounded-md border border-gray-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex gap-2">
            <Button onClick={saveHead} disabled={pending}>
              {pending ? (
                <Loader2 className="mr-1 h-4 w-4 animate-spin" />
              ) : (
                <Save className="mr-1 h-4 w-4" />
              )}
              Lưu
            </Button>
            <Button variant="outline" onClick={() => setEditHead(false)} disabled={pending}>
              <X className="mr-1 h-4 w-4" /> Huỷ
            </Button>
          </div>
        </Card>
      )}

      {po.note && !editHead && (
        <Card className="mb-5 p-4">
          <p className="text-xs font-bold uppercase text-muted-foreground">Ghi chú phiếu</p>
          <p className="mt-1 whitespace-pre-line text-sm">{po.note}</p>
        </Card>
      )}

      {/* ===== TỪNG MÁY TRONG PHIẾU ===== */}
      <Card className="mb-5 overflow-hidden">
        <div className="border-b bg-secondary/30 px-4 py-3">
          <h2 className="text-sm font-bold">Máy trong phiếu ({po.units.length})</h2>
          <p className="text-xs text-muted-foreground">
            Mỗi chiếc một giá vốn riêng, một tình trạng riêng
          </p>
        </div>

        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">IMEI/Serial</th>
              <th className="px-4 py-3 font-medium">Sản phẩm</th>
              <th className="px-4 py-3 font-medium">Tình trạng</th>
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 text-right font-medium">Giá vốn</th>
              {canEdit && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {po.units.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                  Phiếu này không có máy IMEI (chỉ phụ kiện).
                </td>
              </tr>
            ) : (
              po.units.map((u, i) => {
                const editing = editUnit === u.id
                const confirming = confirmUnit === u.id
                return (
                  <tr
                    key={u.id}
                    className={cn(
                      "border-t align-top",
                      editing && "bg-blue-50",
                      confirming && "bg-red-50",
                      !editing && !confirming && i % 2 === 1 && "bg-secondary/10"
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-medium">{u.imei}</td>
                    <td className="px-4 py-3">{u.product.name}</td>

                    {/* Tình trạng */}
                    <td className="px-4 py-3">
                      {editing ? (
                        <div className="space-y-1.5">
                          <input
                            value={uf.condition}
                            onChange={(e) => setUf({ ...uf, condition: e.target.value })}
                            placeholder="VD: Máy đẹp 99%, zin all"
                            className="h-9 w-full rounded-md border border-gray-300 px-2 text-xs"
                          />
                          <input
                            value={uf.note}
                            onChange={(e) => setUf({ ...uf, note: e.target.value })}
                            placeholder="Ghi chú riêng máy này"
                            className="h-9 w-full rounded-md border border-gray-300 px-2 text-xs"
                          />
                        </div>
                      ) : (
                        <>
                          <p>{u.condition?.trim() || <span className="text-muted-foreground">—</span>}</p>
                          {u.note && (
                            <p className="mt-0.5 text-xs text-muted-foreground">{u.note}</p>
                          )}
                        </>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-block rounded-full px-2 py-0.5 text-[10px] font-bold",
                          STATUS_STYLE[u.status] ?? "bg-gray-100 text-gray-600"
                        )}
                      >
                        {STATUS_VI[u.status] ?? u.status}
                      </span>
                    </td>

                    {/* Giá vốn */}
                    <td className="px-4 py-3 text-right">
                      {editing ? (
                        <input
                          value={uf.costPrice}
                          onChange={(e) => setUf({ ...uf, costPrice: e.target.value })}
                          inputMode="numeric"
                          className="h-9 w-32 rounded-md border border-gray-300 px-2 text-right text-xs tabular"
                        />
                      ) : (
                        <span className="font-semibold tabular">{formatVND(u.costPrice)}</span>
                      )}
                    </td>

                    {canEdit && (
                      <td className="px-4 py-3 text-right">
                        {editing ? (
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => saveUnit(u.id)}
                              disabled={pending}
                              className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-2.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                            >
                              {pending ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Save className="h-3 w-3" />
                              )}
                              Lưu
                            </button>
                            <button
                              onClick={() => setEditUnit(null)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : confirming ? (
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => removeUnit(u.id)}
                              disabled={pending}
                              className="inline-flex h-8 items-center gap-1 rounded-md bg-red-600 px-2.5 text-xs font-bold text-white disabled:opacity-50"
                            >
                              {pending && <Loader2 className="h-3 w-3 animate-spin" />}
                              Xoá thật
                            </button>
                            <button
                              onClick={() => setConfirmUnit(null)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex justify-end gap-1">
                            <button
                              onClick={() => openEdit(u)}
                              disabled={u.status !== "IN_STOCK"}
                              title={
                                u.status !== "IN_STOCK"
                                  ? "Máy đã rời kho — không sửa được"
                                  : "Sửa tình trạng / giá vốn"
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-secondary disabled:opacity-30"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => setConfirmUnit(u.id)}
                              disabled={u.status !== "IN_STOCK"}
                              title={
                                u.status !== "IN_STOCK"
                                  ? "Máy đã rời kho — không xoá được"
                                  : "Xoá máy này khỏi phiếu (gõ nhầm IMEI)"
                              }
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })
            )}
          </tbody>
        </table></div>
      </Card>

      {/* ===== PHỤ KIỆN (hàng không IMEI) ===== */}
      {po.items.some((it) => !it.product.hasImei) && (
        <Card className="mb-5 overflow-hidden">
          <div className="border-b bg-secondary/30 px-4 py-3">
            <h2 className="text-sm font-bold">Phụ kiện (không IMEI)</h2>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Sản phẩm</th>
                <th className="px-4 py-3 text-right font-medium">Số lượng</th>
                <th className="px-4 py-3 text-right font-medium">Giá vốn / món</th>
                <th className="px-4 py-3 text-right font-medium">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {po.items
                .filter((it) => !it.product.hasImei)
                .map((it, i) => (
                  <tr key={it.id} className={cn("border-t", i % 2 === 1 && "bg-secondary/10")}>
                    <td className="px-4 py-3">
                      {it.product.name}
                      <span className="ml-2 font-mono text-xs text-muted-foreground">
                        {it.product.sku}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular">{it.qty}</td>
                    <td className="px-4 py-3 text-right tabular">{formatVND(it.costPrice)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular">
                      {formatVND(it.costPrice * it.qty)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table></div>
        </Card>
      )}

      {/* ===== LỊCH SỬ TRẢ TIỀN ===== */}
      {po.payments.length > 0 && (
        <Card className="overflow-hidden">
          <div className="border-b bg-secondary/30 px-4 py-3">
            <h2 className="text-sm font-bold">Đã trả cho NCC ({po.payments.length} lần)</h2>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Mã phiếu chi</th>
                <th className="px-4 py-3 font-medium">Ngày</th>
                <th className="px-4 py-3 font-medium">Hình thức</th>
                <th className="px-4 py-3 font-medium">Người chi</th>
                <th className="px-4 py-3 text-right font-medium">Số tiền</th>
              </tr>
            </thead>
            <tbody>
              {po.payments.map((p, i) => (
                <tr key={p.id} className={cn("border-t", i % 2 === 1 && "bg-secondary/10")}>
                  <td className="px-4 py-3 font-mono text-xs">{p.code}</td>
                  <td className="px-4 py-3">
                    {new Date(p.paidAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                  </td>
                  <td className="px-4 py-3">{p.method}</td>
                  <td className="px-4 py-3">{p.staff.name}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular text-emerald-700">
                    {formatVND(p.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </Card>
      )}
    </div>
  )
}