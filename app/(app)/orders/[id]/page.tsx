import Link from "next/link"
import { notFound } from "next/navigation"
import { auth } from "@/auth"
import { getOrderDetail } from "@/actions/order"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatVND, formatIMEI } from "@/lib/utils"
import { CancelOrderButton } from "./cancel-button"
import {
  ArrowLeft,
  Printer,
  Receipt,
  User,
  Phone,
  MapPin,
  Calendar,
  Store,
  UserCog,
  Package,
  Wrench,
  Ban,
  Undo2,
} from "lucide-react"

export const dynamic = "force-dynamic"

const PAYMENT_LABEL: any = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Hỗn hợp",
}
import { WARRANTY_STATUSES } from "@/lib/warranty-status"

const WARRANTY_STATUS_LABEL: any = Object.fromEntries(
  WARRANTY_STATUSES.map((s) => [s.key, s.label])
)
const CANCEL_ROLES = ["OWNER", "ADMIN"]
const CANCEL_DAYS_LIMIT = 7

export default async function OrderDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  const role = (session?.user as any)?.role as string

  const order = await getOrderDetail(params.id)
  if (!order) notFound()

  const isCancelled = !!order.cancelledAt
  const hasReturns = (order as any).returns?.length > 0

  // Số ngày kể từ khi tạo đơn
  const daysOld = Math.floor(
    (Date.now() - new Date(order.createdAt).getTime()) / (1000 * 60 * 60 * 24)
  )

  // Điều kiện hiện nút Huỷ
  const canCancel =
    CANCEL_ROLES.includes(role) &&
    order.type === "SALE" &&
    !isCancelled &&
    !hasReturns &&
    daysOld <= CANCEL_DAYS_LIMIT

  return (
    <div className="p-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/orders">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex flex-1 items-center gap-3">
          <div
            className={`flex h-10 w-10 items-center justify-center rounded-full ${
              isCancelled ? "bg-red-100" : "bg-primary/10"
            }`}
          >
            {isCancelled ? (
              <Ban className="h-5 w-5 text-red-600" />
            ) : (
              <Receipt className="h-5 w-5 text-primary" />
            )}
          </div>
          <div>
            <h1
              className={`text-2xl font-bold font-mono ${
                isCancelled ? "text-red-600 line-through" : ""
              }`}
            >
              {order.code}
            </h1>
            <p className="text-sm text-muted-foreground">
              {order.type === "RETURN" ? "Đơn trả hàng" : "Đơn bán hàng"}
              {isCancelled && (
                <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                  ĐÃ HUỶ
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          {canCancel && (
            <CancelOrderButton
              orderId={order.id}
              orderCode={order.code}
              total={order.total}
            />
          )}
          <Button asChild variant="outline">
            <Link href={`/orders/${order.id}/print`} target="_blank">
              <Printer className="mr-1 h-4 w-4" /> In hoá đơn
            </Link>
          </Button>
        </div>
      </div>

      {/* BANNER: đơn đã huỷ */}
      {isCancelled && (
        <div className="mb-6 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="flex items-center gap-2 font-semibold text-red-800">
            <Ban className="h-4 w-4" /> Hoá đơn đã bị huỷ
          </p>
          <div className="mt-2 space-y-1 text-sm text-red-900">
            <p>
              <b>Thời điểm:</b>{" "}
              {new Date(order.cancelledAt!).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
            </p>
            <p>
              <b>Lý do:</b> {order.cancelReason || "—"}
            </p>
            <p className="text-xs">
              Hàng đã được trả lại kho. Đơn này không tính vào doanh thu.
            </p>
          </div>
        </div>
      )}

      {/* BANNER: đơn đã có phiếu trả hàng */}
      {!isCancelled && hasReturns && (
        <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="flex items-center gap-2 font-semibold">
            <Undo2 className="h-4 w-4" /> Đơn này đã có phiếu trả hàng
          </p>
          <p className="mt-1">
            Mã phiếu:{" "}
            <span className="font-mono">
              {(order as any).returns.map((r: any) => r.code).join(", ")}
            </span>{" "}
            — không thể huỷ hoá đơn nữa.
          </p>
        </div>
      )}

      {/* BANNER: quá 7 ngày (chỉ hiện với OWNER/ADMIN) */}
      {!isCancelled &&
        !hasReturns &&
        CANCEL_ROLES.includes(role) &&
        order.type === "SALE" &&
        daysOld > CANCEL_DAYS_LIMIT && (
          <div className="mb-6 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600">
            Hoá đơn đã tạo {daysOld} ngày — quá hạn huỷ ({CANCEL_DAYS_LIMIT}{" "}
            ngày). Nếu khách trả máy, hãy dùng chức năng <b>Trả hàng</b>.
          </div>
        )}

      {/* Thông tin đơn */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Khách hàng */}
        <Card className="p-4">
          <p className="mb-3 flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
            <User className="h-3 w-3" /> Khách hàng
          </p>
          {order.customer ? (
            <div className="space-y-1 text-sm">
              <p className="font-semibold">{order.customer.name}</p>
              {order.customer.phone && (
                <p className="flex items-center gap-1 text-muted-foreground">
                  <Phone className="h-3 w-3" /> {order.customer.phone}
                </p>
              )}
              {order.customer.address && (
                <p className="flex items-center gap-1 text-muted-foreground">
                  <MapPin className="h-3 w-3" /> {order.customer.address}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Khách lẻ</p>
          )}
        </Card>

        {/* Thông tin đơn */}
        <Card className="p-4">
          <p className="mb-3 flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
            <Receipt className="h-3 w-3" /> Thông tin đơn
          </p>
          <div className="space-y-1 text-sm">
            <p className="flex items-center gap-2 text-muted-foreground">
              <Calendar className="h-3 w-3" />
              {new Date(order.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
            </p>
            <p className="flex items-center gap-2 text-muted-foreground">
              <Store className="h-3 w-3" />
              {order.branch?.name || "—"}
            </p>
            <p className="flex items-center gap-2 text-muted-foreground">
              <UserCog className="h-3 w-3" />
              NV: {order.staff?.name || "—"}
            </p>
            <p className="flex items-center gap-2">
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                {PAYMENT_LABEL[order.paymentMethod] || order.paymentMethod}
              </span>
            </p>
          </div>
        </Card>
      </div>
{/* 🆕 PHIẾU BẢO HÀNH LIÊN QUAN */}
      {(order as any).warranties?.length > 0 && (
        <Card className="mb-6 p-4">
          <p className="mb-3 flex items-center gap-1 text-xs font-semibold uppercase text-muted-foreground">
            <Wrench className="h-3 w-3" /> Phiếu bảo hành từ đơn này
          </p>
          <div className="space-y-2">
            {(order as any).warranties.map((w: any) => (
              <Link
                key={w.id}
                href={`/warranty/${w.id}`}
                className="flex items-center justify-between gap-2 rounded-md border p-3 text-sm transition hover:bg-secondary/40"
              >
                <div>
                  <span className="font-mono font-medium">{w.code}</span>
                  <span className="ml-2 text-muted-foreground">{w.issue}</span>
                </div>
                <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                  {WARRANTY_STATUS_LABEL[w.status] ?? w.status}
                </span>
              </Link>
            ))}
          </div>
        </Card>
      )}
      {/* Danh sách sản phẩm */}
      <Card className="overflow-hidden mb-6">
        <div className="border-b bg-secondary/30 px-4 py-3">
          <p className="flex items-center gap-1 text-sm font-semibold">
            <Package className="h-4 w-4" /> Sản phẩm ({order.items.length})
          </p>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/20 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Sản phẩm</th>
              <th className="px-4 py-2 font-medium">IMEI</th>
              <th className="px-4 py-2 font-medium">Bảo hành</th>
              <th className="px-4 py-2 font-medium text-center">SL</th>
              <th className="px-4 py-2 font-medium text-right">Đơn giá</th>
              <th className="px-4 py-2 font-medium text-right">Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="border-t">
                <td className="px-4 py-3">
                  <p className="font-medium">{item.product.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {item.product.sku}
                  </p>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                  {item.unit?.imei ? formatIMEI(item.unit.imei) : "—"}
                </td>

                {/* 🆕 BẢO HÀNH — warrantyEnd đã có sẵn trong DB, chỉ là chưa ai hiện ra.
                    Khách cãi nhau chuyện bảo hành thì đây là bằng chứng. */}
                <td className="px-4 py-3 text-xs">
                  {item.warrantyEnd ? (
                    (() => {
                      const end = new Date(item.warrantyEnd)
                      const daysLeft = Math.ceil(
                        (end.getTime() - Date.now()) / 86_400_000
                      )
                      const inW = daysLeft > 0
                      return (
                        <>
                          <p className={inW ? "font-semibold text-emerald-700" : "text-red-600"}>
                            {inW ? `Còn ${daysLeft} ngày` : "HẾT BẢO HÀNH"}
                          </p>
                          <p className="text-muted-foreground">
                            {item.warrantyMonths} tháng · đến{" "}
                            {end.toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                          </p>
                        </>
                      )
                    })()
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>

                <td className="px-4 py-3 text-center tabular">{item.qty}</td>
                <td className="px-4 py-3 text-right tabular">
                  {formatVND(item.price)}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular">
                  {formatVND(item.price * item.qty)}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </Card>

      {/* Tổng kết */}
      <Card className={`p-4 ${isCancelled ? "opacity-60" : ""}`}>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Tạm tính</span>
            <span className="tabular">{formatVND(order.subtotal)}</span>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between text-amber-700">
              <span>Giảm giá</span>
              <span className="tabular">- {formatVND(order.discount)}</span>
            </div>
          )}
          {order.paymentMethod === "MIXED" && (
            <>
              <div className="flex justify-between text-muted-foreground">
                <span>Tiền mặt</span>
                <span className="tabular">
                  {formatVND(order.cashAmount || 0)}
                </span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Chuyển khoản</span>
                <span className="tabular">
                  {formatVND(order.transferAmount || 0)}
                </span>
              </div>
            </>
          )}
          <div
            className={`flex justify-between border-t pt-2 text-lg font-bold ${
              isCancelled ? "text-red-600 line-through" : "text-primary"
            }`}
          >
            <span>Tổng cộng</span>
            <span className="tabular">{formatVND(order.total)}</span>
          </div>
        </div>
        {order.note && (
          <div className="mt-3 rounded-md bg-secondary/30 p-3 text-sm text-muted-foreground">
            Ghi chú: {order.note}
          </div>
        )}
      </Card>
    </div>
  )
}