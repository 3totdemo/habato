"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { remitBills, cancelBill } from "@/actions/bill-collection"
import { financeCls } from "@/lib/finance-company"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import { formatVND, formatDateTime, cn } from "@/lib/utils"
import {
  Loader2,
  AlertTriangle,
  Check,
  Printer,
  Ban,
  Send,
} from "lucide-react"

/**
 * ============================================================================
 * DANH SÁCH THU HỘ — CHỌN NHIỀU PHIẾU RỒI NỘP MỘT LƯỢT
 * ----------------------------------------------------------------------------
 * Chủ shop chốt "nộp khi rảnh", nên thực tế là gom vài phiếu rồi chuyển một
 * cục. Vì vậy màn này cho tick nhiều phiếu, nhập MỘT mã giao dịch chung.
 *
 * Phiếu giữ càng lâu càng nổi bật: 🟠 quá 1 ngày, 🔴 quá 2 ngày. Đây là cách
 * duy nhất để "thu rồi quên nộp" không trôi qua mắt chủ shop.
 * ============================================================================
 */

export function BillList({
  rows,
  canRemit,
}: {
  rows: any[]
  /** Quản lý / Kế toán trở lên mới được xác nhận đã nộp */
  canRemit: boolean
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [picked, setPicked] = useState<string[]>([])
  const [ref, setRef] = useState("")
  const [remitMethod, setRemitMethod] = useState<"CASH" | "TRANSFER">("TRANSFER")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const holding = rows.filter((r) => r.status === "HOLDING")
  const pickedRows = rows.filter((r) => picked.includes(r.id))
  const pickedTotal = pickedRows.reduce((s, r) => s + r.amount, 0)

  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  function doRemit() {
    setMsg(null)
    if (!ref.trim()) {
      return setMsg({ ok: false, text: "Nhập mã giao dịch nộp — bắt buộc" })
    }
    start(async () => {
      const r: any = await remitBills({
        ids: picked,
        remitMethod,
        remitRef: ref.trim(),
      })
      if (r?.error) return setMsg({ ok: false, text: r.error })
      setMsg({
        ok: true,
        text: `Đã đánh dấu nộp ${r.count} phiếu · ${formatVND(r.total)}`,
      })
      setPicked([])
      setRef("")
      router.refresh()
    })
  }

  function doCancel(id: string, code: string) {
    const reason = window.prompt(`Huỷ phiếu ${code} — nhập lý do:`)
    if (!reason?.trim()) return
    start(async () => {
      const r: any = await cancelBill({ id, reason: reason.trim() })
      if (r?.error) return setMsg({ ok: false, text: r.error })
      setMsg({ ok: true, text: `Đã huỷ phiếu ${code}` })
      router.refresh()
    })
  }

  const badge = (r: any) => {
    if (r.status === "REMITTED")
      return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">Đã nộp</span>
    if (r.status === "CANCELLED")
      return <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-700">Đã huỷ</span>
    if (r.level === "alert")
      return <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">CHƯA NỘP {r.holdingDays} NGÀY</span>
    if (r.level === "warn")
      return <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-amber-950">Chưa nộp {r.holdingDays} ngày</span>
    return <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">Chưa nộp</span>
  }

  return (
    <>
      {/* ═══ THANH NỘP HÀNG LOẠT — dính đáy khi đã chọn ═══ */}
      {canRemit && picked.length > 0 && (
        <div
          className="sticky bottom-0 z-30 -mx-4 mb-3 border-t-2 border-primary bg-primary/5 p-3 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] md:static md:mx-0 md:rounded-lg md:border md:shadow-none"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          <p className="mb-2 text-sm font-bold">
            <Send className="mr-1 inline h-4 w-4" />
            Nộp {picked.length} phiếu · tổng {formatVND(pickedTotal)}
          </p>

          <div className="flex gap-2">
            {(
              [
                ["TRANSFER", "Chuyển khoản"],
                ["CASH", "Nộp tiền mặt"],
              ] as const
            ).map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setRemitMethod(v)}
                className={cn(
                  "h-10 flex-1 rounded-lg border-2 text-xs font-semibold",
                  remitMethod === v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-gray-200 bg-white"
                )}
              >
                {l}
              </button>
            ))}
          </div>

          <Input
            value={ref}
            onChange={(e) => setRef(e.target.value)}
            placeholder="Mã giao dịch nộp — bắt buộc"
            className="mt-2 h-11"
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            Mã chuyển khoản hoặc mã trên app đối tác — bằng chứng duy nhất khi
            cần đối chiếu.
          </p>

          <div className="mt-2 flex gap-2">
            <Button onClick={doRemit} disabled={pending} className="flex-1" size="lg">
              {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Check className="mr-1 h-4 w-4" />}
              Xác nhận đã nộp
            </Button>
            <Button variant="outline" onClick={() => setPicked([])} disabled={pending}>
              Bỏ chọn
            </Button>
          </div>
        </div>
      )}

      {msg && (
        <p
          className={cn(
            "mb-3 flex items-start gap-1.5 rounded-md px-3 py-2 text-sm",
            msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-destructive/10 text-destructive"
          )}
        >
          {msg.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          {msg.text}
        </p>
      )}

      {canRemit && holding.length > 0 && picked.length === 0 && (
        <button
          type="button"
          onClick={() => setPicked(holding.map((r) => r.id))}
          className="mb-3 text-sm font-medium text-primary underline"
        >
          Chọn tất cả {holding.length} phiếu chưa nộp
        </button>
      )}

      {/* 📱 ĐIỆN THOẠI */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <p className="text-sm">Chưa có phiếu thu hộ nào</p>
          </div>
        }
      >
        {rows.map((r) => (
          <MobileCard
            key={r.id}
            accent={
              r.level === "alert"
                ? "border-l-red-500"
                : r.level === "warn"
                ? "border-l-amber-400"
                : r.status === "REMITTED"
                ? "border-l-emerald-500"
                : "border-l-violet-500"
            }
            title={r.customerName || r.customerPhone}
            subtitle={`${r.code} · HĐ ${r.contractNumber ?? "—"}`}
            right={
              <span className="text-sm font-bold tabular text-primary">
                {formatVND(r.amount)}
              </span>
            }
            badges={
              <>
                {badge(r)}
                <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", financeCls(r.financeCompany))}>
                  {r.financeCompany}
                </span>
              </>
            }
            meta={
              <>
                {r.staffName} · {formatDateTime(r.collectedAt)}
                <Link
                  href={`/thu-ho/${r.id}/phieu`}
                  className="float-right font-medium text-primary underline"
                >
                  In phiếu
                </Link>
              </>
            }
          >
            {canRemit && r.status === "HOLDING" && (
              <label className="flex items-center gap-2 rounded-md bg-secondary/40 p-2">
                <input
                  type="checkbox"
                  checked={picked.includes(r.id)}
                  onChange={() => toggle(r.id)}
                  className="h-5 w-5"
                />
                <span className="text-xs font-medium">Chọn để nộp</span>
              </label>
            )}
          </MobileCard>
        ))}
      </MobileList>

      {/* 💻 MÁY TÍNH */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                {canRemit && <th className="w-10 px-3 py-3" />}
                <th className="px-4 py-3 font-medium">Mã phiếu</th>
                <th className="px-4 py-3 font-medium">Khách</th>
                <th className="px-4 py-3 font-medium">Nộp cho</th>
                <th className="px-4 py-3 font-medium">Số hợp đồng</th>
                <th className="px-4 py-3 text-right font-medium">Số tiền</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Thu lúc</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                    Chưa có phiếu thu hộ nào
                  </td>
                </tr>
              )}
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={cn(
                    "border-t hover:bg-secondary/30",
                    r.level === "alert" && "bg-red-50/60",
                    r.level === "warn" && "bg-amber-50/50"
                  )}
                >
                  {canRemit && (
                    <td className="px-3 py-3">
                      {r.status === "HOLDING" && (
                        <input
                          type="checkbox"
                          checked={picked.includes(r.id)}
                          onChange={() => toggle(r.id)}
                          className="h-4 w-4"
                        />
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.customerName || "—"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {r.customerPhone}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold", financeCls(r.financeCompany))}>
                      {r.financeCompany}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {r.contractNumber ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold tabular">
                    {formatVND(r.amount)}
                  </td>
                  <td className="px-4 py-3">
                    {badge(r)}
                    {r.remitRef && (
                      <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                        GD: {r.remitRef}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatDateTime(r.collectedAt)}
                    <br />
                    {r.staffName}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/thu-ho/${r.id}/phieu`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      <Printer className="h-3 w-3" /> Phiếu
                    </Link>
                    {canRemit && r.status === "HOLDING" && (
                      <button
                        type="button"
                        onClick={() => doCancel(r.id, r.code)}
                        className="ml-2 inline-flex items-center gap-1 text-xs text-destructive hover:underline"
                      >
                        <Ban className="h-3 w-3" /> Huỷ
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}
