import Link from "next/link"
import { db } from "@/lib/db"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatIMEI } from "@/lib/utils"
import { AlertTriangle, Phone, ArrowLeft, Clock } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Trang máy sắp hết bảo hành (Customer Care Hub)
 * Chủ động chăm sóc khách trước khi hết BH → tăng retention
 * Điểm khác biệt #3 của 3 Tốt Mobile so với KiotViet/Sapo
 */

export default async function ExpiringWarrantyPage() {
  // Lấy tất cả OrderItem có bảo hành (loại phụ kiện không có unit)
  const items = await db.orderItem.findMany({
    where: {
      order: { type: "SALE" },
      warrantyMonths: { gt: 0 },
      unitId: { not: null },
    },
    include: {
      order: {
        include: { customer: true },
      },
      unit: true,
      product: { select: { name: true } },
    },
  })

  const now = Date.now()
  const DAY_MS = 24 * 60 * 60 * 1000

  // Tính số ngày còn lại + filter
  const enriched = items
    .map((item) => {
      const soldDate = new Date(item.order.createdAt).getTime()
      const endDate = soldDate + item.warrantyMonths * 30 * DAY_MS
      const daysLeft = Math.floor((endDate - now) / DAY_MS)
      return { item, daysLeft }
    })
    .filter(({ daysLeft }) => daysLeft > 0 && daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft) // Gấp nhất lên đầu

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/warranty">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
            <Clock className="h-5 w-5 text-amber-700" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Máy sắp hết bảo hành</h1>
            <p className="text-sm text-muted-foreground">
              Chủ động gọi khách chăm sóc trước khi hết BH ({enriched.length} máy)
            </p>
          </div>
        </div>
      </div>

      {/* Cảnh báo gấp - máy còn dưới 7 ngày */}
      {enriched.some(({ daysLeft }) => daysLeft <= 7) && (
        <Card className="mb-4 border-destructive/30 bg-destructive/5 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-destructive">
                Có {enriched.filter((x) => x.daysLeft <= 7).length} máy còn dưới 7 ngày BH
              </p>
              <p className="text-sm text-destructive/80 mt-0.5">
                Gọi khách ngay hôm nay để tăng cơ hội bán bảo hành mở rộng hoặc phụ kiện.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Bảng danh sách */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">IMEI</th>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Khách</th>
              <th className="px-4 py-3 font-medium">SĐT</th>
              <th className="px-4 py-3 font-medium">Ngày mua</th>
              <th className="px-4 py-3 font-medium text-right">Còn</th>
              <th className="px-4 py-3 font-medium text-right"></th>
            </tr>
          </thead>
          <tbody>
            {enriched.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center text-muted-foreground">
                  <Clock className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  <p>Không có máy nào sắp hết bảo hành trong 30 ngày tới.</p>
                  <p className="mt-1 text-xs">Danh sách này tự cập nhật mỗi khi có đơn bán mới.</p>
                </td>
              </tr>
            ) : (
              enriched.map(({ item, daysLeft }, i) => {
                const badgeClass =
                  daysLeft <= 7
                    ? "bg-destructive/10 text-destructive"
                    : daysLeft <= 14
                    ? "bg-amber-100 text-amber-700"
                    : "bg-blue-100 text-blue-700"

                return (
                  <tr
                    key={item.id}
                    className={`border-t transition-colors hover:bg-secondary/30 ${
                      i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs">
                      {item.unit ? formatIMEI(item.unit.imei) : "—"}
                    </td>
                    <td className="px-4 py-3">{item.product.name}</td>
                    <td className="px-4 py-3">
                      {item.order.customer?.name || (
                        <span className="text-muted-foreground italic">Khách lẻ</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {item.order.customer?.phone || "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground tabular text-xs">
                      {new Date(item.order.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold ${badgeClass}`}
                      >
                        {daysLeft} ngày
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.order.customer?.phone && (
                        <Button asChild size="sm" variant="outline">
                          <a href={`tel:${item.order.customer.phone}`}>
                            <Phone className="mr-1 h-3 w-3" /> Gọi
                          </a>
                        </Button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table></div>
      </Card>

      {/* Gợi ý bán thêm */}
      {enriched.length > 0 && (
        <Card className="mt-4 p-4 bg-secondary/30">
          <p className="text-xs font-semibold uppercase text-muted-foreground mb-2">
            💡 Gợi ý kịch bản gọi khách
          </p>
          <ul className="space-y-1 text-sm">
            <li>• "Anh/chị ơi, máy X sắp hết BH. Bên em kiểm tra miễn phí trước khi hết hạn nhé."</li>
            <li>• Đề xuất: dán cường lực, thay pin, gói bảo hành mở rộng.</li>
            <li>• Nếu máy còn nợ phụ kiện chưa mua → upsell: ốp, sạc, tai nghe.</li>
          </ul>
        </Card>
      )}
    </div>
  )
}