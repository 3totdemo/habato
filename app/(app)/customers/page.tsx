import Link from "next/link"
import { getCustomersPage, getCustomerStats } from "@/actions/customer"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn, formatVND } from "@/lib/utils"
import { ExportExcelButton } from "@/components/shared/export-excel-button"
import { SEGMENT_META } from "@/lib/customer-segment"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import {
  Users,
  Plus,
  Search,
  Phone,
  Cake,
  AlertTriangle,
  Crown,
  ClipboardCheck,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * DANH SÁCH KHÁCH HÀNG — bản CRM
 *
 * 🔄 SỬA 13/07/2026 — sau khi nhập 23.624 khách cũ:
 *
 *   TRƯỚC: lấy 200 khách rồi tính MỌI thống kê trên mảng 200 dòng đó.
 *          → "Tổng khách 200" · "Nguy cơ rời bỏ 1" · "Hồ sơ đầy đủ 1%"
 *          Tất cả đều SAI, và sai theo hướng nguy hiểm: chủ shop tưởng
 *          chỉ có 1 khách sắp mất, trong khi thật ra có hàng nghìn.
 *
 *   SAU:   • Thống kê ĐẾM THẲNG TRÊN DATABASE (getCustomerStats)
 *          • Danh sách PHÂN TRANG 50 dòng/trang (getCustomersPage)
 *
 *   Bài học: đừng bao giờ tính thống kê trên mảng đã bị cắt bởi `take`.
 */

type SearchParams = {
  q?: string
  segment?: string
  incomplete?: string
  page?: string
  from?: string
  to?: string
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const page = Math.max(1, parseInt(searchParams.page || "1") || 1)

  const [data, stats] = await Promise.all([
    getCustomersPage({
      q: searchParams.q,
      segment: searchParams.segment,
      incompleteOnly: searchParams.incomplete === "1",
      from: searchParams.from,
      to: searchParams.to,
      page,
    }),
    getCustomerStats(),
  ])

  const customers = data.rows
  const filtering = Boolean(
    searchParams.q || searchParams.segment || searchParams.incomplete
  )

  // ⚠️ Số liệu 4 thẻ lấy từ DATABASE, KHÔNG lấy từ mảng đang hiển thị
  const total = stats?.total ?? 0
  const vipCount = stats?.vipCount ?? 0
  const atRiskCount = stats?.atRiskCount ?? 0
  const goodProfiles = stats?.goodProfiles ?? 0
  const goodRate = stats?.goodRate ?? 0
  const totalRevenue = stats?.totalRevenue ?? 0
  // 🔒 CSKH · SALES · KHO: xem được danh sách để chăm sóc, KHÔNG xem tiền
  const canSeeMoney = stats?.canSeeMoney ?? false

  const buildHref = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    // Đổi bộ lọc → luôn quay về trang 1
    const merged: Record<string, any> = { ...searchParams, ...patch, page: undefined }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const s = p.toString()
    return s ? `/customers?${s}` : "/customers"
  }

  const pageHref = (n: number) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries(searchParams)) if (v && k !== "page") p.set(k, String(v))
    if (n > 1) p.set("page", String(n))
    const s = p.toString()
    return s ? `/customers?${s}` : "/customers"
  }

  const activeSeg = searchParams.segment
  const incompleteOn = searchParams.incomplete === "1"

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Users className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Khách hàng</h1>
            <p className="text-sm text-muted-foreground">
              Phân khúc · Chất lượng hồ sơ · Ai cần chăm sóc
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {canSeeMoney && <ExportExcelButton type="customers" />}
          <Button asChild size="lg">
            <Link href="/customers/new">
              <Plus className="mr-1 h-4 w-4" /> Thêm khách hàng
            </Link>
          </Button>
        </div>
      </div>

      {/* ===== 4 CHỈ SỐ — tính trên TOÀN BỘ database ===== */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Tổng khách</p>
          <p className="mt-1 text-2xl font-bold tabular">
            {total.toLocaleString("vi-VN")}
          </p>
          {canSeeMoney && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {formatVND(totalRevenue)} doanh thu
            </p>
          )}
        </Card>

        <Card className="border-amber-300 bg-amber-50/60 p-4">
          <p className="flex items-center gap-1 text-xs uppercase text-amber-800">
            <Crown className="h-3 w-3" /> Khách VIP
          </p>
          <p className="mt-1 text-2xl font-bold tabular text-amber-800">
            {vipCount.toLocaleString("vi-VN")}
          </p>
          <p className="mt-0.5 text-xs text-amber-700">Chủ shop nên tự chăm</p>
        </Card>

        <Card
          className={cn("p-4", atRiskCount > 0 && "border-orange-300 bg-orange-50/60")}
        >
          <p
            className={cn(
              "flex items-center gap-1 text-xs uppercase",
              atRiskCount > 0 ? "text-orange-800" : "text-muted-foreground"
            )}
          >
            <AlertTriangle className="h-3 w-3" /> Nguy cơ rời bỏ
          </p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              atRiskCount > 0 && "text-orange-800"
            )}
          >
            {atRiskCount.toLocaleString("vi-VN")}
          </p>
          <p className="mt-0.5 text-xs text-orange-700">
            {atRiskCount > 0 ? "GỌI NGAY — còn cứu được" : "Không có ai"}
          </p>
        </Card>

        <Card className={cn("p-4", goodRate < 75 && "border-red-300 bg-red-50/60")}>
          <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
            <ClipboardCheck className="h-3 w-3" /> Hồ sơ đầy đủ
          </p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              goodRate < 75 ? "text-red-700" : "text-green-700"
            )}
          >
            {goodRate}%
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {goodProfiles.toLocaleString("vi-VN")}/{total.toLocaleString("vi-VN")} khách đủ thông tin
          </p>
        </Card>
      </div>

      {/* ===== BỘ LỌC PHÂN KHÚC — số đếm lấy từ DATABASE ===== */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        <Link
          href={buildHref({ segment: undefined })}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition",
            !activeSeg
              ? "border-primary bg-primary text-primary-foreground"
              : "hover:bg-secondary"
          )}
        >
          Tất cả ({total.toLocaleString("vi-VN")})
        </Link>

        {(["VIP", "LOYAL", "ACTIVE", "NEW", "AT_RISK", "CHURNED"] as const).map(
          (seg) => {
            const meta = SEGMENT_META[seg]
            const n = stats?.bySegment[seg] ?? 0
            return (
              <Link
                key={seg}
                href={buildHref({ segment: seg })}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition",
                  activeSeg === seg
                    ? "border-primary bg-primary text-primary-foreground"
                    : `${meta.bg} ${meta.color} hover:opacity-80`
                )}
              >
                {meta.icon} {meta.label}
                {n > 0 && ` (${n.toLocaleString("vi-VN")})`}
              </Link>
            )
          }
        )}

        <Link
          href={buildHref({ incomplete: incompleteOn ? undefined : "1" })}
          className={cn(
            "ml-auto rounded-full border px-3 py-1 text-xs font-medium transition",
            incompleteOn
              ? "border-red-500 bg-red-600 text-white"
              : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
          )}
        >
          📋 Hồ sơ còn thiếu
        </Link>
      </div>

      {/* ===== TÌM KIẾM ===== */}
      <DateRangeFilter />

      <form method="GET" className="mb-3 flex gap-2">
        {activeSeg && <input type="hidden" name="segment" value={activeSeg} />}
        {incompleteOn && <input type="hidden" name="incomplete" value="1" />}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={searchParams.q || ""}
            placeholder="Tìm theo SĐT hoặc tên khách..."
            className="pl-10"
          />
        </div>
        <Button type="submit" variant="outline">
          Tìm
        </Button>
      </form>

      {/* ===== Dòng tóm tắt kết quả ===== */}
      <p className="mb-3 text-xs text-muted-foreground">
        {filtering ? (
          <>
            Tìm thấy <b className="text-foreground">{data.total.toLocaleString("vi-VN")}</b> khách
            {" · "}
          </>
        ) : null}
        Hiển thị{" "}
        <b className="text-foreground">
          {customers.length > 0
            ? `${((data.page - 1) * 50 + 1).toLocaleString("vi-VN")}–${(
                (data.page - 1) * 50 +
                customers.length
              ).toLocaleString("vi-VN")}`
            : "0"}
        </b>{" "}
        trong tổng {data.total.toLocaleString("vi-VN")} · Trang {data.page}/
        {data.totalPages}
      </p>

      {/* 📱 ĐIỆN THOẠI — thẻ dọc */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Không tìm thấy khách nào</p>
          </div>
        }
      >
        {customers.map((c) => {
          const meta =
            SEGMENT_META[c.segment as keyof typeof SEGMENT_META] ??
            SEGMENT_META.NEW
          const weak = c.profileScore < 75
          return (
            <MobileCard
              key={c.id}
              href={`/customers/${c.id}`}
              accent={weak ? "border-l-amber-400" : "border-l-emerald-500"}
              title={c.name || "(chưa có tên)"}
              subtitle={c.phone}
              right={
                canSeeMoney ? (
                  <>
                    <span className="text-sm font-bold tabular text-primary">
                      {formatVND(c.totalSpent)}
                    </span>
                    <p className="text-[11px] text-muted-foreground">
                      {c.orderCount} đơn
                    </p>
                  </>
                ) : (
                  <span className="text-sm font-bold tabular">
                    {c.orderCount}
                    <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                      đơn
                    </span>
                  </span>
                )
              }
              badges={
                <>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold",
                      meta.bg,
                      meta.color
                    )}
                  >
                    {meta.label}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold",
                      weak
                        ? "bg-red-100 text-red-700"
                        : "bg-emerald-100 text-emerald-700"
                    )}
                  >
                    Hồ sơ {c.profileScore}%
                  </span>
                  {(c as any).points > 0 && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      🎁 {(c as any).points} điểm
                    </span>
                  )}
                </>
              }
              meta={
                c.lastOrderAt ? (
                  <>
                    Mua gần nhất:{" "}
                    {c.lastOrderAt.toLocaleDateString("vi-VN", {
                      timeZone: "Asia/Ho_Chi_Minh",
                    })}
                  </>
                ) : (
                  <span className="text-amber-700">Chưa mua lần nào</span>
                )
              }
            />
          )
        })}
      </MobileList>

      {/* 💻 MÁY TÍNH — bảng đầy đủ */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Khách hàng</th>
              <th className="px-4 py-3 font-medium">Liên hệ</th>
              <th className="px-4 py-3 text-right font-medium">Số đơn</th>
              <th className="px-4 py-3 text-right font-medium">Điểm</th>
              {canSeeMoney && (
                <th className="px-4 py-3 text-right font-medium">Tổng chi</th>
              )}
              <th className="px-4 py-3 font-medium">Mua gần nhất</th>
              <th className="px-4 py-3 text-center font-medium">Hồ sơ</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {customers.length === 0 ? (
              <tr>
                <td colSpan={canSeeMoney ? 8 : 7} className="px-4 py-12 text-center text-muted-foreground">
                  <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  <p>
                    {searchParams.q
                      ? `Không tìm thấy khách với "${searchParams.q}"`
                      : activeSeg || incompleteOn
                      ? "Không có khách nào trong nhóm này."
                      : "Chưa có khách hàng nào."}
                  </p>
                </td>
              </tr>
            ) : (
              customers.map((c, i) => {
                const meta =
                  SEGMENT_META[c.segment as keyof typeof SEGMENT_META] ??
                  SEGMENT_META.NEW
                const weak = c.profileScore < 75

                return (
                  <tr
                    key={c.id}
                    className={cn(
                      "border-t transition-colors hover:bg-secondary/30",
                      i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                    )}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <p className="font-medium">
                          {c.name || (
                            <span className="italic text-muted-foreground">
                              (chưa có tên)
                            </span>
                          )}
                        </p>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            meta.bg,
                            meta.color
                          )}
                        >
                          {meta.icon} {meta.label}
                        </span>
                      </div>
                      {c.address && (
                        <p className="mt-0.5 max-w-[240px] truncate text-xs text-muted-foreground">
                          {c.address}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <p className="flex items-center gap-1 font-mono text-xs">
                        <Phone className="h-3 w-3 text-muted-foreground" />
                        {c.phone}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <Cake className="h-3 w-3" />
                        {c.birthday ? (
                          c.birthday.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
                        ) : c.birthdayRefused ? (
                          <span className="italic">khách không cho</span>
                        ) : (
                          <span className="font-medium text-red-600">chưa hỏi</span>
                        )}
                      </p>
                    </td>

                    <td className="px-4 py-3 text-right font-semibold tabular">
                      {c.orderCount}
                    </td>

                    {/* 🆕 ĐIỂM THƯỞNG */}
                    <td className="px-4 py-3 text-right">
                      {(c as any).points > 0 ? (
                        <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold tabular text-amber-900">
                          {(c as any).points}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    {canSeeMoney && (
                      <td className="px-4 py-3 text-right font-semibold tabular text-primary">
                        {formatVND(c.totalSpent)}
                      </td>
                    )}

                    <td className="px-4 py-3 text-xs tabular">
                      {c.lastOrderAt ? (
                        <>
                          <p>{c.lastOrderAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
                          <p
                            className={cn(
                              "mt-0.5",
                              (c.daysSinceLastOrder ?? 0) > 180
                                ? "font-semibold text-orange-600"
                                : "text-muted-foreground"
                            )}
                          >
                            {c.daysSinceLastOrder} ngày trước
                          </p>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-col items-center gap-1">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-secondary">
                          <div
                            className={cn(
                              "h-full",
                              c.profileScore >= 85
                                ? "bg-green-600"
                                : c.profileScore >= 65
                                ? "bg-blue-600"
                                : c.profileScore >= 45
                                ? "bg-amber-500"
                                : "bg-red-500"
                            )}
                            style={{ width: `${c.profileScore}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            "text-[10px] font-bold tabular",
                            weak ? "text-red-600" : "text-muted-foreground"
                          )}
                        >
                          {c.profileScore}%
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right">
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/customers/${c.id}`}>Chi tiết</Link>
                      </Button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
        </div>
      </Card>

      {/* ===== PHÂN TRANG ===== */}
      {data.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button asChild size="sm" variant="outline" disabled={data.page <= 1}>
            <Link href={pageHref(Math.max(1, data.page - 1))}>
              <ChevronLeft className="h-4 w-4" /> Trước
            </Link>
          </Button>

          {/* Nhảy nhanh: 1 … quanh trang hiện tại … cuối */}
          {Array.from(new Set([
            1,
            data.page - 1,
            data.page,
            data.page + 1,
            data.totalPages,
          ]))
            .filter((n) => n >= 1 && n <= data.totalPages)
            .sort((a, b) => a - b)
            .map((n, idx, arr) => (
              <span key={n} className="flex items-center gap-2">
                {idx > 0 && arr[idx - 1] < n - 1 && (
                  <span className="text-xs text-muted-foreground">…</span>
                )}
                <Link
                  href={pageHref(n)}
                  className={cn(
                    "rounded-md border px-3 py-1.5 text-xs font-medium transition",
                    n === data.page
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-secondary"
                  )}
                >
                  {n}
                </Link>
              </span>
            ))}

          <Button
            asChild
            size="sm"
            variant="outline"
            disabled={data.page >= data.totalPages}
          >
            <Link href={pageHref(Math.min(data.totalPages, data.page + 1))}>
              Sau <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}

      {/* ===== GỢI Ý HÀNH ĐỘNG ===== */}
      {(atRiskCount > 0 || goodRate < 75) && (
        <Card className="mt-4 border-amber-300 bg-amber-50/60 p-4">
          <p className="mb-1 text-xs font-bold uppercase text-amber-900">
            Việc nên làm ngay
          </p>
          <ul className="space-y-1 text-sm text-amber-900">
            {atRiskCount > 0 && (
              <li>
                🟠 <b>{atRiskCount.toLocaleString("vi-VN")} khách nguy cơ rời bỏ</b> — im
                lặng 6–12 tháng. Đây là nhóm <b>còn cứu được</b>; quá 12 tháng là mất
                hẳn.{" "}
                <Link
                  href={buildHref({ segment: "AT_RISK" })}
                  className="font-semibold underline"
                >
                  Xem danh sách →
                </Link>
              </li>
            )}
            {goodRate < 75 && (
              <li>
                📋 Chỉ <b>{goodRate}% hồ sơ đầy đủ</b> — nhân viên đang bỏ sót thông tin
                khách lúc bán. Data mất rồi <b>không lấy lại được</b>.{" "}
                <Link
                  href={buildHref({ incomplete: "1" })}
                  className="font-semibold underline"
                >
                  Xem khách thiếu hồ sơ →
                </Link>
              </li>
            )}
          </ul>
        </Card>
      )}
    </div>
  )
}