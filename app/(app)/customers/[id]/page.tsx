import Link from "next/link"
import { notFound } from "next/navigation"
import { getCustomer360 } from "@/actions/customer"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { SEGMENT_META } from "@/lib/customer-segment"
import { CARE_META } from "@/lib/care-script"
import type { CareType } from "@/lib/care-script"
import { formatVND, formatIMEI, cn } from "@/lib/utils"
import { CustomerDetailClient } from "./customer-detail-client"
import { CustomerPointsCard } from "./customer-points-card"
import { auth } from "@/auth"
import {
  ArrowLeft,
  Phone,
  Cake,
  MapPin,
  Smartphone,
  ShieldAlert,
  RefreshCw,
  ShoppingCart,
  Wrench,
  AlertCircle,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * HỒ SƠ KHÁCH 360° — công cụ làm việc của CSKH
 *
 * Không phải trang "xem thông tin". Mở ra là biết ngay:
 *   · Khách này đáng giá bao nhiêu (phân khúc, tổng chi)
 *   · Đang cầm máy gì, còn bảo hành không, đến kỳ đổi máy chưa
 *   · Còn THIẾU thông tin gì → bổ sung được NGAY TẠI CHỖ
 *   · Đã ai gọi chưa, nói gì rồi → không hỏi lại câu đã hỏi
 */
export default async function CustomerDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const data = await getCustomer360(params.id)
  // 🆕 Chỉ Chủ shop / Quản trị được chỉnh điểm thủ công
  const session = await auth()
  const canAdjustPoints = ["OWNER", "ADMIN"].includes(
    ((session?.user as any)?.role as string) ?? ""
  )
  if (!data) notFound()

  const { customer: c, devices, orders, warranties, interactions, openTasks, stats } =
    data

  const seg =
    SEGMENT_META[c.segment as keyof typeof SEGMENT_META] ?? SEGMENT_META.NEW

  return (
    <div className="p-4 md:p-6">
      {/* ===== QUAY LẠI ===== */}
      <Link
        href="/customers"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Danh sách khách hàng
      </Link>

      {/* ===== ĐẦU TRANG ===== */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold">
              {c.name || (
                <span className="italic text-muted-foreground">
                  (chưa có tên)
                </span>
              )}
            </h1>
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-bold",
                seg.bg,
                seg.color
              )}
            >
              {seg.icon} {seg.label}
            </span>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <a
              href={`tel:${c.phone}`}
              className="flex items-center gap-1 font-mono font-semibold text-primary hover:underline"
            >
              <Phone className="h-3.5 w-3.5" /> {c.phone}
            </a>
            <span className="flex items-center gap-1">
              <Cake className="h-3.5 w-3.5" />
              {c.birthday ? (
                c.birthday.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
              ) : c.birthdayRefused ? (
                <span className="italic">khách không cho</span>
              ) : (
                <span className="font-semibold text-red-600">chưa hỏi</span>
              )}
            </span>
            {c.address && (
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {c.address}
              </span>
            )}
          </div>

          <p className={cn("mt-2 text-xs font-medium", seg.color)}>
            💡 {seg.action}
          </p>
        </div>

        {/* Điểm hồ sơ */}
        <Card className="w-52 shrink-0 p-3">
          <p className="text-[10px] font-bold uppercase text-muted-foreground">
            Chất lượng hồ sơ
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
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
            <span className="text-sm font-bold tabular">{c.profileScore}%</span>
          </div>
          {c.missing.length > 0 && (
            <p className="mt-1 text-[10px] text-red-600">
              Thiếu: {c.missing.join(" · ")}
            </p>
          )}
        </Card>
      </div>

      {/* ===== VIỆC CẦN LÀM VỚI KHÁCH NÀY ===== */}
      {openTasks.length > 0 && (
        <Card className="mb-5 border-primary/40 bg-primary/5 p-4">
          <p className="mb-2 text-xs font-bold uppercase text-primary">
            🔔 Việc CSKH đang mở ({openTasks.length})
          </p>
          <div className="space-y-1.5">
            {openTasks.map((t) => {
              const m = CARE_META[t.type as CareType] ?? CARE_META.ACCESSORY
              return (
                <div key={t.id} className="flex items-start gap-2 text-sm">
                  <span>{m.icon}</span>
                  <div>
                    <b className={m.color}>{m.label}</b>
                    <span className="ml-1 text-muted-foreground">
                      {t.context}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
          <Button asChild size="sm" className="mt-2">
            <Link href="/care">Xử lý ở trang CSKH →</Link>
          </Button>
        </Card>
      )}

      {/* ===== 4 CHỈ SỐ ===== */}
      <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Tổng chi</p>
          <p className="mt-1 text-xl font-bold tabular text-primary">
            {formatVND(stats.totalSpent)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Số đơn</p>
          <p className="mt-1 text-xl font-bold tabular">{stats.orderCount}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            TB {formatVND(stats.avgOrderValue)}/đơn
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Máy đã mua</p>
          <p className="mt-1 text-xl font-bold tabular">{stats.deviceCount}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {stats.inWarrantyCount} còn bảo hành
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">
            Lần mua gần nhất
          </p>
          <p className="mt-1 text-xl font-bold tabular">
            {c.daysSinceLastOrder !== null ? `${c.daysSinceLastOrder}` : "—"}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              ngày trước
            </span>
          </p>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* ═══════════ CỘT TRÁI ═══════════ */}
        <div className="space-y-5 lg:col-span-2">
          {/* ── MÁY ĐANG DÙNG ── */}
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <Smartphone className="h-4 w-4 text-primary" /> Máy đã mua (
              {devices.length})
            </h2>

            {devices.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Chưa mua máy nào (chỉ mua phụ kiện).
              </p>
            ) : (
              <ul className="space-y-2">
                {devices.map((d) => (
                  <li
                    key={d.imei}
                    className="rounded-md border p-3 transition hover:bg-secondary/30"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold">{d.productName}</p>
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                          IMEI {formatIMEI(d.imei)}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Mua {d.soldAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · đơn{" "}
                          {d.orderCode} · {formatVND(d.price)}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        {d.inWarranty ? (
                          <span
                            className={cn(
                              "rounded px-2 py-0.5 text-[10px] font-bold",
                              d.daysLeftWarranty <= 30
                                ? "bg-amber-100 text-amber-800"
                                : "bg-green-100 text-green-800"
                            )}
                          >
                            {d.daysLeftWarranty <= 30 && (
                              <ShieldAlert className="mr-0.5 inline h-3 w-3" />
                            )}
                            BH còn {d.daysLeftWarranty} ngày
                          </span>
                        ) : (
                          <span className="rounded bg-neutral-200 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
                            Hết bảo hành
                          </span>
                        )}

                        {d.dueForUpgrade && (
                          <span className="rounded bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-800">
                            <RefreshCw className="mr-0.5 inline h-3 w-3" />
                            Dùng {d.monthsOwned} tháng → ĐỔI MÁY
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* ── LỊCH SỬ MUA ── */}
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <ShoppingCart className="h-4 w-4 text-primary" /> Lịch sử mua (
              {orders.length})
            </h2>

            {orders.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Chưa có đơn hàng nào.
              </p>
            ) : (
              <div className="overflow-x-auto"><table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Mã đơn</th>
                    <th className="py-2">Ngày</th>
                    <th className="py-2">Món</th>
                    <th className="py-2 text-right">Tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o: any) => (
                    <tr key={o.id} className="border-t">
                      <td className="py-2.5">
                        <Link
                          href={`/orders/${o.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {o.code}
                        </Link>
                        {o.type === "RETURN" && (
                          <span className="ml-1 rounded bg-red-100 px-1 text-[9px] font-bold text-red-700">
                            TRẢ
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-xs tabular">
                        {o.createdAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                      </td>
                      <td className="py-2.5 text-xs">
                        {o.items
                          .map((i: any) => i.product.name)
                          .slice(0, 2)
                          .join(", ")}
                        {o.items.length > 2 && ` +${o.items.length - 2}`}
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular">
                        {formatVND(o.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
          </Card>

          {/* ── BẢO HÀNH ── */}
          {warranties.length > 0 && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Wrench className="h-4 w-4 text-primary" /> Lịch sử bảo hành (
                {warranties.length})
              </h2>
              <ul className="space-y-2">
                {warranties.map((w: any) => (
                  <li key={w.id} className="rounded-md border p-3 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/warranty/${w.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline"
                        >
                          {w.code}
                        </Link>
                        <p className="mt-0.5 text-xs">{w.issue}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {w.unit.product.name} ·{" "}
                          {w.receivedAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                        </p>
                      </div>
                      <span className="shrink-0 rounded bg-secondary px-2 py-0.5 text-[10px] font-bold">
                        {w.status}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* ═══════════ CỘT PHẢI ═══════════ */}
        <div className="space-y-5">
          {/* 🆕 ĐIỂM THƯỞNG — đặt trên cùng cột phải, thứ nhân viên cần nhìn ngay */}
          <CustomerPointsCard customerId={c.id} canAdjust={canAdjustPoints} />

          <CustomerDetailClient
            customerId={c.id}
            phone={c.phone}
            name={c.name ?? ""}
            birthday={
              c.birthday ? c.birthday.toISOString().slice(0, 10) : ""
            }
            birthdayRefused={c.birthdayRefused}
            address={c.address ?? ""}
            facebook={c.facebook ?? ""}
            email={c.email ?? ""}
            note={c.note ?? ""}
            missing={c.missing}
          />

          {/* ── NHẬT KÝ CHĂM SÓC ── */}
          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <AlertCircle className="h-4 w-4 text-primary" /> Nhật ký chăm sóc
            </h2>

            {interactions.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Chưa ai liên hệ khách này.
              </p>
            ) : (
              <ul className="space-y-3">
                {interactions.map((i: any) => (
                  <li
                    key={i.id}
                    className="border-l-2 border-secondary pl-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{i.staff.name}</span>
                      <span className="text-muted-foreground">
                        {i.createdAt.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                      </span>
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-bold">
                        {i.channel}
                      </span>
                      <span
                        className={cn(
                          "rounded px-1.5 py-0.5 text-[10px] font-bold",
                          i.outcome === "CONVERTED"
                            ? "bg-green-100 text-green-800"
                            : i.outcome === "INTERESTED"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-neutral-100 text-neutral-700"
                        )}
                      >
                        {i.outcome}
                      </span>
                    </p>
                    <p className="mt-1 text-muted-foreground">{i.content}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}