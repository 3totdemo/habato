"use client"

import { useState, useMemo, useTransition } from "react"
import { cn } from "@/lib/utils"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import Link from "next/link"
import {
  findUnitsForSupplierReturn,
  createSupplierReturn,
} from "@/actions/supplier-return"
import {
  Undo2,
  Search,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  PackageX,
  History,
  ArrowLeft,
  Truck,
} from "lucide-react"

/**
 * TRẢ HÀNG VỀ NHÀ CUNG CẤP
 *
 * Nguyên tắc giao diện: chủ shop phải THẤY TIỀN THAY ĐỔI THẾ NÀO
 * TRƯỚC KHI bấm xác nhận. Không bấm mù rồi mới biết.
 */

type Unit = {
  id: string
  imei: string
  productName: string
  sku: string
  conditionLabel: string
  note: string
  costPrice: number
  status: string
  statusLabel: string
  branchName: string
  daysInStock: number
  purchaseCode: string
  supplierId: string | null
  supplierName: string | null
  supplierPhone: string
  canReturn: boolean
  poDebt: number
}

type Hist = {
  id: string
  imei: string
  productName: string
  costPrice: number
  conditionLabel: string
  note: string
  purchaseCode: string
  supplierName: string
}

const vnd = (n: number) => n.toLocaleString("vi-VN") + "đ"

const STATUS_STYLE: Record<string, string> = {
  IN_STOCK: "bg-emerald-50 text-emerald-700 border-emerald-200",
  DAMAGED: "bg-red-50 text-red-700 border-red-200",
  RETURNED: "bg-amber-50 text-amber-700 border-amber-200",
}

