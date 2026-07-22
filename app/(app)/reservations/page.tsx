import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getReservations, getDepositLiability } from "@/actions/reservation"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { MobileList, MobileCard, FilterSheet, SheetGroup, SheetChip, Fab } from "@/components/shared/mobile-ui"
import { RES_STATUS, resStatusMeta } from "@/lib/reservation-meta"
import { formatVND, cn } from "@/lib/utils"
import { CalendarClock, Plus, Wallet, AlertTriangle, SlidersHorizontal, ChevronDown, X } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * ĐƠN ĐẶT TRƯỚC — /reservations
 *
 * Màn hình này trả lời đúng 3 câu nhân viên hỏi mỗi sáng:
 *   1. Đơn nào quá hạn giữ rồi? (đỏ, lên đầu)
 *   2. Đơn nào có hàng rồi, phải gọi khách? (xanh dương)
 *   3. Shop đang giữ hộ khách bao nhiêu tiền?
 */
export default async function ReservationsPage({
  searchParams,
}: {
  searchParams?: {
    status?: string
    branch?: string
    from?: string
    to?: string
  }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"].includes(role)) redirect("/")

  const [branches, currentBranch] = await Promise.all([
    getMyBranches(),
    getCurrentBranch(),
  ])

  const param = searchParams?.branch
  const selectedBranchId =
    param === "all"
      ? "all"
      : param && branches.some((b) => b.id === param)
      ? param
      : currentBranch?.id ?? "all"

  const status = searchParams?.status || ""

  const [list, lia] = await Promise.all([
    getReservations({
      status: status || undefined,
      branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
      from: searchParams?.from,
      to: searchParams?.to,
    }),
    getDepositLiability(),
  ])

  // Quá hạn lên đầu — đó là việc gấp nhất
  const rows = [...list].sort((a: any, b: any) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1
    return 0
  })

  const activeCount = [
    status,
    searchParams?.from || searchParams?.to,
    searchParams?.branch,
  ].filter(Boolean).length

  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { ...(searchParams ?? {}), ...patch }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const q = p.toString()
    return q ? `/reservations?${q}` : "/reservations"
  }

  const canQuick = rows.filter((r: any) => r.status === "READY").length
  const overdue = rows.filter((r: any) => r.isOverdue).length

  const statusChips = (
    <>
      <Link
        href={hrefWith({ status: undefined })}
        className={cn(
          "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-bold transition",
          !status ? "border-primary bg-primary text-primary-foreground" : "border-gray-300"
        )}
      >
        Tất cả
      </Link>
      {RES_STATUS.map((st) => (
        <Link
          key={st.key}
          href={hrefWith({ status: st.key })}
          title={st.next}
          className={cn(
            "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-bold transition",
            status === st.key ? `${st.cls} ring-2 ring-primary/50` : `${st.cls} opacity-60`
          )}
        >
          {st.label}
        </Link>
      ))}
    </>
  )

  const branchChips = (
    <>
      {branches.map((b) => (
        <Link
          key={b.id}
          href={hrefWith({ branch: b.id })}
          className={cn(
            "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition",
            selectedBranchId === b.id
              ? "border-primary bg-primary text-primary-foreground"
              : "border-gray-300"
          )}
        >
          {b.name}
        </Link>
      ))}
      <Link
        href={hrefWith({ branch: "all" })}
        className={cn(
          "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition",
          selectedBranchId === "all"
            ? "border-primary bg-primary text-primary-foreground"
            : "border-gray-300"
        )}
      >
        Tất cả
      </Link>
    </>
  )

  return (
    <div className="p-4 md:p-6">
      {/* Tiêu đề */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Đơn đặt trước</h1>
            <p className="text-sm text-muted-foreground">
              Khách nhắn hỏi · cọc giữ máy · bám sát tới khi mua
            </p>
          </div>
        </div>
        <Button asChild size="lg" className="hidden md:inline-flex">
          <Link href="/reservations/new">
            <Plus className="mr-1 h-4 w-4" /> Tạo đơn đặt
          </Link>
        </Button>
      </div>

      {/* 3 con số phải nhìn mỗi sáng */}
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-3">
        {lia && (
          <Card className="border-violet-300 bg-violet-50 p-3">
            <p className="text-[11px] uppercase text-violet-800">
              <Wallet className="mr-1 inline h-3 w-3" />
              Đang giữ hộ khách
            </p>
            <p className="mt-0.5 text-xl font-bold tabular text-violet-900">
              {formatVND(lia.dangGiu)}
            </p>
            <p className="text-[10px] text-violet-700">
              {lia.soDon} đơn · KHÔNG phải doanh thu
            </p>
          </Card>
        )}

        <Card className={cn("p-3", canQuick > 0 && "border-blue-300 bg-blue-50")}>
          <p className="text-[11px] uppercase text-muted-foreground">
            Có hàng — chờ gọi khách
          </p>
          <p className="mt-0.5 text-xl font-bold tabular">{canQuick}</p>
        </Card>

        <Card
          className={cn(
            "col-span-2 p-3 lg:col-span-1",
            overdue > 0 && "border-red-300 bg-red-50"
          )}
        >
          <p className="text-[11px] uppercase text-muted-foreground">
            {overdue > 0 && <AlertTriangle className="mr-1 inline h-3 w-3 text-red-600" />}
            Quá hạn giữ
          </p>
          <p
            className={cn(
              "mt-0.5 text-xl font-bold tabular",
              overdue > 0 && "text-red-600"
            )}
          >
            {overdue}
          </p>
        </Card>
      </div>

      {/* 📱 Bộ lọc trượt đáy */}
      <div className="mb-3 md:hidden">
        <FilterSheet activeCount={activeCount} onClear="/reservations">
          <DateRangeFilter defaultLabel="Tất cả thời gian" />
          <SheetGroup label="Trạng thái">{statusChips}</SheetGroup>
          {branches.length > 1 && (
            <SheetGroup label="Chi nhánh">{branchChips}</SheetGroup>
          )}
        </FilterSheet>
      </div>

      {/* 💻 Bộ lọc đóng/mở */}
      <details open={activeCount > 0} className="group mb-4 hidden md:block">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border bg-card px-3 py-2 hover:bg-secondary/50">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium">Bộ lọc</span>
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
              {activeCount} đang bật
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              trạng thái · thời gian · chi nhánh
            </span>
          )}
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition group-open:rotate-180" />
        </summary>
        <div className="mt-2 space-y-3 rounded-lg border bg-card p-3">
          <DateRangeFilter defaultLabel="Tất cả thời gian" />
          <div className="flex flex-wrap gap-1.5">{statusChips}</div>
          {branches.length > 1 && (
            <div className="flex flex-wrap gap-1.5">{branchChips}</div>
          )}
          {activeCount > 0 && (
            <Link
              href="/reservations"
              className="inline-flex items-center gap-1 text-xs font-medium text-destructive hover:underline"
            >
              <X className="h-3 w-3" /> Xoá toàn bộ bộ lọc
            </Link>
          )}
        </div>
      </details>

      {/* 📱 Thẻ dọc */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <CalendarClock className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa có đơn đặt nào</p>
          </div>
        }
      >
        {rows.map((r: any) => {
          const st = resStatusMeta(r.status)
          return (
            <MobileCard
              key={r.id}
              href={`/reservations/${r.id}`}
              accent={
                r.isOverdue
                  ? "border-l-red-500"
                  : r.status === "READY"
                  ? "border-l-blue-500"
                  : st.open
                  ? "border-l-violet-500"
                  : "border-l-stone-300"
              }
              title={r.wantNote}
              subtitle={r.code}
              right={
                r.depositLeft > 0 ? (
                  <>
                    <span className="text-sm font-bold tabular text-violet-700">
                      {formatVND(r.depositLeft)}
                    </span>
                    <p className="text-[10px] text-muted-foreground">đã cọc</p>
                  </>
                ) : null
              }
              badges={
                <>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", st.cls)}>
                    {st.label}
                  </span>
                  {r.isOverdue && (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                      QUÁ HẠN GIỮ
                    </span>
                  )}
                </>
              }
              meta={
                <>
                  {r.customerName || "khách"} · {r.customerPhone}
                  {r.holdUntil && (
                    <span className="float-right">
                      giữ tới{" "}
                      {new Date(r.holdUntil).toLocaleDateString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>
                  )}
                </>
              }
            />
          )
        })}
      </MobileList>

      {/* 💻 Bảng */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Mã đơn</th>
                <th className="px-4 py-3 font-medium">Khách muốn mua</th>
                <th className="px-4 py-3 font-medium">Khách</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 text-right font-medium">Giá báo</th>
                <th className="px-4 py-3 text-right font-medium">Đã cọc</th>
                <th className="px-4 py-3 font-medium">Giữ tới</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-muted-foreground">
                    Chưa có đơn đặt nào
                  </td>
                </tr>
              )}
              {rows.map((r: any) => {
                const st = resStatusMeta(r.status)
                return (
                  <tr
                    key={r.id}
                    className={cn("border-t hover:bg-secondary/30", r.isOverdue && "bg-red-50/50")}
                  >
                    <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.wantNote}</p>
                      {r.unitId && (
                        <p className="text-[11px] text-blue-700">🔒 đã giữ máy</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.customerName || "—"}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {r.customerPhone}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-bold", st.cls)}>
                        {st.label}
                      </span>
                      {r.isOverdue && (
                        <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                          QUÁ HẠN
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular">
                      {r.quotedPrice > 0 ? (
                        formatVND(r.quotedPrice)
                      ) : r.quotedNote ? (
                        <span className="text-xs font-medium not-italic">
                          {r.quotedNote}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular text-violet-700">
                      {r.depositLeft > 0 ? formatVND(r.depositLeft) : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {r.holdUntil
                        ? new Date(r.holdUntil).toLocaleDateString("vi-VN", {
                            timeZone: "Asia/Ho_Chi_Minh",
                          })
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/reservations/${r.id}`}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        Chi tiết
                      </Link>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Fab href="/reservations/new" label="Tạo đơn đặt" />
      <div className="h-24 md:hidden" />
    </div>
  )
}
