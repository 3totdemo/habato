import Link from "next/link"
import {
  getSalesReport,
  getTopProducts,
  getStaffPerformance,
} from "@/actions/reports"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatVND } from "@/lib/utils"
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  TrendingUp,
  Package,
  Users,
} from "lucide-react"
import { ExportButton } from "./export-button"

export const dynamic = "force-dynamic"

/**
 * Báo cáo bán hàng chi tiết
 * - Filter theo khoảng ngày qua URL query (?range=today/week/month/30days)
 * - 4 KPI: Lãi gộp / Doanh thu / Giá vốn / Số đơn
 * - Top 10 model + Hiệu quả nhân viên
 * - Nút Xuất CSV chi tiết từng máy đã bán
 */

type SearchParams = {
  from?: string
  to?: string
  range?: "today" | "week" | "month" | "30days"
}

// Tính date range dựa vào URL params
function getDateRange(sp: SearchParams): {
  from: Date
  to: Date
  label: string
} {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)

  // Custom range (from-to)
  if (sp.from && sp.to) {
    return {
      from: new Date(sp.from),
      to: new Date(sp.to + "T23:59:59"),
      label: "Tuỳ chỉnh",
    }
  }

  const range = sp.range || "week"

  if (range === "today") {
    return { from: start, to: end, label: "Hôm nay" }
  }
  if (range === "week") {
    const from = new Date(start)
    from.setDate(from.getDate() - 6)
    return { from, to: end, label: "7 ngày qua" }
  }
  if (range === "month") {
    const from = new Date(start)
    from.setDate(1)
    return { from, to: end, label: "Tháng này" }
  }
  // Default: 30days
  const from = new Date(start)
  from.setDate(from.getDate() - 29)
  return { from, to: end, label: "30 ngày qua" }
}

export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  const { from, to, label } = getDateRange(searchParams)

  const report = await getSalesReport(from, to)
  const topProducts = await getTopProducts(from, to, 10)
  const staff = await getStaffPerformance(from, to)

  const currentRange = searchParams.range || "week"

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <BarChart3 className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-bold">Báo cáo bán hàng</h1>
            <p className="text-sm text-muted-foreground">
              {label} · {from.toLocaleDateString("vi-VN")} →{" "}
              {to.toLocaleDateString("vi-VN")}
            </p>
          </div>
        </div>
        <ExportButton
          fromISO={from.toISOString()}
          toISO={to.toISOString()}
          label={label}
        />
      </div>

      {/* Quick range buttons */}
      <Card className="p-4 mb-6">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-muted-foreground flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Khoảng thời gian:
          </span>
          <Button
            asChild
            size="sm"
            variant={currentRange === "today" ? "default" : "outline"}
          >
            <Link href="/reports/sales?range=today">Hôm nay</Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant={currentRange === "week" ? "default" : "outline"}
          >
            <Link href="/reports/sales?range=week">7 ngày qua</Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant={currentRange === "month" ? "default" : "outline"}
          >
            <Link href="/reports/sales?range=month">Tháng này</Link>
          </Button>
          <Button
            asChild
            size="sm"
            variant={currentRange === "30days" ? "default" : "outline"}
          >
            <Link href="/reports/sales?range=30days">30 ngày qua</Link>
          </Button>
        </div>
      </Card>

      {/* 4 KPI */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Lãi gộp - nổi bật */}
        <Card className="p-5 border-primary/40 bg-primary/5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">Lãi gộp</p>
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <p className="text-3xl font-bold mt-2 text-primary tabular">
            {formatVND(report.grossProfit)}
          </p>
          <p className="text-xs mt-1 text-muted-foreground">
            Biên lãi {report.grossMargin}%
          </p>
        </Card>

        {/* KPI 2: Doanh thu */}
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Doanh thu</p>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(report.totalRevenue)}
          </p>
        </Card>

        {/* KPI 3: Giá vốn */}
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Giá vốn</p>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(report.totalCost)}
          </p>
        </Card>

        {/* KPI 4: Số hoá đơn */}
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Số hoá đơn</p>
          <p className="text-3xl font-bold mt-2 tabular">{report.orderCount}</p>
          <p className="text-xs mt-1 text-muted-foreground">
            {report.itemCount} máy bán ra
          </p>
        </Card>
      </div>

      {/* 2 bảng: Top model + Nhân viên */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top 10 model */}
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Package className="h-4 w-4 text-primary" />
            <h2 className="font-semibold">Top 10 model bán chạy</h2>
          </div>

          {topProducts.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p className="text-sm">Chưa có dữ liệu bán hàng trong khoảng này.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-muted-foreground border-b">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Model</th>
                  <th className="py-2 text-right">Số máy</th>
                  <th className="py-2 text-right">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.map((t, i) => (
                  <tr key={t.productId} className="border-t">
                    <td className="py-2 pr-2 text-muted-foreground font-semibold">
                      {i + 1}
                    </td>
                    <td className="py-2">
                      <p className="font-medium">{t.name}</p>
                      <p className="text-xs text-muted-foreground font-mono">
                        {t.sku}
                      </p>
                    </td>
                    <td className="py-2 text-right font-semibold tabular">
                      {t.qty}
                    </td>
                    <td className="py-2 text-right font-semibold tabular text-primary">
                      {formatVND(t.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        {/* Hiệu quả nhân viên */}
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h2 className="font-semibold">Hiệu quả nhân viên</h2>
          </div>

          {staff.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <Users className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p className="text-sm">Chưa có dữ liệu bán hàng.</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-muted-foreground border-b">
                  <th className="py-2">Nhân viên</th>
                  <th className="py-2 text-right">Đơn</th>
                  <th className="py-2 text-right">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {staff.map((s) => (
                  <tr key={s.staffId} className="border-t">
                    <td className="py-2">
                      <p className="font-medium">{s.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {s.role === "OWNER" ? "Chủ shop" : "Thu ngân"}
                      </p>
                    </td>
                    <td className="py-2 text-right font-semibold tabular">
                      {s.orderCount}
                    </td>
                    <td className="py-2 text-right font-semibold tabular text-primary">
                      {formatVND(s.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  )
}