import Link from "next/link"
import { getHoldingSummary } from "@/actions/bill-collection"
import { HOLD_ALERT_DAYS } from "@/lib/bill-collection-meta"
import { startOfDayVN, endOfDayVN } from "@/lib/date-range"
import {
  getSalesReport,
  getTopProducts,
  getDailyRevenue,
  getHourlyRevenue,
  getCashFlow, // 🆕 dòng tiền
} from "@/actions/reports"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatVND } from "@/lib/utils"
import {
  DailyRevenueChart,
  HourlyRevenueChart,
} from "@/components/shared/revenue-chart"
import DebtAlertBanner from "@/components/shared/debt-alert-banner"
import CustomerDebtBanner from "@/components/shared/customer-debt-banner"
import {
  TrendingUp,
  TrendingDown,
  Package,
  ShoppingCart,
  BarChart3,
  ArrowRight,
  AlertCircle,
  Clock,
  Wallet,
  Banknote, // 🆕
  Building2, // 🆕
} from "lucide-react"

export const dynamic = "force-dynamic"

export default async function DashboardPage() {
  const now = new Date()

  /* 🔴 SỬA 21/07 — CẮT NGÀY THEO GIỜ VIỆT NAM.
   * Bản cũ dùng setHours() = cắt theo giờ MÁY CHỦ (Vercel chạy UTC), nên
   * "hôm nay" bắt đầu lúc 7h sáng giờ VN. Chủ shop mở Tổng quan lúc 6h sáng
   * thấy ô "Doanh thu hôm nay" vẫn là số của hôm qua. */
  const thuHo = await getHoldingSummary() // 🆕 thu hộ chưa nộp
  const startToday = startOfDayVN(now)
  const endToday = endOfDayVN(now)

  const startYesterday = new Date(startToday)
  startYesterday.setDate(startYesterday.getDate() - 1)
  const endYesterday = new Date(endToday)
  endYesterday.setDate(endYesterday.getDate() - 1)

  const start30Days = new Date(startToday)
  start30Days.setDate(start30Days.getDate() - 30)

  // Chạy tuần tự để tránh timeout connection pool trên Vercel serverless
  const today = await getSalesReport(startToday, endToday)
  const yesterday = await getSalesReport(startYesterday, endYesterday)
  const month = await getSalesReport(start30Days, endToday)
  const topToday = await getTopProducts(startToday, endToday, 5)
  const dailyData = await getDailyRevenue(30)
  const hourlyData = await getHourlyRevenue(30)
  const cash = await getCashFlow(startToday, endToday) // 🆕

  const revDelta =
    yesterday.totalRevenue > 0
      ? Math.round(
          ((today.totalRevenue - yesterday.totalRevenue) /
            yesterday.totalRevenue) *
            100
        )
      : 0
  const profDelta =
    yesterday.grossProfit > 0
      ? Math.round(
          ((today.grossProfit - yesterday.grossProfit) /
            yesterday.grossProfit) *
            100
        )
      : 0

  const peakHour = hourlyData.reduce(
    (max, h) => (h.revenue > max.revenue ? h : max),
    hourlyData[0] || { hour: 0, label: "—", revenue: 0, orderCount: 0 }
  )

  // 🆕 Bán chịu quá tay → cảnh báo
  const cashWarning = cash.revenue > 0 && cash.cashRate < 80

  return (
    <div className="p-4 md:p-6">
      {/* KHÁCH NỢ MÌNH — tiền ở ngoài đường, quên là mất trắng. Đứng TRÊN. */}
      <CustomerDebtBanner />

      {/* MÌNH NỢ NCC — tiền vẫn trong két, NCC sẽ gọi nhắc. Đứng dưới. */}
      <DebtAlertBanner />

      {/* 🆕 THU HỘ CHƯA NỘP — tiền của công ty tài chính đang nằm trong két.
          Để lâu là khách bị tính trễ hạn, và đây là khoảng hở dễ thất thoát
          nhất của cả quy trình. */}
      {thuHo && thuHo.tong > 0 && (
        <Link
          href="/thu-ho?status=HOLDING"
          className={`mb-4 flex flex-wrap items-center gap-2 rounded-lg border-2 px-4 py-3 transition hover:opacity-90 ${
            thuHo.quaHan > 0
              ? "border-red-400 bg-red-50"
              : "border-violet-300 bg-violet-50"
          }`}
        >
          <span className={thuHo.quaHan > 0 ? "text-red-700" : "text-violet-700"}>
            {thuHo.quaHan > 0 ? "⚠" : "💰"}
          </span>
          <span className="text-sm">
            Đang giữ hộ{" "}
            <b className={thuHo.quaHan > 0 ? "text-red-800" : "text-violet-900"}>
              {formatVND(thuHo.tong)}
            </b>{" "}
            tiền trả góp của {thuHo.soPhieu} khách — chưa nộp
            {thuHo.quaHan > 0 && (
              <b className="text-red-700">
                {" "}· {thuHo.quaHan} phiếu quá {HOLD_ALERT_DAYS} ngày
              </b>
            )}
          </span>
          <span className="ml-auto text-xs font-medium underline">Xem →</span>
        </Link>
      )}

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Tổng quan</h1>
          <p className="text-sm text-muted-foreground">
            {now.toLocaleDateString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", // giờ Việt Nam — máy chủ chạy UTC
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>

        <div className="flex gap-2">
          <Button asChild variant="outline" size="lg">
            <Link href="/debts">
              <Wallet className="mr-1 h-4 w-4" /> Sổ nợ khách
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/reports/profit">
              <TrendingUp className="mr-1 h-4 w-4" /> Lãi/lỗ
            </Link>
          </Button>
          <Button asChild size="lg">
            <Link href="/reports/sales">
              <BarChart3 className="mr-2 h-4 w-4" />
              Báo cáo chi tiết
              <ArrowRight className="ml-1 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* ═══════════ 🆕 DÒNG TIỀN HÔM NAY ═══════════
       * Doanh thu ≠ tiền trong két. Bán 100tr mà 40tr bán chịu → két có 60tr.
       * Đặt TRÊN các chỉ số khác: chủ shop cần biết CÓ BAO NHIÊU TIỀN trước khi
       * biết BÁN ĐƯỢC BAO NHIÊU.
       * ══════════════════════════════════════════ */}
      <Card
        className={`mb-6 p-5 ${
          cashWarning
            ? "border-2 border-amber-400 bg-amber-50/70"
            : "border-primary/40 bg-primary/5"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-6">
          {/* TIỀN VÀO KÉT */}
          <div>
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <Banknote className="h-3.5 w-3.5" /> Tiền vào két hôm nay
            </p>
            <p className="mt-1 text-4xl font-bold tabular text-primary">
              {formatVND(cash.cashIn)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Khách trả tại quầy {formatVND(cash.paidAtCounter)}
              {cash.debtCollected > 0 && (
                <> · Thu nợ cũ {formatVND(cash.debtCollected)}</>
              )}
              {cash.refunded > 0 && (
                <> · Hoàn khách −{formatVND(cash.refunded)}</>
              )}
            </p>
          </div>

          {/* DOANH THU (để so sánh) */}
          <div className="text-right">
            <p className="text-xs uppercase text-muted-foreground">
              Doanh thu đã bán
            </p>
            <p className="mt-1 text-2xl font-bold tabular">
              {formatVND(cash.revenue)}
            </p>
            <p
              className={`mt-1 text-xs font-semibold ${
                cashWarning ? "text-amber-700" : "text-muted-foreground"
              }`}
            >
              Thu được {cash.cashRate}% doanh thu
            </p>
          </div>

          {/* KHÁCH ÔM NỢ ĐI */}
          {cash.creditGiven > 0 && (
            <div className="rounded-lg border-2 border-red-300 bg-red-50 px-4 py-2.5">
              <p className="flex items-center gap-1 text-xs font-semibold uppercase text-red-700">
                <Wallet className="h-3 w-3" /> Khách ôm nợ đi hôm nay
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular text-red-700">
                {formatVND(cash.creditGiven)}
              </p>
              <Link
                href="/debts"
                className="text-[11px] text-red-600 hover:underline"
              >
                Xem sổ nợ →
              </Link>
            </div>
          )}

          {/* CTY TÀI CHÍNH */}
          {cash.financePending > 0 && (
            <div className="rounded-lg border border-slate-300 bg-slate-50 px-4 py-2.5">
              <p className="flex items-center gap-1 text-xs font-semibold uppercase text-slate-700">
                <Building2 className="h-3 w-3" /> Cty tài chính giải ngân
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular text-slate-700">
                {formatVND(cash.financePending)}
              </p>
              <p className="text-[11px] text-slate-600">
                Tiền đang trên đường về — không phải nợ xấu
              </p>
            </div>
          )}
        </div>

        {cashWarning && (
          <p className="mt-3 rounded-md bg-amber-100 px-3 py-2 text-xs font-medium text-amber-900">
            ⚠️ Chỉ {cash.cashRate}% doanh thu hôm nay thành tiền mặt. Bán chịu
            nhiều → có lãi trên giấy nhưng hết tiền nhập hàng. Kiểm tra lại ai
            đang cho nợ.
          </p>
        )}
      </Card>

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5 border-primary/40 bg-primary/5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">
              Lãi gộp hôm nay
            </p>
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <p className="text-3xl font-bold mt-2 text-primary tabular">
            {formatVND(today.grossProfit)}
          </p>
          <p
            className={`text-xs mt-1 ${
              profDelta >= 0 ? "text-green-700" : "text-red-700"
            }`}
          >
            {profDelta >= 0 ? "↑" : "↓"} {Math.abs(profDelta)}% vs hôm qua ·
            Biên {today.grossMargin}%
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">Doanh thu</p>
            {revDelta >= 0 ? (
              <TrendingUp className="h-4 w-4 text-green-700" />
            ) : (
              <TrendingDown className="h-4 w-4 text-red-700" />
            )}
          </div>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(today.totalRevenue)}
          </p>
          <p
            className={`text-xs mt-1 ${
              revDelta >= 0 ? "text-green-700" : "text-red-700"
            }`}
          >
            {revDelta >= 0 ? "↑" : "↓"} {Math.abs(revDelta)}% vs hôm qua
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">Số hoá đơn</p>
            <ShoppingCart className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-3xl font-bold mt-2 tabular">{today.orderCount}</p>
          <p className="text-xs mt-1 text-muted-foreground">
            Hôm qua: {yesterday.orderCount}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">Máy bán ra</p>
            <Package className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-3xl font-bold mt-2 tabular">{today.itemCount}</p>
          <p className="text-xs mt-1 text-muted-foreground">
            Hôm qua: {yesterday.itemCount}
          </p>
        </Card>
      </div>

      <Card className="p-5 mb-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Doanh thu &amp; Lãi gộp 30 ngày qua</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Biểu đồ đường · Nhìn xu hướng, phát hiện ngày lỗ
            </p>
          </div>
          <div className="text-right text-xs">
            <p className="text-muted-foreground">30 ngày · Tổng lãi</p>
            <p className="font-bold text-primary tabular">
              {formatVND(month.grossProfit)}
            </p>
          </div>
        </div>

        {dailyData.every((d) => d.revenue === 0) ? (
          <div className="py-16 text-center text-muted-foreground">
            <BarChart3 className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa có dữ liệu bán hàng trong 30 ngày qua.</p>
            <p className="mt-1 text-xs">
              Bắt đầu bán 1 vài hoá đơn để thấy biểu đồ.
            </p>
          </div>
        ) : (
          <DailyRevenueChart data={dailyData} />
        )}
      </Card>

      <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">
            30 ngày qua · Doanh thu
          </p>
          <p className="mt-1 text-xl font-bold tabular">
            {formatVND(month.totalRevenue)}
          </p>
        </Card>
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">
            30 ngày qua · Lãi gộp
          </p>
          <p className="mt-1 text-xl font-bold tabular text-primary">
            {formatVND(month.grossProfit)}
          </p>
        </Card>
        <Card className="p-4 bg-secondary/30">
          <p className="text-xs uppercase text-muted-foreground">
            30 ngày qua · Biên lãi TB
          </p>
          <p className="mt-1 text-xl font-bold tabular">{month.grossMargin}%</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-4">
        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-semibold flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" /> Giờ vàng bán hàng
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                30 ngày qua · Peak: <b>{peakHour.label}</b> (
                {formatVND(peakHour.revenue)})
              </p>
            </div>
          </div>

          {hourlyData.every((h) => h.revenue === 0) ? (
            <div className="py-16 text-center text-muted-foreground">
              <Clock className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p className="text-sm">Chưa có dữ liệu.</p>
            </div>
          ) : (
            <HourlyRevenueChart data={hourlyData} />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold">Top model bán chạy hôm nay</h2>
            <Button asChild size="sm" variant="ghost">
              <Link href="/reports/sales">
                Xem toàn bộ <ArrowRight className="ml-1 h-3 w-3" />
              </Link>
            </Button>
          </div>

          {topToday.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
              <p className="text-sm">Chưa có hoá đơn nào hôm nay.</p>
              <p className="mt-1 text-xs">
                Vào{" "}
                <Link href="/pos" className="text-primary hover:underline">
                  POS
                </Link>{" "}
                để bắt đầu bán hàng.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-muted-foreground border-b">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2">Model</th>
                  <th className="py-2 text-right">Máy</th>
                  <th className="py-2 text-right">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {topToday.map((t, i) => (
                  <tr key={t.productId} className="border-t">
                    <td className="py-3 pr-2 text-muted-foreground font-semibold">
                      #{i + 1}
                    </td>
                    <td className="py-3">
                      <p className="font-medium text-xs">{t.name}</p>
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {t.sku}
                      </p>
                    </td>
                    <td className="py-3 text-right font-semibold tabular">
                      {t.qty}
                    </td>
                    <td className="py-3 text-right font-semibold tabular text-primary text-xs">
                      {formatVND(t.revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </Card>
      </div>

      <Card className="p-4 bg-secondary/30">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold uppercase text-muted-foreground mb-1">
              Về các biểu đồ &amp; chỉ số
            </p>
            <p className="text-sm">
              <b>Tiền vào két</b> = khách trả tại quầy + thu nợ cũ − hoàn tiền.
              Đây là tiền THẬT anh có. <b>Doanh thu</b> là tiền đã bán — có thể
              chưa thu. Hai số này lệch xa → đang bán chịu quá tay.
              <br />
              <b>Lãi gộp</b> = Doanh thu − Giá vốn từng máy (theo{" "}
              <code className="font-mono text-xs bg-secondary px-1 rounded">
                costPrice
              </code>{" "}
              lúc nhập kho). Biên lãi 10-15% là ổn cho di động; dưới 8% cần xem
              lại giá vốn.
              <br />
              <b>Biểu đồ đường:</b> theo dõi doanh thu vs lãi gộp mỗi ngày. 2
              đường lệch xa → biên lãi giảm.
              <br />
              <b>Giờ vàng:</b> giờ bán chạy nhất → xếp lịch nhân viên tại quầy
              giờ đó. Chỉ hiện 7h-22h.
            </p>
          </div>
        </div>
      </Card>
    </div>
  )
}