export default function SupplierReturnClient({
  initialUnits,
  history,
}: {
  initialUnits: Unit[]
  history: Hist[]
}) {
  const [units, setUnits] = useState<Unit[]>(initialUnits)
  const [q, setQ] = useState("")
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [reason, setReason] = useState("")
  const [confirming, setConfirming] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [tab, setTab] = useState<"tra" | "lichsu">("tra")
  const [pending, start] = useTransition()

  const selected = useMemo(
    () => units.filter((u) => picked.has(u.id)),
    [units, picked]
  )

  /** Gom theo NCC — để chủ shop thấy công nợ từng NCC đổi ra sao */
  const bySupplier = useMemo(() => {
    const m = new Map<string, { name: string; count: number; amount: number }>()
    for (const u of selected) {
      const k = u.supplierId ?? "?"
      const cur = m.get(k) ?? { name: u.supplierName ?? "—", count: 0, amount: 0 }
      cur.count++
      cur.amount += u.costPrice
      m.set(k, cur)
    }
    return Array.from(m.values())
  }, [selected])

  const tongTien = selected.reduce((s, u) => s + u.costPrice, 0)

  async function search() {
    setMsg(null)
    start(async () => {
      const r = await findUnitsForSupplierReturn(q)
      if (r.error) setMsg({ ok: false, text: r.error })
      else {
        setUnits(r.units ?? [])
        setPicked(new Set())
      }
    })
  }

  function toggle(id: string, canReturn: boolean) {
    if (!canReturn) return
    const n = new Set(picked)
    n.has(id) ? n.delete(id) : n.add(id)
    setPicked(n)
  }

  async function submit() {
    setMsg(null)
    start(async () => {
      const r = await createSupplierReturn({
        unitIds: Array.from(picked),
        reason: reason.trim(),
      })

      if (r.error) {
        setMsg({ ok: false, text: r.error })
        setConfirming(false)
        return
      }

      setMsg({
        ok: true,
        text:
          `Đã trả ${r.count} máy · ${vnd(r.totalAmount!)} · ` +
          r.summaries!
            .map(
              (s: any) =>
                `${s.supplierName}: công nợ ${vnd(s.debtBefore)} → ${vnd(s.debtAfter)}`
            )
            .join(" · "),
      })

      setUnits((prev) => prev.filter((u) => !picked.has(u.id)))
      setPicked(new Set())
      setReason("")
      setConfirming(false)
    })
  }

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-orange-100">
            <Undo2 className="h-5 w-5 text-orange-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Trả hàng về nhà cung cấp</h1>
            <p className="text-sm text-muted-foreground">
              Máy nhập nhầm hoặc không đảm bảo · Tiền được{" "}
              <b>trừ thẳng vào công nợ NCC</b>
            </p>
          </div>
        </div>

        <Link
          href="/purchases"
          className="inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-secondary"
        >
          <ArrowLeft className="h-4 w-4" /> Về Nhập hàng
        </Link>
      </div>

      {/* ===== THÔNG BÁO ===== */}
      {msg && (
        <div
          className={`mb-4 flex items-start gap-2 rounded-lg border p-3 text-sm ${
            msg.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {msg.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="font-medium leading-relaxed">{msg.text}</span>
        </div>
      )}

      {/* ===== TAB ===== */}
      <div className="mb-4 flex gap-1.5">
        <button
          onClick={() => setTab("tra")}
          className={`rounded-full border px-3 py-1 text-xs font-medium ${
            tab === "tra"
              ? "border-primary bg-primary text-primary-foreground"
              : "hover:bg-secondary"
          }`}
        >
          Chọn máy để trả
        </button>
        <button
          onClick={() => setTab("lichsu")}
          className={`rounded-full border px-3 py-1 text-xs font-medium ${
            tab === "lichsu"
              ? "border-primary bg-primary text-primary-foreground"
              : "hover:bg-secondary"
          }`}
        >
          <History className="mr-1 inline h-3 w-3" />
          Đã trả ({history.length})
        </button>
      </div>

      {tab === "lichsu" ? (
        /* ===================== LỊCH SỬ ===================== */
        <div className="overflow-hidden rounded-lg border bg-card">
          {/* 📱 ĐIỆN THOẠI — thẻ dọc */}
          <MobileList
            empty={
              <div className="rounded-xl border p-8 text-center text-muted-foreground">
                <p className="text-sm">Chưa trả máy nào về nhà cung cấp</p>
              </div>
            }
          >
            {history.map((h: any) => (
              <MobileCard
                key={h.id}
                accent="border-l-stone-400"
                title={h.productName}
                subtitle={h.imei}
                right={
                  <span className="text-sm font-bold tabular">{vnd(h.costPrice)}</span>
                }
                badges={
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                    {h.supplierName}
                  </span>
                }
                meta={
                  <>
                    Phiếu {h.purchaseCode}
                    {h.note && <span className="block">{h.note}</span>}
                  </>
                }
              />
            ))}
          </MobileList>

          {/* 💻 MÁY TÍNH */}
          <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">IMEI/Serial</th>
                <th className="px-4 py-3">Sản phẩm</th>
                <th className="px-4 py-3">NCC</th>
                <th className="px-4 py-3">Phiếu nhập</th>
                <th className="px-4 py-3 text-right">Giá vốn</th>
                <th className="px-4 py-3">Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-muted-foreground">
                    <PackageX className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    Chưa trả máy nào về NCC.
                  </td>
                </tr>
              ) : (
                history.map((h, i) => (
                  <tr key={h.id} className={i % 2 ? "bg-secondary/10" : ""}>
                    <td className="px-4 py-3 font-mono text-xs">{h.imei}</td>
                    <td className="px-4 py-3">{h.productName}</td>
                    <td className="px-4 py-3">{h.supplierName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{h.purchaseCode}</td>
                    <td className="px-4 py-3 text-right tabular">{vnd(h.costPrice)}</td>
                    <td className="max-w-[280px] px-4 py-3 text-xs text-muted-foreground">
                      {h.note}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></div>
        </div>
      ) : (
        <>
          {/* ===== TÌM ===== */}
          <div className="mb-4 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && search()}
                placeholder="Quét hoặc gõ IMEI/Serial... (để trống = xem tất cả máy trả được)"
                className="h-10 w-full rounded-md border border-gray-300 pl-9 pr-3 text-sm outline-none focus:border-primary"
              />
            </div>
            <button
              onClick={search}
              disabled={pending}
              className="h-10 rounded-md border px-4 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Tìm"}
            </button>
          </div>

          {/* ===== BẢNG MÁY ===== */}
          <div className="overflow-hidden rounded-lg border bg-card">
            {/* 📱 ĐIỆN THOẠI — thẻ dọc, ô tick to dễ bấm */}
            <MobileList
              empty={
                <div className="rounded-xl border p-8 text-center text-muted-foreground">
                  <p className="text-sm">Không có máy nào trả được</p>
                  <p className="mt-1 text-[11px]">
                    Chỉ máy còn trong kho, hỏng, hoặc khách trả về — và phải
                    nhập từ một nhà cung cấp.
                  </p>
                </div>
              }
            >
              {units.map((u: any) => {
                const on = picked.has(u.id)
                return (
                  <MobileCard
                    key={u.id}
                    accent={
                      !u.canReturn
                        ? "border-l-stone-300"
                        : on
                        ? "border-l-primary"
                        : "border-l-amber-400"
                    }
                    title={u.productName}
                    subtitle={u.imei}
                    right={
                      <span className="text-sm font-bold tabular">
                        {vnd(u.costPrice)}
                      </span>
                    }
                    badges={
                      <>
                        <span className="rounded-full border px-2 py-0.5 text-[10px] font-medium">
                          {u.conditionLabel}
                        </span>
                        {u.canReturn ? (
                          <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                            {u.supplierName}
                          </span>
                        ) : (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                            Hàng lẻ — không trả được
                          </span>
                        )}
                      </>
                    }
                    meta={u.canReturn ? <>Phiếu {u.purchaseCode}</> : undefined}
                  >
                    {u.canReturn && (
                      <label
                        className={cn(
                          "flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md p-2",
                          on ? "bg-primary/10" : "bg-secondary/40"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(u.id, u.canReturn)}
                          className="h-5 w-5"
                        />
                        <span className="text-xs font-medium">
                          {on ? "Đã chọn để trả" : "Chọn máy này để trả"}
                        </span>
                      </label>
                    )}
                  </MobileCard>
                )
              })}
            </MobileList>

            {/* 💻 MÁY TÍNH */}
            <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm">
              <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="w-10 px-4 py-3" />
                  <th className="px-4 py-3">IMEI/Serial</th>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3">Tình trạng</th>
                  <th className="px-4 py-3">Nhà cung cấp</th>
                  <th className="px-4 py-3 text-right">Giá vốn</th>
                  <th className="px-4 py-3 text-right">Tồn (ngày)</th>
                </tr>
              </thead>
              <tbody>
                {units.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                      <PackageX className="mx-auto mb-2 h-8 w-8 opacity-40" />
                      <p>Không có máy nào trả được.</p>
                      <p className="mt-1 text-xs">
                        Chỉ máy <b>còn trong kho</b>, <b>hỏng</b>, hoặc <b>khách trả về</b> —
                        và phải nhập từ một NCC.
                      </p>
                    </td>
                  </tr>
                ) : (
                  units.map((u, i) => {
                    const on = picked.has(u.id)
                    return (
                      <tr
                        key={u.id}
                        onClick={() => toggle(u.id, u.canReturn)}
                        className={`border-t transition-colors ${
                          !u.canReturn
                            ? "cursor-not-allowed opacity-50"
                            : "cursor-pointer hover:bg-secondary/30"
                        } ${on ? "bg-orange-50" : i % 2 ? "bg-secondary/10" : ""}`}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={!u.canReturn}
                            onChange={() => toggle(u.id, u.canReturn)}
                            onClick={(e) => e.stopPropagation()}
                            className="h-4 w-4 accent-orange-600"
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-medium">{u.imei}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium">{u.productName}</p>
                          <p className="text-xs text-muted-foreground">{u.sku}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                              STATUS_STYLE[u.status] ?? "bg-gray-50 text-gray-600"
                            }`}
                          >
                            {u.statusLabel}
                          </span>
                          <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">
                            {u.conditionLabel}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {u.canReturn ? (
                            <>
                              <p className="flex items-center gap-1 font-medium">
                                <Truck className="h-3 w-3 text-muted-foreground" />
                                {u.supplierName}
                              </p>
                              <p className="font-mono text-xs text-muted-foreground">
                                {u.purchaseCode}
                              </p>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-red-600">
                              Hàng lẻ — không có NCC để trả
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular">
                          {vnd(u.costPrice)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right tabular ${
                            u.daysInStock > 90 ? "font-bold text-amber-700" : ""
                          }`}
                        >
                          {u.daysInStock}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table></div>
          </div>

          {/* ===== THANH XÁC NHẬN ===== */}
          {selected.length > 0 && (
            <div className="sticky bottom-4 mt-4 rounded-lg border-2 border-orange-300 bg-orange-50 p-4 shadow-lg">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-orange-900">
                  Trả {selected.length} máy · {vnd(tongTien)}
                </p>
                <button
                  onClick={() => setPicked(new Set())}
                  className="text-xs font-medium text-orange-700 underline"
                >
                  Bỏ chọn hết
                </button>
              </div>

              {/* Cho chủ shop thấy TIỀN ĐỔI RA SAO trước khi bấm */}
              <div className="mb-3 space-y-1 rounded-md bg-white p-3 text-xs">
                <p className="font-semibold text-slate-700">Công nợ sẽ giảm:</p>
                {bySupplier.map((s, i) => (
                  <p key={i} className="text-slate-600">
                    • <b>{s.name}</b>: {s.count} máy → giảm nợ{" "}
                    <b className="text-emerald-700">{vnd(s.amount)}</b>
                  </p>
                ))}
                <p className="mt-1.5 border-t pt-1.5 text-[11px] leading-relaxed text-slate-500">
                  Nếu phiếu nhập <b>đã trả hết tiền</b>, công nợ sẽ thành <b>số âm</b> —
                  nghĩa là NCC đang <b>nợ ngược lại shop</b>. Lần nhập sau tự khấu trừ.
                </p>
              </div>

              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Lý do trả hàng (VD: máy lỗi màn, không đúng mô tả, nhập nhầm model...)"
                className="mb-3 h-10 w-full rounded-md border border-orange-300 px-3 text-sm outline-none focus:border-orange-500"
              />

              {!confirming ? (
                <button
                  onClick={() => setConfirming(true)}
                  disabled={reason.trim().length < 3}
                  className="h-10 w-full rounded-md bg-orange-600 text-sm font-bold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {reason.trim().length < 3
                    ? "Phải ghi lý do trả hàng"
                    : `Trả ${selected.length} máy về NCC`}
                </button>
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirming(false)}
                    className="h-10 flex-1 rounded-md border border-orange-300 bg-white text-sm font-medium"
                  >
                    Huỷ
                  </button>
                  <button
                    onClick={submit}
                    disabled={pending}
                    className="flex h-10 flex-[2] items-center justify-center gap-2 rounded-md bg-red-600 text-sm font-bold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    {pending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Xác nhận — máy rời kho, công nợ giảm {vnd(tongTien)}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}