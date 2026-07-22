import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getBillCollections, getHoldingSummary } from "@/actions/bill-collection"
import { HOLD_ALERT_DAYS } from "@/lib/bill-collection-meta"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { Fab } from "@/components/shared/mobile-ui"
import { BillList } from "./bill-list"
import { formatVND, cn } from "@/lib/utils"
import { HandCoins, Plus, AlertTriangle, Wallet, SlidersHorizontal, ChevronDown, X } from "lucide-react"

export const dynamic = "force-dynamic"

const ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"]
const REMIT_ROLES = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"]

const STATUS = [
  { v: "HOLDING", label: "Chưa nộp", cls: "bg-violet-100 text-violet-800 border-violet-300" },
  { v: "REMITTED", label: "Đã nộp", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  { v: "CANCELLED", label: "Đã huỷ", cls: "bg-gray-200 text-gray-700 border-gray-400" },
]

export default async function ThuHoPage({
  searchParams,
}: {
  searchParams?: { status?: string; branch?: string; from?: string; to?: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!ROLES.includes(role)) redirect("/")
  const canRemit = REMIT_ROLES.includes(role)

  const [branches, currentBranch] = await Promise.all([getMyBranches(), getCurrentBranch()])
  const param = searchParams?.branch
  const selectedBranchId =
    param === "all" ? "all" : param && branches.some((b) => b.id === param) ? param : "all"

  const [rows, sum] = await Promise.all([
    getBillCollections({
      status: searchParams?.status || undefined,
      branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
      from: searchParams?.from,
      to: searchParams?.to,
    }),
    getHoldingSummary(),
  ])

  const activeCount = [searchParams?.status, searchParams?.from || searchParams?.to, searchParams?.branch].filter(Boolean).length
  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { ...(searchParams ?? {}), ...patch }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const q = p.toString()
    return q ? `/thu-ho?${q}` : "/thu-ho"
  }

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <HandCoins className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Thu hộ trả góp</h1>
            <p className="text-sm text-muted-foreground">
              Thu giúp khách rồi nộp cho công ty tài chính · shop không thu phí
            </p>
          </div>
        </div>
        <Button asChild size="lg" className="hidden md:inline-flex">
          <Link href="/thu-ho/new">
            <Plus className="mr-1 h-4 w-4" /> Thu hộ mới
          </Link>
        </Button>
      </div>

      {/* ═══ CON SỐ PHẢI NHÌN MỖI NGÀY ═══ */}
      {sum && (
        <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Card className="border-violet-300 bg-violet-50 p-3">
            <p className="text-[11px] uppercase text-violet-800">
              <Wallet className="mr-1 inline h-3 w-3" /> Đang giữ chưa nộp
            </p>
            <p className="mt-0.5 text-xl font-bold tabular text-violet-900">
              {formatVND(sum.tong)}
            </p>
            <p className="text-[10px] text-violet-700">{sum.soPhieu} phiếu</p>
          </Card>

          <Card className="p-3">
            <p className="text-[11px] uppercase text-muted-foreground">
              Trong đó tiền mặt
            </p>
            <p className="mt-0.5 text-xl font-bold tabular">{formatVND(sum.tienMat)}</p>
            <p className="text-[10px] text-muted-foreground">
              phải có trong két khi đếm
            </p>
          </Card>

          <Card className={cn("p-3", sum.quaHan > 0 && "border-red-400 bg-red-50")}>
            <p className="text-[11px] uppercase text-muted-foreground">
              {sum.quaHan > 0 && <AlertTriangle className="mr-1 inline h-3 w-3 text-red-600" />}
              Quá {HOLD_ALERT_DAYS} ngày chưa nộp
            </p>
            <p className={cn("mt-0.5 text-xl font-bold tabular", sum.quaHan > 0 && "text-red-600")}>
              {sum.quaHan}
            </p>
            {sum.tienQuaHan > 0 && (
              <p className="text-[10px] font-semibold text-red-700">
                {formatVND(sum.tienQuaHan)}
              </p>
            )}
          </Card>

          <Card className="p-3">
            <p className="text-[11px] uppercase text-muted-foreground">Giữ lâu nhất</p>
            <p className={cn("mt-0.5 text-xl font-bold tabular", sum.giuLauNhat >= HOLD_ALERT_DAYS && "text-red-600")}>
              {sum.giuLauNhat} ngày
            </p>
          </Card>
        </div>
      )}

      {sum && sum.quaHan > 0 && (
        <div className="mb-4 rounded-lg border-2 border-red-400 bg-red-50 p-3">
          <p className="text-sm font-bold text-red-900">
            ⚠ Có {sum.quaHan} phiếu giữ quá {HOLD_ALERT_DAYS} ngày chưa nộp —{" "}
            {formatVND(sum.tienQuaHan)}
          </p>
          <p className="mt-0.5 text-xs text-red-800">
            Nộp chậm thì khách bị tính trễ hạn và mất uy tín với shop. Nộp ngay
            rồi đánh dấu vào đây.
          </p>
        </div>
      )}

      {/* Bộ lọc */}
      <details open={activeCount > 0} className="group mb-4">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border bg-card px-3 py-2 hover:bg-secondary/50">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Bộ lọc</span>
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
              {activeCount} đang bật
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">trạng thái · thời gian · chi nhánh</span>
          )}
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition group-open:rotate-180" />
        </summary>
        <div className="mt-2 space-y-3 rounded-lg border bg-card p-3">
          <DateRangeFilter defaultLabel="Tất cả thời gian" />
          <div className="flex flex-wrap gap-1.5">
            <Link
              href={hrefWith({ status: undefined })}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-3 text-xs font-bold",
                !searchParams?.status ? "border-primary bg-primary text-primary-foreground" : "border-gray-300"
              )}
            >
              Tất cả
            </Link>
            {STATUS.map((s) => (
              <Link
                key={s.v}
                href={hrefWith({ status: s.v })}
                className={cn(
                  "inline-flex h-9 items-center rounded-full border px-3 text-xs font-bold",
                  searchParams?.status === s.v ? `${s.cls} ring-2 ring-primary/50` : `${s.cls} opacity-60`
                )}
              >
                {s.label}
              </Link>
            ))}
          </div>
          {branches.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {branches.map((b) => (
                <Link
                  key={b.id}
                  href={hrefWith({ branch: b.id })}
                  className={cn(
                    "inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium",
                    selectedBranchId === b.id ? "border-primary bg-primary text-primary-foreground" : "border-gray-300"
                  )}
                >
                  {b.name}
                </Link>
              ))}
              <Link
                href={hrefWith({ branch: "all" })}
                className={cn(
                  "inline-flex h-9 items-center rounded-full border px-3 text-xs font-medium",
                  selectedBranchId === "all" ? "border-primary bg-primary text-primary-foreground" : "border-gray-300"
                )}
              >
                Tất cả
              </Link>
            </div>
          )}
          {activeCount > 0 && (
            <Link href="/thu-ho" className="inline-flex items-center gap-1 text-xs font-medium text-destructive hover:underline">
              <X className="h-3 w-3" /> Xoá bộ lọc
            </Link>
          )}
        </div>
      </details>

      <BillList rows={rows} canRemit={canRemit} />

      <Fab href="/thu-ho/new" label="Thu hộ mới" />
      <div className="h-24 md:hidden" />
    </div>
  )
}
