import Link from "next/link"
import { getOrdersList } from "@/actions/order"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { Card } from "@/components/ui/card"
import { MobileList, MobileCard } from "@/components/shared/mobile-ui"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { formatVND, cn } from "@/lib/utils"
import { ExportExcelButton } from "@/components/shared/export-excel-button"
import { Receipt, Search, Ban, CreditCard, ChevronLeft, ChevronRight, CalendarRange } from "lucide-react"

export const dynamic = "force-dynamic"

const PAYMENT_LABEL: any = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Thẻ",
  MIXED: "Hỗn hợp",
}
/** Lọc theo loại hoá đơn */
const KINDS = [
  { value: "", label: "Tất cả loại" },
  { value: "NEW_SALE", label: "🛍️ Mua hàng mới" },
  { value: "REPAIR", label: "🔧 Sửa chữa · Kỹ thuật" },
  { value: "WARRANTY", label: "🛡️ Bảo hành" },
]
/** Bộ lọc thời gian */
const RANGES = [
  { value: "today", label: "Hôm nay" },
  { value: "7d", label: "7 ngày" },
  { value: "30d", label: "30 ngày" },
  { value: "month", label: "Tháng này" },
  { value: "all", label: "Tất cả" },
]
/** Bộ lọc trạng thái đơn */
const FILTERS = [
  { value: "active", label: "Đang hiệu lực" },
  { value: "cancelled", label: "Đã huỷ" },
  { value: "all", label: "Tất cả" },
]

