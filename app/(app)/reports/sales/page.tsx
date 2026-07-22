import Link from "next/link"
import {
  getSalesReport,
  getTopProducts,
  getStaffPerformance,
  getRepairSummary,
  getPaymentMethodReport,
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
  Wrench,
  Wallet,
  Gift,
} from "lucide-react"
import { ExportButton } from "./export-button"
import { auth } from "@/auth"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { getPointsLiability } from "@/actions/points"
import { POINT_VALUE } from "@/lib/points"
import { parseRange } from "@/lib/date-range"

export const dynamic = "force-dynamic"

/**
 * Báo cáo bán hàng chi tiết
 * - Filter theo khoảng ngày qua URL query (?range=today/week/month/30days)
 * - KPI: TỔNG LÃI (bán máy + sửa chữa) / Lãi bán máy / Lãi sửa chữa / Doanh thu / Giá vốn / Số đơn
 * - Top 10 model + Hiệu quả nhân viên
 * - Nút Xuất CSV chi tiết từng máy đã bán
 *
 * 💰 LÃI SỬA CHỮA: tính từ các phiếu Care+ đã ĐÓNG (returnedAt trong kỳ).
 *    Lãi sửa = Σ(cost tiền sửa) − Σ(partsCost linh kiện). Áp cho MỌI phiếu,
 *    kể cả máy lạ và máy shop sửa free (âm — shop chịu). Cộng vào tổng lãi tháng.
 */

type SearchParams = {
  from?: string
  to?: string
}

