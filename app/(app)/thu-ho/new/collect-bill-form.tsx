"use client"

import { useState, useEffect, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { collectBill, lookupCustomerForBill } from "@/actions/bill-collection"
import { FINANCE_COMPANIES, financeCls } from "@/lib/finance-company"
import { formatNumber, parseVND, formatVND, cn } from "@/lib/utils"
import {
  ArrowLeft,
  Loader2,
  AlertTriangle,
  HandCoins,
  History,
} from "lucide-react"

/**
 * ============================================================================
 * THU HỘ TIỀN TRẢ GÓP
 * ----------------------------------------------------------------------------
 * Khách ghé shop nhờ nộp tiền trả góp cho công ty tài chính. Shop không thu
 * phí — tiền chỉ đi qua két.
 *
 * 🔑 SỐ HỢP ĐỒNG LÀ MẮT XÍCH DUY NHẤT.
 *    Shop không lưu số hợp đồng từ lúc bán, nên mỗi lần khách tới phải đọc
 *    số. Nhưng từ lần thứ hai trở đi, hệ thống ĐIỀN SẴN từ lần nộp trước —
 *    khách khỏi phải nhớ, nhân viên khỏi gõ lại.
 * ============================================================================
 */

export function CollectBillForm({
  branches,
  currentBranchId,
}: {
  branches: { id: string; name: string }[]
  currentBranchId: string
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  const [phone, setPhone] = useState("")
  const [cus, setCus] = useState<any>(null)
  const [looking, setLooking] = useState(false)

  const [company, setCompany] = useState("")
  const [contract, setContract] = useState("")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<"CASH" | "TRANSFER">("CASH")
  const [branchId, setBranchId] = useState(currentBranchId)
  const [note, setNote] = useState("")
  const [err, setErr] = useState("")

  /* Tra khách khi gõ đủ số — và ĐIỀN SẴN từ lần nộp trước */
  useEffect(() => {
    const p = phone.replace(/\D/g, "")
    if (p.length < 9) {
      setCus(null)
      return
    }
    setLooking(true)
    const t = setTimeout(async () => {
      const r: any = await lookupCustomerForBill(p)
      setCus(r)
      if (r?.found && r.last) {
        // Lần trước nộp cho công ty nào, hợp đồng nào → điền luôn
        if (!company) setCompany(r.last.financeCompany ?? "")
        if (!contract) setContract(r.last.contractNumber ?? "")
      }
      setLooking(false)
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone])

  const amountNum = parseVND(amount)

  function submit() {
    setErr("")
    if (!cus?.found) {
      return setErr(
        "Không tìm thấy khách với số này. Thu hộ chỉ làm cho khách đã mua hàng tại shop."
      )
    }
    if (!company) return setErr("Chọn công ty tài chính cần nộp")
    if (!contract.trim()) return setErr("Nhập số hợp đồng — hỏi khách hoặc xem trên app của họ")
    if (amountNum <= 0) return setErr("Nhập số tiền khách đưa")

    start(async () => {
      const r: any = await collectBill({
        customerId: cus.customer.id,
        financeCompany: company,
        contractNumber: contract.trim(),
        amount: amountNum,
        method,
        branchId,
        note: note.trim() || undefined,
      })
      if (r?.error) return setErr(r.error)
      // Thu xong mở thẳng phiếu in cho khách
      router.push(`/thu-ho/${r.id}/phieu`)
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
      <div className="flex items-center gap-2">
        <Link
          href="/thu-ho"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <HandCoins className="h-5 w-5 text-primary" /> Thu hộ trả góp
          </h1>
          <p className="text-xs text-muted-foreground">
            Shop thu giúp rồi nộp cho công ty tài chính · không thu phí
          </p>
        </div>
      </div>

      {/* 1. Khách */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">1 · Khách hàng</p>
        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Số điện thoại <span className="text-red-600">*</span>
        </label>
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ""))}
          placeholder="09xxxxxxxx"
          inputMode="numeric"
          autoFocus
          className="mt-1 h-11 text-lg font-semibold tabular"
        />

        {looking && (
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" /> Đang tra…
          </p>
        )}

        {!looking && cus?.found && (
          <div className="mt-2 rounded-lg border-2 border-emerald-300 bg-emerald-50 p-2.5">
            <p className="text-sm font-bold text-emerald-900">
              ✅ {cus.customer.name || "(chưa có tên)"} · {cus.customer.phone}
            </p>

            {cus.history?.length > 0 && (
              <div className="mt-2">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                  <History className="h-3 w-3" /> Đã nộp hộ {cus.history.length} lần trước:
                </p>
                <ul className="mt-1 space-y-0.5">
                  {cus.history.slice(0, 3).map((h: any) => (
                    <li key={h.id} className="text-[11px] text-emerald-900">
                      {new Date(h.collectedAt).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}{" "}
                      · {h.financeCompany}
                      {h.contractNumber && ` · HĐ ${h.contractNumber}`} ·{" "}
                      {formatVND(h.amount)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {!looking && cus?.found === false && phone.replace(/\D/g, "").length >= 9 && (
          <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
            ⚠ Không tìm thấy khách với số này. Thu hộ chỉ làm cho khách đã mua
            hàng tại shop — kiểm tra lại số điện thoại.
          </p>
        )}
      </Card>

      {/* 2. Khoản nộp */}
      <Card className="p-4">
        <p className="mb-3 text-sm font-semibold">2 · Nộp cho ai</p>

        <label className="text-xs font-semibold uppercase text-muted-foreground">
          Công ty tài chính <span className="text-red-600">*</span>
        </label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {FINANCE_COMPANIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCompany(c)}
              className={cn(
                "h-11 rounded-lg border-2 px-3 text-sm font-bold transition",
                company === c
                  ? `${financeCls(c)} ring-2 ring-primary/50`
                  : "border-gray-200 bg-white text-gray-600"
              )}
            >
              {c}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-xs font-semibold uppercase text-muted-foreground">
          Số hợp đồng <span className="text-red-600">*</span>
        </label>
        <Input
          value={contract}
          onChange={(e) => setContract(e.target.value.toUpperCase())}
          placeholder="Khách đọc số hợp đồng"
          className="mt-1 h-11 font-mono text-lg"
        />
        <p className="mt-1 text-[11px] text-amber-800">
          ⚠ Gõ đúng từng ký tự. Đây là mắt xích duy nhất nối tiền với khoản vay
          của khách — sai một số là nộp nhầm người, rất khó gỡ.
        </p>
        {cus?.last?.contractNumber && contract !== cus.last.contractNumber && (
          <button
            type="button"
            onClick={() => setContract(cus.last.contractNumber)}
            className="mt-1 text-[11px] font-medium text-primary underline"
          >
            Dùng lại số lần trước: {cus.last.contractNumber}
          </button>
        )}
      </Card>

      {/* 3. Tiền */}
      <Card className="border-primary/40 bg-primary/5 p-4">
        <p className="mb-3 text-sm font-semibold">3 · Tiền khách đưa</p>

        <Input
          value={amount ? formatNumber(parseVND(amount)) : ""}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          inputMode="numeric"
          className="h-12 text-right text-xl font-bold tabular"
        />

        <div className="mt-2 flex gap-2">
          {(
            [
              ["CASH", "Tiền mặt"],
              ["TRANSFER", "Chuyển khoản"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setMethod(v)}
              className={cn(
                "h-11 flex-1 rounded-lg border-2 text-sm font-semibold",
                method === v
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-200 bg-white"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {branches.length > 1 && (
          <div className="mt-3">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Chi nhánh
            </label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="mt-1 h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="mt-3 block text-xs font-semibold uppercase text-muted-foreground">
          Ghi chú
        </label>
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: kỳ tháng 7"
          className="mt-1 h-11"
        />

        <p className="mt-3 rounded-md bg-white px-3 py-2 text-[11px] text-muted-foreground">
          ⓘ Tiền này <b>không phải doanh thu</b> — shop cầm hộ rồi nộp đi. Nhưng
          nó nằm trong két nên có trong đối soát cuối ngày.
        </p>
      </Card>

      {err && (
        <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {err}
        </p>
      )}

      <Button onClick={submit} disabled={pending} size="lg" className="w-full">
        {pending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <HandCoins className="mr-2 h-4 w-4" />
        )}
        {pending
          ? "Đang lưu…"
          : `Thu ${amountNum > 0 ? formatVND(amountNum) : ""} & In phiếu`}
      </Button>

      <div className="h-8" />
    </div>
  )
}