export default async function OrdersPage({
  searchParams,
}: {
  searchParams?: {
    q?: string
    status?: string
    range?: string
    kind?: string
    page?: string
    branch?: string
    from?: string
    to?: string
  }
}) {
  const query = searchParams?.q?.trim() || ""
  const status = searchParams?.status || "active" // mặc định: ẩn đơn huỷ

  const range = searchParams?.range || "30d"
  const kind = searchParams?.kind || ""
  const page = Math.max(1, Number(searchParams?.page) || 1)

  // 🆕 KHOẢNG NGÀY TUỲ CHỈNH — có from/to thì ưu tiên, bỏ qua nút preset
  const from = searchParams?.from || ""
  const to = searchParams?.to || ""
  const isCustom = !!(from || to)

  // 🆕 LỌC THEO CHI NHÁNH: mặc định = shop đang đứng; "all" = tất cả
  const branches = await getMyBranches()
  const currentBranch = await getCurrentBranch()
  const branchParam = searchParams?.branch
  const selectedBranchId =
    branchParam === "all"
      ? "all"
      : branchParam && branches.some((b) => b.id === branchParam)
      ? branchParam
      : currentBranch?.id ?? "all"

  const all = await getOrdersList({
    query,
    range,
    from: from || undefined,
    to: to || undefined,
    kind: kind || undefined,
    branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
  })

  // Chia nhóm
  const activeOrders = all.filter((o: any) => !o.isCancelled)
  const cancelledOrders = all.filter((o: any) => o.isCancelled)

  // Danh sách hiển thị theo bộ lọc
  const orders =
    status === "cancelled"
      ? cancelledOrders
      : status === "all"
      ? all
      : activeOrders

  // ===== PHÂN TRANG 15 DÒNG/TRANG =====
  const PAGE_SIZE = 15
  const totalPages = Math.max(1, Math.ceil(orders.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedOrders = orders.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)

  // Các mảnh URL giữ nguyên khi bấm bộ lọc khác
  const bq = `&branch=${selectedBranchId}`
  const kq = kind ? `&kind=${kind}` : ""
  const qq = query ? `&q=${encodeURIComponent(query)}` : ""
  // Mảnh NGÀY: đang tuỳ chỉnh thì mang from/to; không thì mang range preset
  const dateQS = isCustom
    ? `${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`
    : `&range=${range}`

  const pageHref = (p: number) =>
    `/orders?status=${status}${dateQS}${kq}${qq}${bq}&page=${p}`

  // 💰 Doanh thu CHỈ tính đơn chưa huỷ
  const totalRevenue = activeOrders.reduce(
    (sum: number, o: any) => sum + o.total,
    0
  )

  const buildHref = (s: string) =>
    `/orders?status=${s}${dateQS}${kq}${qq}${bq}`

  // Bấm 1 preset thời gian → XOÁ khoảng ngày tuỳ chỉnh
  const rangeHref = (r: string) =>
    `/orders?status=${status}&range=${r}${kq}${qq}${bq}`

  const kindHref = (k: string) =>
    `/orders?status=${status}${dateQS}${k ? `&kind=${k}` : ""}${qq}${bq}`

  const branchHref = (b: string) =>
    `/orders?status=${status}${dateQS}${kq}${qq}&branch=${b}`

  // Xoá lọc ngày → về mặc định 30 ngày
  const clearDateHref = `/orders?status=${status}&range=30d${kq}${qq}${bq}`

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Receipt className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Đơn hàng</h1>
            <p className="text-sm text-muted-foreground">
              Danh sách hoá đơn đã bán
            </p>
          </div>
        </div>

        <ExportExcelButton type="orders" />
        {/* LỌC THEO THỜI GIAN (preset) */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {RANGES.map((r) => (
            <Link
              key={r.value}
              href={rangeHref(r.value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                range === r.value && !isCustom
                  ? "border-slate-800 bg-slate-800 text-white"
                  : "hover:bg-secondary"
              }`}
            >
              {r.label}
            </Link>
          ))}
        </div>
        {/* LỌC THEO LOẠI HOÁ ĐƠN */}
        <div className="mb-4 flex flex-wrap gap-1.5">
          {KINDS.map((k) => (
            <Link
              key={k.value}
              href={kindHref(k.value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                kind === k.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-secondary"
              }`}
            >
              {k.label}
            </Link>
          ))}
        </div>
      </div>

      {/* 🆕 KHOẢNG NGÀY TUỲ CHỈNH */}
      <form method="GET" className="mb-4 flex flex-wrap items-end gap-2">
        <input type="hidden" name="status" value={status} />
        {kind && <input type="hidden" name="kind" value={kind} />}
        <input type="hidden" name="branch" value={selectedBranchId} />
        <div className="flex items-center gap-1 text-sm font-medium text-muted-foreground">
          <CalendarRange className="h-4 w-4" /> Khoảng ngày:
        </div>
        <div>
          <label className="block text-[11px] text-muted-foreground">Từ ngày</label>
          <Input type="date" name="from" defaultValue={from} className="h-9 w-40" />
        </div>
        <div>
          <label className="block text-[11px] text-muted-foreground">Đến ngày</label>
          <Input type="date" name="to" defaultValue={to} className="h-9 w-40" />
        </div>
        <Button type="submit" variant="outline" size="sm">
          Lọc theo ngày
        </Button>
        {isCustom && (
          <Button asChild type="button" variant="ghost" size="sm">
            <Link href={clearDateHref}>Xoá lọc ngày</Link>
          </Button>
        )}
      </form>

      {isCustom && (
        <div className="mb-4 inline-flex items-center gap-2 rounded-md bg-primary/10 px-3 py-1.5 text-sm text-primary">
          Đang xem đơn{" "}
          {from ? `từ ${new Date(from).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : ""}
          {to ? ` đến ${new Date(to).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : ""}
        </div>
      )}

      {/* LỌC THEO CHI NHÁNH — tránh nhìn lẫn đơn 2 shop */}
      {branches && branches.length > 1 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">
            Cửa hàng:
          </span>
          {branches.map((b: any) => (
            <Link
              key={b.id}
              href={branchHref(b.id)}
              className={`rounded-md border px-3 py-1.5 text-sm font-medium transition ${
                selectedBranchId === b.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-gray-300 hover:bg-gray-50"
              }`}
            >
              {b.name}
            </Link>
          ))}
          <Link
            href={branchHref("all")}
            className={`rounded-md border px-3 py-1.5 text-sm font-medium transition ${
              selectedBranchId === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-gray-300 hover:bg-gray-50"
            }`}
          >
            Tất cả
          </Link>
        </div>
      )}

      {/* Số liệu */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">
            Đơn hiệu lực
          </p>
          <p className="mt-1 text-2xl font-bold tabular">
            {activeOrders.length}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">Đơn đã huỷ</p>
          <p
            className={`mt-1 text-2xl font-bold tabular ${
              cancelledOrders.length > 0 ? "text-red-600" : ""
            }`}
          >
            {cancelledOrders.length}
          </p>
        </Card>

        <Card className="p-4 bg-primary/5 border-primary/20">
          <p className="text-xs uppercase text-muted-foreground">
            Tổng doanh thu (đã trừ đơn huỷ)
          </p>
          <p className="mt-1 text-2xl font-bold text-primary tabular">
            {formatVND(totalRevenue)}
          </p>
        </Card>
      </div>

      {/* Bộ lọc trạng thái */}
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const count =
            f.value === "active"
              ? activeOrders.length
              : f.value === "cancelled"
              ? cancelledOrders.length
              : all.length
          const isActive = status === f.value
          return (
            <Link key={f.value} href={buildHref(f.value)}>
              <button
                className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? "border-primary bg-primary text-white"
                    : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
                }`}
              >
                {f.label} ({count})
              </button>
            </Link>
          )
        })}
      </div>

      {/* Ô tìm kiếm */}
      <form method="GET" className="mb-4 flex gap-2">
        <input type="hidden" name="status" value={status} />
        <input type="hidden" name="range" value={range} />
        {kind && <input type="hidden" name="kind" value={kind} />}
        <input type="hidden" name="branch" value={selectedBranchId} />
        {from && <input type="hidden" name="from" value={from} />}
        {to && <input type="hidden" name="to" value={to} />}
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            defaultValue={query}
            placeholder="Tìm mã đơn · tên khách · SĐT · IMEI — gõ rời từ, không dấu cũng được"
            className="pl-9"
          />
        </div>
        <Button type="submit" variant="outline">
          Tìm
        </Button>
      </form>

      {/* 📱 ĐIỆN THOẠI — thẻ dọc */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <Receipt className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa có đơn hàng nào</p>
          </div>
        }
      >
        {pagedOrders.map((o: any) => (
          <MobileCard
            key={o.id}
            href={`/orders/${o.id}`}
            accent={o.isCancelled ? "border-l-red-400" : "border-l-emerald-500"}
            title={o.customerName}
            subtitle={o.code}
            right={
              <span
                className={`text-base font-bold tabular ${
                  o.isCancelled ? "text-red-600 line-through" : "text-primary"
                }`}
              >
                {formatVND(o.total)}
              </span>
            }
            badges={
              <>
                {o.isCancelled && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                    ĐÃ HUỶ
                  </span>
                )}
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium">
                  {PAYMENT_LABEL[o.paymentMethod] || o.paymentMethod}
                </span>
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
                  {o.itemCount} món
                </span>
              </>
            }
            meta={
              <>
                {o.staffName}
                <span className="float-right">
                  {new Date(o.createdAt).toLocaleString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </>
            }
          >
            {o.isCancelled && o.cancelReason && (
              <p className="rounded-md bg-red-50 px-2 py-1 text-[11px] text-red-700">
                Lý do huỷ: {o.cancelReason}
              </p>
            )}
          </MobileCard>
        ))}
      </MobileList>

      {/* 💻 MÁY TÍNH — bảng đầy đủ */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Mã đơn</th>
              <th className="px-4 py-3 font-medium">Thời gian</th>
              <th className="px-4 py-3 font-medium">Khách hàng</th>
              <th className="px-4 py-3 font-medium text-center">Số món</th>
              <th className="px-4 py-3 font-medium">Thanh toán</th>
              <th className="px-4 py-3 font-medium text-right">Tổng tiền</th>
              <th className="px-4 py-3 font-medium">Nhân viên</th>
            </tr>
          </thead>
          <tbody>
            {orders.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center text-muted-foreground"
                >
                  <Receipt className="mx-auto mb-2 h-8 w-8 opacity-40" />
                  {query
                    ? `Không tìm thấy đơn nào khớp "${query}"`
                    : status === "cancelled"
                    ? "Chưa có đơn nào bị huỷ"
                    : "Chưa có đơn hàng nào"}
                </td>
              </tr>
            ) : (
              pagedOrders.map((o: any) => (
                <tr
                  key={o.id}
                  className={`border-t transition-colors ${
                    o.isCancelled
                      ? "bg-red-50/40 hover:bg-red-50"
                      : "hover:bg-secondary/30"
                  }`}
                >
                  {/* Mã đơn */}
                  <td className="px-4 py-3">
                    <Link
                      href={`/orders/${o.id}`}
                      className={`font-mono text-xs font-semibold hover:underline ${
                        o.isCancelled
                          ? "text-red-600 line-through"
                          : "text-primary"
                      }`}
                    >
                      {o.code}
                    </Link>
                    {o.isCancelled && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        <Ban className="h-3 w-3" /> ĐÃ HUỶ
                      </span>
                    )}
                    {o.isCancelled && o.cancelReason && (
                      <p className="mt-0.5 text-[11px] text-red-600">
                        {o.cancelReason}
                      </p>
                    )}
                  </td>

                  {/* Thời gian */}
                  <td className="px-4 py-3 text-muted-foreground">
                    {new Date(o.createdAt).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", // giờ Việt Nam — máy chủ chạy UTC
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>

                  {/* Khách */}
                  <td className="px-4 py-3">
                    <p className="font-medium">{o.customerName}</p>
                    {o.customerPhone && (
                      <p className="text-xs text-muted-foreground">
                        {o.customerPhone}
                      </p>
                    )}
                  </td>

                  {/* Số món */}
                  <td className="px-4 py-3 text-center tabular">
                    {o.itemCount}
                  </td>

                  {/* Thanh toán */}
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs">
                      <CreditCard className="h-3 w-3" />
                      {PAYMENT_LABEL[o.paymentMethod] || o.paymentMethod}
                    </span>
                  </td>

                  {/* Tổng tiền */}
                  <td
                    className={`px-4 py-3 text-right font-semibold tabular ${
                      o.isCancelled
                        ? "text-red-400 line-through"
                        : "text-primary"
                    }`}
                  >
                    {formatVND(o.total)}
                  </td>

                  {/* Nhân viên */}
                  <td className="px-4 py-3 text-muted-foreground">
                    {o.staffName}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        </div>
      </Card>

      {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button asChild size="sm" variant="outline" disabled={safePage <= 1}>
            <Link href={pageHref(Math.max(1, safePage - 1))}>
              <ChevronLeft className="h-4 w-4" /> Trước
            </Link>
          </Button>

          {Array.from(new Set([1, safePage - 1, safePage, safePage + 1, totalPages]))
            .filter((n) => n >= 1 && n <= totalPages)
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
                    n === safePage
                      ? "border-primary bg-primary text-primary-foreground"
                      : "hover:bg-secondary"
                  )}
                >
                  {n}
                </Link>
              </span>
            ))}

          <Button asChild size="sm" variant="outline" disabled={safePage >= totalPages}>
            <Link href={pageHref(Math.min(totalPages, safePage + 1))}>
              Sau <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  )
}