export default async function SalesReportPage({
  searchParams,
}: {
  searchParams: SearchParams
}) {
  // 🆕 Dùng chung bộ lọc thời gian với các trang khác (?from=&to=).
  //    Bỏ 4 nút cứng today/week/month/30days — giờ có đủ 8 mốc + tuỳ chỉnh.
  const { from, to, label, isDefault } = parseRange(
    searchParams.from,
    searchParams.to,
    30
  )

  // 🔒 VÁ 2 — Chỉ OWNER và Kế toán được thấy LÃI + GIÁ VỐN.
  //    ADMIN, MANAGER chỉ xem doanh thu và sản lượng.
  const session = await auth()
  const role = (session?.user as any)?.role as string
  const canSeeProfit = ["OWNER", "ACCOUNTING"].includes(role)

  const report = await getSalesReport(from, to)
  const topProducts = await getTopProducts(from, to, 10)
  const staff = await getStaffPerformance(from, to)
  const repair = await getRepairSummary(from, to) // 🆕
  const pay = await getPaymentMethodReport(from, to) // 🆕 tiền theo hình thức
  const lia = await getPointsLiability() // 🆕 điểm tồn đọng

  // 💰 Tổng lãi tháng = lãi bán máy + lãi sửa chữa
  const totalProfit = report.grossProfit + repair.profit


  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href={role === "OWNER" ? "/dashboard" : "/pos"}>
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
              {label} · {from.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} →{" "}
              {to.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
            </p>
          </div>
        </div>
        <ExportButton
          fromISO={from.toISOString()}
          toISO={to.toISOString()}
          label={label}
        />
      </div>

      {/* 🆕 BỘ LỌC THỜI GIAN DÙNG CHUNG */}
      <DateRangeFilter defaultLabel="30 ngày qua" />

      {/* KPI — 6 ô, 3 cột trên màn lớn */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* KPI 1: TỔNG LÃI — 🔒 chỉ OWNER + Kế toán */}
        {canSeeProfit && (
        <Card className="p-5 border-primary/40 bg-primary/5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">
              Tổng lãi (bán máy + sửa)
            </p>
            <TrendingUp className="h-4 w-4 text-primary" />
          </div>
          <p className="text-3xl font-bold mt-2 text-primary tabular">
            {formatVND(totalProfit)}
          </p>
          <p className="text-xs mt-1 text-muted-foreground">
            Bán máy {formatVND(report.grossProfit)} + Sửa{" "}
            {formatVND(repair.profit)}
          </p>
        </Card>
        )}

        {/* KPI 2: Lãi bán máy — 🔒 */}
        {canSeeProfit && (
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Lãi bán máy</p>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(report.grossProfit)}
          </p>
          <p className="text-xs mt-1 text-muted-foreground">
            Biên lãi {report.grossMargin}%
          </p>
        </Card>
        )}

        {/* KPI 3: Lãi sửa chữa — 🔒 */}
        {canSeeProfit && (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs uppercase text-muted-foreground">
              Lãi sửa chữa
            </p>
            <Wrench className="h-4 w-4 text-muted-foreground" />
          </div>
          <p
            className={`text-3xl font-bold mt-2 tabular ${
              repair.profit < 0 ? "text-red-600" : ""
            }`}
          >
            {formatVND(repair.profit)}
          </p>
          <p className="text-xs mt-1 text-muted-foreground">
            {repair.count} phiếu · Linh kiện {formatVND(repair.parts)}
          </p>
        </Card>
        )}

        {/* KPI 4: Doanh thu bán máy */}
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">
            Doanh thu bán máy
          </p>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(report.totalRevenue)}
          </p>
          <p className="text-xs mt-1 text-muted-foreground">
            + Tiền sửa {formatVND(repair.revenue)}
          </p>
        </Card>

        {/* KPI 5: Giá vốn — 🔒 */}
        {canSeeProfit && (
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Giá vốn máy</p>
          <p className="text-3xl font-bold mt-2 tabular">
            {formatVND(report.totalCost)}
          </p>
        </Card>
        )}

        {/* KPI 6: Số hoá đơn */}
        <Card className="p-5">
          <p className="text-xs uppercase text-muted-foreground">Số hoá đơn</p>
          <p className="text-3xl font-bold mt-2 tabular">{report.orderCount}</p>
          <p className="text-xs mt-1 text-muted-foreground">
            {report.itemCount} máy bán ra
          </p>
        </Card>
      </div>

      {/* ═══ 🆕 TIỀN VÀO THEO HÌNH THỨC THANH TOÁN ═══
          Cuối ngày đối soát: két bao nhiêu tiền mặt, ngân hàng về bao nhiêu,
          máy quẹt thẻ bao nhiêu. */}
      {pay && (
        <Card className="mb-6 p-4 md:p-5">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Wallet className="h-4 w-4 text-primary" />
              Tiền vào theo hình thức thanh toán
            </h2>
            <span className="text-xs text-muted-foreground">{label}</span>
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            Gồm tiền khách trả khi mua/sửa, trả nợ cũ và <b>tiền cọc nhận trước</b>;
            trừ đi hoàn trả, hoàn cọc và tiền chi cho nhà cung cấp.
            <br />
            <span className="text-violet-700">
              ⓘ Tiền cọc KHÔNG tính vào doanh thu — nhưng có trong cột này vì
              tiền vào két thật. Cột &ldquo;Thực về&rdquo; chính là số phải khớp khi
              đếm két cuối ngày.
            </span>
          </p>

          {/* 📱 Điện thoại: thẻ xếp dọc — bảng 8 cột không đọc nổi */}
          <div className="space-y-2 md:hidden">
            {pay.rows.map((r) => (
              <div key={r.method} className="rounded-lg border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{r.label}</span>
                  <span className="text-lg font-bold tabular text-primary">
                    {formatVND(r.thuc)}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${r.tyLe}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {r.tyLe}%
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                  <span>Bán hàng</span>
                  <span className="text-right tabular">{formatVND(r.banHang)}</span>
                  <span>Thu nợ</span>
                  <span className="text-right tabular">{formatVND(r.thuNo)}</span>
                  {(r as any).nhanCoc > 0 && (
                    <>
                      <span className="text-violet-700">Nhận cọc</span>
                      <span className="text-right tabular text-violet-700">
                        {formatVND((r as any).nhanCoc)}
                      </span>
                    </>
                  )}
                  {r.ra > 0 && (
                    <>
                      <span className="text-red-600">Chi ra</span>
                      <span className="text-right tabular text-red-600">
                        −{formatVND(r.ra)}
                      </span>
                    </>
                  )}
                </div>
              </div>
            ))}
            <div className="flex items-center justify-between rounded-lg border-2 border-primary bg-primary/5 p-3">
              <span className="font-bold">Thực về két</span>
              <span className="text-xl font-bold tabular text-primary">
                {formatVND(pay.tong.thuc)}
              </span>
            </div>
          </div>

          {/* 💻 Máy tính: bảng đầy đủ */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2">Hình thức</th>
                  <th className="py-2 text-right">Bán hàng</th>
                  <th className="py-2 text-right">Thu nợ</th>
                  <th className="py-2 text-right">Nhận cọc</th>
                  <th className="py-2 text-right">Hoàn cọc</th>
                  <th className="py-2 text-right">Thu hộ</th>
                  <th className="py-2 text-right">Nộp CTTC</th>
                  <th className="py-2 text-right">Mua máy cũ</th>
                  <th className="py-2 text-right">Hoàn khách</th>
                  <th className="py-2 text-right">Trả NCC</th>
                  <th className="py-2 text-right">Thực về</th>
                  <th className="py-2 text-right">Tỷ lệ</th>
                </tr>
              </thead>
              <tbody>
                {pay.rows.map((r) => (
                  <tr key={r.method} className="border-t">
                    <td className="py-2.5 font-medium">{r.label}</td>
                    <td className="py-2.5 text-right tabular">{formatVND(r.banHang)}</td>
                    <td className="py-2.5 text-right tabular">{formatVND(r.thuNo)}</td>
                    <td className="py-2.5 text-right tabular text-violet-700">
                      {(r as any).nhanCoc > 0 ? formatVND((r as any).nhanCoc) : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-red-600">
                      {(r as any).hoanCoc > 0 ? `−${formatVND((r as any).hoanCoc)}` : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-sky-700">
                      {(r as any).thuHo > 0 ? formatVND((r as any).thuHo) : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-red-600">
                      {(r as any).nopCTTC > 0 ? `−${formatVND((r as any).nopCTTC)}` : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-red-600">
                      {(r as any).muaMayCu > 0 ? `−${formatVND((r as any).muaMayCu)}` : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-red-600">
                      {r.hoanTien > 0 ? `−${formatVND(r.hoanTien)}` : "—"}
                    </td>
                    <td className="py-2.5 text-right tabular text-red-600">
                      {r.traNCC > 0 ? `−${formatVND(r.traNCC)}` : "—"}
                    </td>
                    <td className="py-2.5 text-right font-bold tabular text-primary">
                      {formatVND(r.thuc)}
                    </td>
                    <td className="py-2.5 text-right tabular text-muted-foreground">
                      {r.tyLe}%
                    </td>
                  </tr>
                ))}
                <tr className="border-t-2 border-primary/40 font-bold">
                  <td className="py-2.5">TỔNG</td>
                  <td className="py-2.5 text-right tabular">{formatVND(pay.tong.banHang)}</td>
                  <td className="py-2.5 text-right tabular">{formatVND(pay.tong.thuNo)}</td>
                  <td className="py-2.5 text-right tabular text-violet-700">
                    {(pay.tong as any).nhanCoc > 0 ? formatVND((pay.tong as any).nhanCoc) : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-red-600">
                    {(pay.tong as any).hoanCoc > 0 ? `−${formatVND((pay.tong as any).hoanCoc)}` : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-sky-700">
                    {(pay.tong as any).thuHo > 0 ? formatVND((pay.tong as any).thuHo) : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-red-600">
                    {(pay.tong as any).nopCTTC > 0 ? `−${formatVND((pay.tong as any).nopCTTC)}` : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-red-600">
                    {(pay.tong as any).muaMayCu > 0 ? `−${formatVND((pay.tong as any).muaMayCu)}` : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-red-600">
                    {pay.tong.hoanTien > 0 ? `−${formatVND(pay.tong.hoanTien)}` : "—"}
                  </td>
                  <td className="py-2.5 text-right tabular text-red-600">
                    {pay.tong.traNCC > 0 ? `−${formatVND(pay.tong.traNCC)}` : "—"}
                  </td>
                  <td className="py-2.5 text-right text-base tabular text-primary">
                    {formatVND(pay.tong.thuc)}
                  </td>
                  <td className="py-2.5" />
                </tr>
              </tbody>
            </table>
          </div>

          {pay.mixedThieuSoLieu > 0 && (
            <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              ⚠ Có {formatVND(pay.mixedThieuSoLieu)} từ đơn thanh toán hỗn hợp
              nhưng chưa ghi tách tiền mặt / chuyển khoản. Số này đang tạm tính
              vào <b>Tiền mặt</b> — đối soát két nhớ trừ hao phần đó.
            </p>
          )}
        </Card>
      )}

      {/* ═══ 🆕 ĐIỂM THƯỞNG TỒN ĐỌNG — khoản nợ tiềm ẩn ═══
          Điểm chưa dùng là TIỀN SHOP ĐANG NỢ KHÁCH. Không nhìn con số này thì
          một ngày khách kéo nhau đi đổi, shop mới biết mình nợ bao nhiêu.
          KHÔNG phụ thuộc bộ lọc thời gian — đây là số dư tại thời điểm này. */}
      {lia && (
        <Card className="mb-6 p-4 md:p-5">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              <Gift className="h-4 w-4 text-amber-600" />
              Điểm thưởng đang tồn đọng
            </h2>
            <span className="text-xs text-muted-foreground">
              hiện tại · 1 điểm = {POINT_VALUE.toLocaleString("vi-VN")}đ
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border-2 border-amber-300 bg-amber-50 p-3">
              <p className="text-[11px] uppercase text-amber-800">
                Shop đang nợ khách
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular text-amber-900">
                {formatVND(lia.quyRaTien)}
              </p>
              <p className="text-[10px] text-amber-700">
                {lia.tonDong.toLocaleString("vi-VN")} điểm chưa dùng
              </p>
            </div>

            <div className="rounded-lg border p-3">
              <p className="text-[11px] uppercase text-muted-foreground">
                Khách có điểm
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular">
                {lia.khachCoDiem.toLocaleString("vi-VN")}
              </p>
            </div>

            <div className="rounded-lg border border-orange-300 bg-orange-50/60 p-3">
              <p className="text-[11px] uppercase text-orange-800">
                Sắp hết hạn (30 ngày)
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular text-orange-800">
                {lia.sapHetHan.toLocaleString("vi-VN")}
              </p>
              <p className="text-[10px] text-orange-700">
                ≈ {formatVND(lia.sapHetHanTien)} · CSKH đang được nhắc gọi
              </p>
            </div>

            <div className="rounded-lg border p-3">
              <p className="text-[11px] uppercase text-muted-foreground">
                So với doanh thu kỳ
              </p>
              <p className="mt-0.5 text-2xl font-bold tabular">
                {report.totalRevenue > 0
                  ? ((lia.quyRaTien / report.totalRevenue) * 100).toFixed(2)
                  : "0.00"}
                %
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {lia.theoLoai.map((t: any) => (
              <span
                key={t.type}
                className="rounded-full border px-2.5 py-1 text-[11px]"
              >
                {
                  ({
                    EARN: "Mua hàng",
                    REDEEM: "Đã đổi",
                    REFERRAL: "Giới thiệu",
                    REVOKE: "Thu hồi",
                    EXPIRE: "Hết hạn",
                    ADJUST: "Chỉnh tay",
                  } as any)[t.type] ?? t.type
                }
                :{" "}
                <b className={t.points < 0 ? "text-red-600" : "text-emerald-700"}>
                  {t.points > 0 ? "+" : ""}
                  {t.points.toLocaleString("vi-VN")}
                </b>{" "}
                <span className="text-muted-foreground">({t.count} lượt)</span>
              </span>
            ))}
          </div>
        </Card>
      )}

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
            <div className="overflow-x-auto"><table className="w-full text-sm">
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
            </table></div>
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
            <div className="overflow-x-auto"><table className="w-full text-sm">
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
            </table></div>
          )}
        </Card>
      </div>
    </div>
  )
}