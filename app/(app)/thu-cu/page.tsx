import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getTradeIns, getTradeInSummary } from "@/actions/trade-in"
import { getMyBranches } from "@/actions/branch"
import { db } from "@/lib/db"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { MobileList, MobileCard, Fab } from "@/components/shared/mobile-ui"
import { QcForm } from "./qc-form"
import { TRADE_IN_STATUS, tradeInStatusMeta } from "@/lib/trade-in-meta"
import { formatVND, formatDateTime, cn } from "@/lib/utils"
import {
  Recycle, Plus, Wrench, AlertTriangle, Printer,
  SlidersHorizontal, ChevronDown, X,
} from "lucide-react"

export const dynamic = "force-dynamic"

const ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "WAREHOUSE", "ACCOUNTING"]
const QC_ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

export default async function ThuCuPage({
  searchParams,
}: {
  searchParams?: { status?: string; branch?: string; from?: string; to?: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!ROLES.includes(role)) redirect("/")
  const canQc = QC_ROLES.includes(role)

  const branches = await getMyBranches()
  const param = searchParams?.branch
  const selectedBranchId =
    param === "all" ? "all" : param && branches.some((b) => b.id === param) ? param : "all"

  const [rows, sum, products] = await Promise.all([
    getTradeIns({
      status: searchParams?.status || undefined,
      branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
      from: searchParams?.from,
      to: searchParams?.to,
    }),
    getTradeInSummary(),
    // Model có IMEI — để kỹ thuật xếp máy chờ phân loại vào đúng chỗ
    db.product.findMany({
      where: { active: true, hasImei: true, sku: { not: "MAY-CU-CHO-PHAN-LOAI" } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true },
    }),
  ])

  // Máy chờ kiểm lên đầu — đó là việc cần làm
  const list = [...rows].sort((a: any, b: any) => {
    const pa = a.status === "PENDING_QC" ? 0 : 1
    const pb = b.status === "PENDING_QC" ? 0 : 1
    return pa - pb || b.waitingDays - a.waitingDays
  })

  const activeCount = [
    searchParams?.status,
    searchParams?.from || searchParams?.to,
    searchParams?.branch,
  ].filter(Boolean).length

  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { ...(searchParams ?? {}), ...patch }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const q = p.toString()
    return q ? `/thu-cu?${q}` : "/thu-cu"
  }

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Recycle className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Thu máy cũ</h1>
            <p className="text-sm text-muted-foreground">
              Mua máy của khách · kiểm tra · mở bán lại
            </p>
          </div>
        </div>
        <Button asChild size="lg" className="hidden md:inline-flex">
          <Link href="/thu-cu/new">
            <Plus className="mr-1 h-4 w-4" /> Thu máy cũ
          </Link>
        </Button>
      </div>

      {/* Con số cần nhìn */}
      {sum && sum.soMay > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
          <Card className="border-amber-300 bg-amber-50 p-3">
            <p className="text-[11px] uppercase text-amber-800">
              <Wrench className="mr-1 inline h-3 w-3" /> Chờ kỹ thuật kiểm
            </p>
            <p className="mt-0.5 text-xl font-bold tabular text-amber-900">
              {sum.soMay} máy
            </p>
          </Card>
          <Card className="p-3">
            <p className="text-[11px] uppercase text-muted-foreground">
              Tiền đang nằm im
            </p>
            <p className="mt-0.5 text-xl font-bold tabular">{formatVND(sum.tongTien)}</p>
            <p className="text-[10px] text-muted-foreground">chưa bán được</p>
          </Card>
          <Card
            className={cn(
              "col-span-2 p-3 lg:col-span-1",
              sum.choLauNhat >= 3 && "border-red-300 bg-red-50"
            )}
          >
            <p className="text-[11px] uppercase text-muted-foreground">
              {sum.choLauNhat >= 3 && (
                <AlertTriangle className="mr-1 inline h-3 w-3 text-red-600" />
              )}
              Chờ lâu nhất
            </p>
            <p className={cn("mt-0.5 text-xl font-bold tabular", sum.choLauNhat >= 3 && "text-red-600")}>
              {sum.choLauNhat} ngày
            </p>
          </Card>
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
            {TRADE_IN_STATUS.map((st) => (
              <Link
                key={st.key}
                href={hrefWith({ status: st.key })}
                className={cn(
                  "inline-flex h-9 items-center rounded-full border px-3 text-xs font-bold",
                  searchParams?.status === st.key ? `${st.cls} ring-2 ring-primary/50` : `${st.cls} opacity-60`
                )}
              >
                {st.label}
              </Link>
            ))}
          </div>
          {activeCount > 0 && (
            <Link href="/thu-cu" className="inline-flex items-center gap-1 text-xs font-medium text-destructive hover:underline">
              <X className="h-3 w-3" /> Xoá bộ lọc
            </Link>
          )}
        </div>
      </details>

      {/* 📱 Thẻ */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <Recycle className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa thu máy cũ nào</p>
          </div>
        }
      >
        {list.map((r: any) => {
          const st = tradeInStatusMeta(r.status)
          return (
            <MobileCard
              key={r.id}
              accent={
                r.status === "PENDING_QC"
                  ? r.waitingDays >= 3
                    ? "border-l-red-500"
                    : "border-l-amber-400"
                  : r.status === "READY"
                  ? "border-l-emerald-500"
                  : "border-l-stone-300"
              }
              title={r.deviceName}
              subtitle={`${r.code} · ${r.imei}`}
              right={
                <>
                  <span className="text-sm font-bold tabular text-primary">
                    {formatVND(r.quotedPrice)}
                  </span>
                  {r.repairCost > 0 && (
                    <p className="text-[10px] text-muted-foreground">
                      +sửa {formatVND(r.repairCost)}
                    </p>
                  )}
                </>
              }
              badges={
                <>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", st.cls)}>
                    {st.label}
                  </span>
                  {r.status === "PENDING_QC" && r.waitingDays > 0 && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      chờ {r.waitingDays} ngày
                    </span>
                  )}
                </>
              }
              meta={
                <>
                  {r.customerName || "khách"} · {r.customerPhone}
                  <Link href={`/thu-cu/${r.id}/phieu`} className="float-right font-medium text-primary underline">
                    Phiếu
                  </Link>
                </>
              }
            >
              {canQc && r.status === "PENDING_QC" && (
                <QcForm
                  id={r.id}
                  code={r.code}
                  deviceName={r.deviceName}
                  quotedPrice={r.quotedPrice}
                  condition={r.condition}
                  needProduct={r.needProduct}
                  products={products}
                />
              )}
            </MobileCard>
          )
        })}
      </MobileList>

      {/* 💻 Bảng */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Mã phiếu</th>
                <th className="px-4 py-3 font-medium">Máy</th>
                <th className="px-4 py-3 font-medium">Khách</th>
                <th className="px-4 py-3 text-right font-medium">Giá thu</th>
                <th className="px-4 py-3 text-right font-medium">Giá vốn</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Thu lúc</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    Chưa thu máy cũ nào
                  </td>
                </tr>
              )}
              {list.map((r: any) => {
                const st = tradeInStatusMeta(r.status)
                return (
                  <tr
                    key={r.id}
                    className={cn(
                      "border-t align-top hover:bg-secondary/30",
                      r.status === "PENDING_QC" && r.waitingDays >= 3 && "bg-red-50/50"
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.deviceName}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{r.imei}</p>
                      {r.condition && (
                        <p className="text-[11px] text-muted-foreground">{r.condition}</p>
                      )}
                      {canQc && r.status === "PENDING_QC" && (
                        <QcForm
                          id={r.id}
                          code={r.code}
                          deviceName={r.deviceName}
                          quotedPrice={r.quotedPrice}
                          condition={r.condition}
                          needProduct={r.needProduct}
                          products={products}
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.customerName || "—"}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{r.customerPhone}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        CCCD {r.customerIdCard}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular">
                      {formatVND(r.quotedPrice)}
                    </td>
                    <td className="px-4 py-3 text-right tabular">
                      {r.repairCost > 0 ? (
                        <>
                          <b className="text-primary">{formatVND(r.costPrice)}</b>
                          <p className="text-[10px] text-muted-foreground">
                            +{formatVND(r.repairCost)} sửa
                          </p>
                        </>
                      ) : (
                        formatVND(r.costPrice)
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold", st.cls)}>
                        {st.label}
                      </span>
                      {r.status === "PENDING_QC" && r.waitingDays > 0 && (
                        <p className={cn("mt-0.5 text-[10px] font-bold", r.waitingDays >= 3 ? "text-red-600" : "text-amber-700")}>
                          chờ {r.waitingDays} ngày
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(r.createdAt)}
                      <br />
                      {r.staffName}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/thu-cu/${r.id}/phieu`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <Printer className="h-3 w-3" /> Phiếu
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Fab href="/thu-cu/new" label="Thu máy cũ" />
      <div className="h-24 md:hidden" />
    </div>
  )
}
