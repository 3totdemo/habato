"use client"

import { useState, useTransition, useEffect } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { collectPayment, updateDebtDueDate } from "@/actions/debt"
import { SEGMENT_META } from "@/lib/customer-segment"
import { formatVND, cn } from "@/lib/utils"
import {
  Phone,
  Wallet,
  CalendarClock,
  CheckCircle2,
  X,
  Building2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"

type Row = {
  id: string
  code: string
  customerId: string | null
  customerName: string
  customerPhone: string
  customerSegment: string
  branchName: string
  staffName: string
  approverName: string | null
  debtType: string | null
  financeCompany: string | null
  debtNote: string | null
  total: number
  paidAmount: number
  debt: number
  dueDate: Date | null
  daysLeft: number | null
  isOverdue: boolean
  isDueSoon: boolean
  isFinance: boolean
  products: string
  createdAt: Date
  daysSinceSale: number
}

const DEBT_TYPE_LABEL: Record<string, { label: string; color: string }> = {
  CREDIT: { label: "Nợ tiền mặt", color: "bg-orange-100 text-orange-800" },
  INSTALLMENT: { label: "Trả góp shop", color: "bg-purple-100 text-purple-800" },
  FINANCE: { label: "Cty tài chính", color: "bg-slate-200 text-slate-700" },
}

export function DebtClient({ rows }: { rows: Row[] }) {
  const router = useRouter()
  const [payId, setPayId] = useState<string | null>(null)
  const [dueId, setDueId] = useState<string | null>(null)
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<"CASH" | "TRANSFER" | "CARD">("CASH")
  const [newDue, setNewDue] = useState("")
  const [reason, setReason] = useState("")
  const [page, setPage] = useState(1)

  // Phân trang 15 dòng/trang — hook đặt trước early return (Rules of Hooks).
  useEffect(() => {
    setPage(1)
  }, [rows.length])
  const [pending, startTransition] = useTransition()

  function handleCollect(r: Row) {
    const amt = Number(amount) || 0
    if (amt <= 0) {
      alert("Nhập số tiền khách trả")
      return
    }
    if (amt > r.debt) {
      alert(`Khách chỉ còn nợ ${formatVND(r.debt)} — không thu quá được`)
      return
    }
    startTransition(async () => {
      const res = await collectPayment({
        customerId: r.customerId!,
        orderId: r.id,
        amount: amt,
        method,
        note: `Thu nợ đơn ${r.code}`,
      })
      if (res.error) {
        alert("Lỗi: " + res.error)
        return
      }
      alert(
        `✅ Đã thu ${formatVND(amt)}\nPhiếu thu: ${res.paymentCode}` +
          (amt === r.debt ? "\n\n🎉 Đơn này ĐÃ TẤT TOÁN" : "")
      )
      setPayId(null)
      setAmount("")
      router.refresh()
    })
  }

  function handleDue(r: Row) {
    if (!reason.trim()) {
      alert("Phải ghi lý do gia hạn — để sau này truy được trách nhiệm")
      return
    }
    startTransition(async () => {
      const res = await updateDebtDueDate(r.id, newDue || null, reason)
      if (res.error) {
        alert("Lỗi: " + res.error)
        return
      }
      setDueId(null)
      setNewDue("")
      setReason("")
      router.refresh()
    })
  }

  if (rows.length === 0) {
    return (
      <Card className="border-green-300 bg-green-50/60 p-12 text-center">
        <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-green-600" />
        <p className="text-lg font-bold text-green-800">
          Không có khoản nợ nào 🎉
        </p>
        <p className="mt-1 text-sm text-green-700">
          Mọi khách đã thanh toán đủ. Đây là trạng thái lành mạnh nhất của một
          shop.
        </p>
      </Card>
    )
  }

  const PAGE_SIZE = 15
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  return (
    <div className="space-y-2.5">
      {pagedRows.map((r) => {
        const seg =
          SEGMENT_META[r.customerSegment as keyof typeof SEGMENT_META] ??
          SEGMENT_META.NEW
        const dt = DEBT_TYPE_LABEL[r.debtType ?? "CREDIT"]
        const isPaying = payId === r.id
        const isEditingDue = dueId === r.id

        return (
          <Card
            key={r.id}
            className={cn(
              "overflow-hidden border-l-4 p-4",
              r.isOverdue
                ? "border-l-red-500 bg-red-50/50"
                : r.isDueSoon
                ? "border-l-amber-500 bg-amber-50/40"
                : r.isFinance
                ? "border-l-slate-400"
                : "border-l-primary/40"
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex-1">
                {/* Dòng 1 — khách + loại nợ */}
                <div className="flex flex-wrap items-center gap-2">
                  {r.customerId ? (
                    <Link
                      href={`/customers/${r.customerId}`}
                      className="font-bold hover:underline"
                    >
                      {r.customerName}
                    </Link>
                  ) : (
                    <span className="font-bold">{r.customerName}</span>
                  )}
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold",
                      seg.bg,
                      seg.color
                    )}
                  >
                    {seg.icon} {seg.label}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-bold",
                      dt.color
                    )}
                  >
                    {dt.label}
                    {r.financeCompany && ` · ${r.financeCompany}`}
                  </span>

                  {r.isOverdue && (
                    <span className="flex items-center gap-0.5 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      <AlertTriangle className="h-3 w-3" />
                      QUÁ HẠN {Math.abs(r.daysLeft!)} NGÀY
                    </span>
                  )}
                  {r.isDueSoon && (
                    <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {r.daysLeft === 0
                        ? "ĐẾN HẠN HÔM NAY"
                        : `CÒN ${r.daysLeft} NGÀY`}
                    </span>
                  )}
                  {!r.dueDate && !r.isFinance && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      ⚠️ KHÔNG CÓ HẠN TRẢ
                    </span>
                  )}
                </div>

                {/* Dòng 2 — SĐT + đơn */}
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-xs">
                  <a
                    href={`tel:${r.customerPhone}`}
                    className="flex items-center gap-1 font-mono font-semibold text-primary hover:underline"
                  >
                    <Phone className="h-3 w-3" />
                    {r.customerPhone}
                  </a>
                  <Link
                    href={`/orders/${r.id}`}
                    className="font-mono text-muted-foreground hover:underline"
                  >
                    {r.code}
                  </Link>
                  <span className="text-muted-foreground">
                    {r.products} · bán {r.daysSinceSale} ngày trước
                  </span>
                </div>

                {/* Dòng 3 — lý do cho nợ + người duyệt */}
                {r.debtNote && (
                  <p className="mt-1 text-xs italic text-muted-foreground">
                    📝 {r.debtNote}
                    <span className="ml-2 not-italic">
                      — bán bởi <b>{r.staffName}</b>
                      {r.approverName && ` · duyệt: ${r.approverName}`}
                    </span>
                  </p>
                )}

                {r.isFinance && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                    <Building2 className="h-3 w-3" />
                    <b>{r.financeCompany}</b> nợ shop — <b>KHÔNG đòi khách</b>.
                    Khách không nợ gì.
                  </p>
                )}
              </div>

              {/* Số tiền + nút */}
              <div className="shrink-0 text-right">
                <p className="text-[10px] uppercase text-muted-foreground">
                  Còn nợ
                </p>
                <p
                  className={cn(
                    "text-xl font-bold tabular",
                    r.isOverdue ? "text-red-700" : "text-primary"
                  )}
                >
                  {formatVND(r.debt)}
                </p>
                <p className="text-[10px] text-muted-foreground tabular">
                  đã trả {formatVND(r.paidAmount)}/{formatVND(r.total)}
                </p>

                <div className="mt-2 flex justify-end gap-1.5">
                  <Button
                    size="sm"
                    onClick={() => {
                      setPayId(isPaying ? null : r.id)
                      setAmount(String(r.debt))
                      setDueId(null)
                    }}
                    className="gap-1"
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    {/* 🆕 Nợ công ty tài chính thì tiền đến từ HỌ, không phải
                        từ khách — nút phải nói đúng việc nó làm, kẻo nhân viên
                        tưởng đang đòi tiền khách. */}
                    {r.isFinance ? "Nhận giải ngân" : "Thu tiền"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDueId(isEditingDue ? null : r.id)
                      setNewDue(
                        r.dueDate
                          ? new Date(r.dueDate).toISOString().slice(0, 10)
                          : ""
                      )
                      setPayId(null)
                    }}
                    title="Đặt / sửa hạn trả"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>

            {/* ── FORM THU TIỀN ── */}
            {isPaying && (
              <div className="mt-3 rounded-md border-2 border-primary/40 bg-background p-3">
                <p className="mb-2 text-xs font-bold uppercase text-primary">
                  {r.isFinance
                    ? `Nhận giải ngân từ ${r.financeCompany ?? "công ty tài chính"} · đơn ${r.code}`
                    : `Thu nợ đơn ${r.code}`}
                </p>
                {r.isFinance && (
                  <p className="mb-2 rounded bg-slate-100 px-2 py-1.5 text-[11px] text-slate-700">
                    ⓘ Tiền này do <b>{r.financeCompany}</b> chuyển cho shop,{" "}
                    <b>không phải khách trả</b>. Ghi nhận khi đã thấy tiền về
                    tài khoản.
                  </p>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[160px] flex-1">
                    <label className="text-xs text-muted-foreground">
                      {r.isFinance ? "Số tiền đã nhận" : "Số tiền khách trả"}
                    </label>
                    <Input
                      type="number"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="h-9 font-bold tabular"
                    />
                  </div>
                  <div className="flex gap-1">
                    {(["CASH", "TRANSFER", "CARD"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethod(m)}
                        className={cn(
                          "rounded-md px-2.5 py-2 text-xs font-semibold transition",
                          method === m
                            ? "bg-primary text-primary-foreground"
                            : "bg-secondary hover:bg-secondary/70"
                        )}
                      >
                        {m === "CASH"
                          ? "Tiền mặt"
                          : m === "TRANSFER"
                          ? "CK"
                          : "Thẻ"}
                      </button>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => handleCollect(r)}
                    className="h-9 gap-1 bg-green-600 hover:bg-green-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {pending ? "Đang lưu..." : "Xác nhận thu"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-9"
                    onClick={() => setPayId(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <div className="mt-1.5 flex gap-1.5">
                  {[0.25, 0.5, 1].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setAmount(String(Math.round(r.debt * p)))}
                      className="rounded bg-secondary px-2 py-0.5 text-[10px] font-medium hover:bg-secondary/70"
                    >
                      {p === 1 ? "Trả hết" : `${p * 100}%`} ={" "}
                      {formatVND(Math.round(r.debt * p))}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* ── FORM GIA HẠN ── */}
            {isEditingDue && (
              <div className="mt-3 rounded-md border-2 border-amber-400 bg-amber-50 p-3">
                <p className="mb-2 text-xs font-bold uppercase text-amber-900">
                  Đặt / sửa hạn trả — đơn {r.code}
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="text-xs text-amber-900">Hạn trả</label>
                    <Input
                      type="date"
                      value={newDue}
                      onChange={(e) => setNewDue(e.target.value)}
                      className="h-9 bg-background"
                    />
                  </div>
                  <div className="min-w-[200px] flex-1">
                    <label className="text-xs text-amber-900">
                      Lý do <span className="text-red-600">*</span>
                    </label>
                    <Input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="VD: Khách xin khất tới 20/08, đã gọi xác nhận"
                      className="h-9 bg-background"
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => handleDue(r)}
                    className="h-9"
                  >
                    Lưu
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-9"
                    onClick={() => setDueId(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                <p className="mt-1.5 text-[10px] text-amber-800">
                  ⚠️ Gia hạn nợ = nới lỏng kỷ luật. Lý do sẽ được ghi vào nhật ký
                  vĩnh viễn.
                </p>
              </div>
            )}
          </Card>
        )
      })}

      {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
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
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition",
                    n === safePage
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-secondary"
                  )}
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
    </div>
  )
}