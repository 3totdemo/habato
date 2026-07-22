import Link from "next/link"
import { db } from "@/lib/db"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatVND } from "@/lib/utils"
import {
  ArrowLeft,
  TrendingUp,
  AlertTriangle,
  Package,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Báo cáo lãi/lỗ theo model
 * - Model nào bán rồi mà biên lãi <10% → cảnh báo vàng
 * - Model nào bán lỗ (âm) → cảnh báo đỏ, cần review giá vốn/giá bán
 * - Sort tăng dần theo margin (model lỗ nhất lên đầu)
 */

export default async function ProfitReportPage() {
  // Lấy tất cả OrderItem đã bán, kèm giá vốn từng unit
  const items = await db.orderItem.findMany({
    where: {
      order: { type: "SALE" },
    },
    include: {
      product: { select: { id: true, name: true, sku: true } },
      unit: { select: { costPrice: true } },
    },
  })

  // Group theo productId
  type Agg = {
    productId: string
    name: string
    sku: string
    qty: number
    revenue: number
    cost: number
  }
  const map = new Map<string, Agg>()

  for (const item of items) {
    const key = item.productId
    const cost = (item.unit?.costPrice || 0) * item.qty
    const revenue = item.price * item.qty

    const existing = map.get(key)
    if (existing) {
      existing.qty += item.qty
      existing.revenue += revenue
      existing.cost += cost
    } else {
      map.set(key, {
        productId: key,
        name: item.product.name,
        sku: item.product.sku,
        qty: item.qty,
        revenue,
        cost,
      })
    }
  }

  // Tính margin, sort tăng dần (lỗ nhất lên đầu)
  const rows = Array.from(map.values())
    .map((r) => {
      const profit = r.revenue - r.cost
      const margin = r.revenue > 0 ? (profit / r.revenue) * 100 : 0
      return { ...r, profit, margin }
    })
    .sort((a, b) => a.margin - b.margin)

  // Phân loại cảnh báo
  const lossRows = rows.filter((r) => r.margin < 0)
  const lowMarginRows = rows.filter((r) => r.margin >= 0 && r.margin < 10)

  // Tổng
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0)
  const totalCost = rows.reduce((s, r) => s + r.cost, 0)
  const totalProfit = totalRevenue - totalCost
  const totalMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <TrendingUp className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Lãi/lỗ theo model</h1>
            <p className="text-sm text-muted-foreground">
              Phân tích biên lãi từng model đã bán · Cảnh báo model lỗ
            </p>
          </div>
        </div>
      </div>

      {/* Cảnh báo lỗ */}
      {lossRows.length > 0 && (
        <Card className="mb-4 border-destructive/30 bg-destructive/5 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-destructive">
                🔴 {lossRows.length} model đang bán LỖ
              </p>
              <p className="text-sm text-destructive/80 mt-1">
                Kiểm tra lại: giá vốn có chuẩn không, giá bán có quá thấp không, có chương trình giảm giá nào chưa gỡ không.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Cảnh báo lãi thấp */}
      {lowMarginRows.length > 0 && (
        <Card className="mb-4 border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-700">
                🟡 {lowMarginRows.length} model biên lãi thấp (dưới 10%)
              </p>
              <p className="text-sm text-amber-700/80 mt-1">
                Xem xét tăng giá bán hoặc đàm phán lại giá vốn với nhà cung cấp.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Tổng KPI */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">Tổng doanh thu</p>
          <p className="mt-1 text-2xl font-bold tabular">
            {formatVND(totalRevenue)}
          </p>
        </Card>
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">Tổng lãi gộp</p>
          <p className="mt-1 text-2xl font-bold tabular text-primary">
            {formatVND(totalProfit)}
          </p>
        </Card>
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">Biên lãi TB</p>
          <p className="mt-1 text-2xl font-bold tabular">
            {totalMargin.toFixed(1)}%
          </p>
        </Card>
      </div>

      {/* Bảng chi tiết */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">SKU</th>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium text-right">Số máy</th>
              <th className="px-4 py-3 font-medium text-right">Doanh thu</th>
              <th className="px-4 py-3 font-medium text-right">Giá vốn</th>
              <th className="px-4 py-3 font-medium text-right">Lãi gộp</th>
              <th className="px-4 py-3 font-medium text-right">Biên lãi</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  <p>Chưa có dữ liệu bán hàng.</p>
                  <p className="mt-1 text-xs">
                    Vào <Link href="/pos" className="text-primary hover:underline">POS</Link> để bán 1 máy trước.
                  </p>
                </td>
              </tr>
            ) : (
              rows.map((r, i) => {
                const marginColor =
                  r.margin < 0
                    ? "bg-red-100 text-red-700"
                    : r.margin < 10
                    ? "bg-amber-100 text-amber-700"
                    : r.margin < 20
                    ? "bg-blue-100 text-blue-700"
                    : "bg-green-100 text-green-700"

                return (
                  <tr
                    key={r.productId}
                    className={cn(
                      "border-t transition-colors hover:bg-secondary/30",
                      i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {r.sku}
                    </td>
                    <td className="px-4 py-3 font-medium">{r.name}</td>
                    <td className="px-4 py-3 text-right tabular">{r.qty}</td>
                    <td className="px-4 py-3 text-right tabular">
                      {formatVND(r.revenue)}
                    </td>
                    <td className="px-4 py-3 text-right tabular text-muted-foreground">
                      {formatVND(r.cost)}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3 text-right font-semibold tabular",
                        r.profit < 0 ? "text-red-700" : "text-primary"
                      )}
                    >
                      {formatVND(r.profit)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-3 py-1 text-xs font-bold",
                          marginColor
                        )}
                      >
                        {r.margin.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table></div>
      </Card>

      {/* Chú thích màu */}
      <Card className="mt-4 p-4 bg-secondary/30">
        <p className="text-xs font-semibold uppercase text-muted-foreground mb-2">
          📊 Ý nghĩa màu biên lãi
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex items-center rounded-full px-2 py-0.5 bg-red-100 text-red-700 font-bold">
              &lt;0%
            </span>
            LỖ - Cần xử lý ngay
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex items-center rounded-full px-2 py-0.5 bg-amber-100 text-amber-700 font-bold">
              &lt;10%
            </span>
            Lãi thấp
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex items-center rounded-full px-2 py-0.5 bg-blue-100 text-blue-700 font-bold">
              10-20%
            </span>
            Lãi trung bình
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-flex items-center rounded-full px-2 py-0.5 bg-green-100 text-green-700 font-bold">
              &gt;20%
            </span>
            Lãi tốt
          </span>
        </div>
      </Card>
    </div>
  )
}