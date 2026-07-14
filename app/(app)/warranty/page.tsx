import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatIMEI, formatVND } from "@/lib/utils"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { Wrench, Plus, Clock } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Trang Bảo hành — danh sách phiếu BH
 *
 * ⚠️ ENUM CHUẨN THEO schema.prisma (KHÔNG dùng RECEIVED/IN_PROGRESS/RETURNED/CANCELED):
 *    WarrantyStatus = ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 *
 * Quy trình: ACTIVE (đã nhận) → IN_REPAIR (đang sửa) → DONE (xong, trả khách)
 *            REJECTED (từ chối BH) · EXPIRED (hết hạn BH)
 *
 * Cột "Lãi gộp" CHỈ hiện với OWNER (bảo mật giá vốn — Blueprint §3)
 */

// Dropdown lọc trạng thái
const STATUS_FILTER_OPTIONS = [
  { value: "", label: "Tất cả" },
  { value: "ACTIVE", label: "Đã nhận" },
  { value: "IN_REPAIR", label: "Đang sửa" },
  { value: "DONE", label: "Đã xong" },
  { value: "REJECTED", label: "Từ chối" },
  { value: "EXPIRED", label: "Hết hạn BH" },
]

// Nhãn + màu badge cho từng trạng thái
// Dùng `any` thay vì Record<...> để tránh mất ký tự < > khi copy-paste
const STATUS_META: any = {
  ACTIVE: { label: "Đã nhận", className: "bg-blue-100 text-blue-700" },
  IN_REPAIR: { label: "Đang sửa", className: "bg-amber-100 text-amber-700" },
  DONE: { label: "Đã xong", className: "bg-green-100 text-green-700" },
  REJECTED: { label: "Từ chối", className: "bg-red-100 text-red-700" },
  EXPIRED: { label: "Hết hạn BH", className: "bg-stone-100 text-stone-700" },
}

const VALID_STATUSES = [
  "ACTIVE",
  "IN_REPAIR",
  "DONE",
  "REJECTED",
  "EXPIRED",
]

// Định dạng ngày giờ: 09/07/2026 14:30
function formatDateTime(date: Date): string {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export default async function WarrantyPage({
  searchParams,
}: {
  searchParams?: { status?: string }
}) {
  const session = await auth()
  const role = (session?.user as any)?.role as string
  const isOwner = role === "OWNER"

  const statusParam = searchParams?.status ?? ""
  const statusFilter = VALID_STATUSES.includes(statusParam)
    ? (statusParam as any)
    : undefined

  const warranties = await db.warranty.findMany({
    where: statusFilter ? { status: statusFilter } : undefined,
    include: {
      customer: { select: { name: true, phone: true } },
      unit: {
        select: {
          imei: true,
          costPrice: true,
          product: { select: { name: true } },
          // ✅ Quan hệ trong schema là orderItems (MẢNG), không phải orderItem
          orderItems: {
            select: { price: true },
            orderBy: { order: { createdAt: "desc" } },
            take: 1,
          },
        },
      },
    },
    orderBy: { receivedAt: "desc" },
  })

  const totalColumns = isOwner ? 8 : 7

  return (
    <div className="p-6">
      {/* Tiêu đề + hành động */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Wrench className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Bảo hành</h1>
            <p className="text-sm text-muted-foreground">
              Danh sách phiếu bảo hành theo IMEI
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Button asChild variant="outline" size="lg">
            <Link href="/warranty/expiring">
              <Clock className="mr-1 h-4 w-4" /> Sắp hết BH
            </Link>
          </Button>
          <Button asChild size="lg">
            <Link href="/warranty/new">
              <Plus className="mr-1 h-4 w-4" /> Tạo phiếu BH
            </Link>
          </Button>
        </div>
      </div>

      {/* Lọc theo trạng thái */}
      <form method="GET" className="mb-4 flex flex-wrap items-center gap-2">
        <label
          htmlFor="status"
          className="text-sm font-medium text-muted-foreground"
        >
          Trạng thái
        </label>
        <select
          id="status"
          name="status"
          defaultValue={statusFilter ?? ""}
          className={cn(
            "h-10 rounded-md border border-input bg-background px-3 py-2 text-sm",
            "ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          )}
        >
          {STATUS_FILTER_OPTIONS.map((opt) => (
            <option key={opt.value || "all"} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          Lọc
        </Button>
      </form>

      {/* Bảng danh sách */}
      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Mã BH</th>
              <th className="px-4 py-3 font-medium">IMEI</th>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Khách</th>
              {isOwner && (
                <th className="px-4 py-3 font-medium text-right">Lãi gộp</th>
              )}
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="px-4 py-3 font-medium">Ngày nhận</th>
              <th className="px-4 py-3 font-medium text-right"></th>
            </tr>
          </thead>
          <tbody>
            {warranties.length === 0 ? (
              <tr>
                <td
                  colSpan={totalColumns}
                  className="px-4 py-12 text-center text-muted-foreground"
                >
                  <Wrench className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  <p>
                    Chưa có phiếu bảo hành
                    {statusFilter ? " với trạng thái đã chọn" : ""}.
                  </p>
                  <p className="mt-1 text-xs">
                    Bấm nút &quot;Tạo phiếu BH&quot; ở góc trên để bắt đầu.
                  </p>
                </td>
              </tr>
            ) : (
              warranties.map((w, i) => {
                const meta = STATUS_META[w.status] ?? {
                  label: w.status,
                  className: "bg-gray-100 text-gray-700",
                }

                // ✅ Lấy giá bán từ dòng đơn gần nhất trong MẢNG orderItems
                const salePrice = w.unit.orderItems[0]?.price
                const profit =
                  salePrice === undefined ? null : salePrice - w.unit.costPrice

                return (
                  <tr
                    key={w.id}
                    className={cn(
                      "border-t transition-colors hover:bg-secondary/30",
                      i % 2 === 0 ? "bg-background" : "bg-secondary/10"
                    )}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-medium">
                      {w.code}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatIMEI(w.unit.imei)}
                    </td>
                    <td className="px-4 py-3">{w.unit.product.name}</td>
                    <td className="px-4 py-3">
                      {w.customer.name}
                      <br />
                      <span className="text-xs text-muted-foreground">
                        {w.customer.phone}
                      </span>
                    </td>
                    {isOwner && (
                      <td className="px-4 py-3 text-right font-semibold text-primary">
                        {profit === null ? "—" : formatVND(profit)}
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold",
                          meta.className
                        )}
                      >
                        {meta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDateTime(w.receivedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/warranty/${w.id}`}>Chi tiết</Link>
                      </Button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </Card>
    </div>
  )
}