import Link from "next/link"
import { getCustomerDebts } from "@/actions/debt"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SEGMENT_META } from "@/lib/customer-segment"
import { formatVND, cn } from "@/lib/utils"
import { DebtClient } from "./debt-client"
import {
  Wallet,
  AlertTriangle,
  Clock,
  Users,
  Building2,
  CalendarX,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * SỔ CÔNG NỢ KHÁCH HÀNG — khu kiểm soát, giục nợ, CHỐNG THẤT THOÁT
 *
 * ⚠️ Vì sao trang này quan trọng hơn sổ công nợ NCC rất nhiều:
 *
 *   Nợ NCC   → ANH giữ tiền. Quên trả = mất uy tín, NCC sẽ nhắc.
 *   Nợ KHÁCH → KHÁCH giữ máy. Quên đòi = MẤT TRẮNG. Không ai nhắc hộ anh.
 *
 *   Điện thoại thanh khoản cực nhanh. Khách cầm máy 15 triệu đi rồi biến mất
 *   → hôm sau nó nằm ở tiệm cầm đồ. Anh mất 15 triệu TIỀN VỐN.
 *
 * Trang này trả lời đúng 1 câu: "Ai đang nợ tôi, và ai đang quá hạn?"
 */

type SearchParams = { filter?: "all" | "overdue" | "duesoon" | "finance" }

export default async function DebtsPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const filter = searchParams.filter ?? "all"
  const res = await getCustomerDebts({ filter })

  if (res.error) {
    return (
      <div className="p-4 md:p-6">
        <Card className="border-destructive/30 bg-destructive/5 p-8 text-center">
          <p className="font-semibold text-destructive">{res.error}</p>
        </Card>
      </div>
    )
  }

  const { rows, summary } = res
  if (!summary) return null

  const tab = (key: string, label: string, count?: number) => (
    <Link
      key={key}
      href={key === "all" ? "/debts" : `/debts?filter=${key}`}
      className={cn(
        "rounded-full border px-3.5 py-1.5 text-xs font-semibold transition",
        filter === key
          ? "border-primary bg-primary text-primary-foreground"
          : "hover:bg-secondary"
      )}
    >
      {label}
      {count !== undefined && count > 0 && ` (${count})`}
    </Link>
  )

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <Wallet className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Công nợ khách hàng</h1>
          <p className="text-sm text-muted-foreground">
            Ai đang nợ · Ai quá hạn · Giục nợ trước khi mất trắng
          </p>
        </div>
      </div>

      {/* ===== CẢNH BÁO ĐỎ — NỢ QUÁ HẠN ===== */}
      {summary.overdueDebt > 0 && (
        <Card className="mb-5 border-red-300 bg-red-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="flex-1">
              <p className="font-bold text-red-800">
                ⛔ NỢ QUÁ HẠN: {formatVND(summary.overdueDebt)} ·{" "}
                {summary.overdueCount} đơn
              </p>
              <p className="mt-0.5 text-sm text-red-700">
                Những khách này <b>không mua nợ tiếp được</b> cho tới khi trả
                xong. Gọi giục ngay — nợ càng lâu càng khó đòi.
              </p>
            </div>
            <Button asChild size="sm" variant="destructive">
              <Link href="/debts?filter=overdue">Xem danh sách →</Link>
            </Button>
          </div>
        </Card>
      )}

      {/* ===== 5 CHỈ SỐ ===== */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Card className="p-4">
          <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
            <Wallet className="h-3 w-3" /> Khách đang nợ
          </p>
          <p className="mt-1 text-xl font-bold tabular text-primary">
            {formatVND(summary.totalDebt)}
          </p>
        </Card>

        <Card
          className={cn(
            "p-4",
            summary.overdueDebt > 0 && "border-red-300 bg-red-50/60"
          )}
        >
          <p
            className={cn(
              "flex items-center gap-1 text-xs uppercase",
              summary.overdueDebt > 0 ? "text-red-800" : "text-muted-foreground"
            )}
          >
            <AlertTriangle className="h-3 w-3" /> Quá hạn
          </p>
          <p
            className={cn(
              "mt-1 text-xl font-bold tabular",
              summary.overdueDebt > 0 && "text-red-700"
            )}
          >
            {formatVND(summary.overdueDebt)}
          </p>
        </Card>

        <Card
          className={cn(
            "p-4",
            summary.dueSoonDebt > 0 && "border-amber-300 bg-amber-50/60"
          )}
        >
          <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
            <Clock className="h-3 w-3" /> Sắp đến hạn
          </p>
          <p className="mt-1 text-xl font-bold tabular">
            {formatVND(summary.dueSoonDebt)}
          </p>
        </Card>

        <Card className="p-4">
          <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
            <Users className="h-3 w-3" /> Số người nợ
          </p>
          <p className="mt-1 text-xl font-bold tabular">
            {summary.debtorCount}
          </p>
        </Card>

        <Card className="border-slate-300 bg-slate-50/60 p-4">
          <p className="flex items-center gap-1 text-xs uppercase text-slate-700">
            <Building2 className="h-3 w-3" /> Cty tài chính
          </p>
          <p className="mt-1 text-xl font-bold tabular text-slate-700">
            {formatVND(summary.financeDebt)}
          </p>
          <p className="mt-0.5 text-[10px] text-slate-600">
            CTY nợ shop — không phải khách
          </p>
        </Card>
      </div>

      {/* ===== CẢNH BÁO: NỢ KHÔNG CÓ HẠN TRẢ ===== */}
      {summary.noDueDateCount > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50/60 p-3">
          <p className="flex items-center gap-2 text-sm text-amber-900">
            <CalendarX className="h-4 w-4 shrink-0" />
            <span>
              <b>{summary.noDueDateCount} khoản nợ KHÔNG CÓ HẠN TRẢ.</b> Nợ
              không hạn là nợ dễ mất nhất — không có mốc nào để giục, và hệ thống
              không sinh việc đòi nợ được. Hãy đặt hạn trả cho từng khoản.
            </span>
          </p>
        </Card>
      )}

      {/* ===== TAB LỌC ===== */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {tab("all", "Tất cả")}
        {tab("overdue", "⛔ Quá hạn", summary.overdueCount)}
        {tab("duesoon", "⏰ Sắp đến hạn")}
        {tab("finance", "🏦 Cty tài chính", summary.financeCount)}
      </div>

      {/* ===== BẢNG ===== */}
      <DebtClient rows={rows as any} />
    </div>
  )
}