import Link from "next/link"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatIMEI, formatVND, formatDateTime } from "@/lib/utils"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import { SHOP } from "@/lib/shop-config"
import {
  MobileList,
  MobileCard,
  FilterSheet,
  SheetGroup,
  SheetChip,
  Fab,
} from "@/components/shared/mobile-ui"
import {
  WARRANTY_STATUSES,
  VALID_WARRANTY_STATUSES,
  warrantyStatusMeta,
  OPEN_WARRANTY_STATUSES,
} from "@/lib/warranty-status"
import {
  REPAIR_TYPES,
  repairTypeMeta,
  REPAIR_PLACES,
  repairPlaceCls,
} from "@/lib/repair-meta"
import { Wrench, Plus, Clock, ChevronLeft, ChevronRight,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  X,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Trang Bảo hành — danh sách phiếu BH (Care+)
 *
 * ⚠️ ENUM CHUẨN THEO schema.prisma:
 *    WarrantyStatus = ACTIVE · IN_REPAIR · DONE · REJECTED · EXPIRED
 *
 * 💰 MÔ HÌNH LÃI MỚI (áp cho MỌI phiếu — kể cả máy lạ):
 *    Lãi sửa = cost (tiền sửa thu khách) − partsCost (tiền linh kiện)
 *    - Máy lạ (khách mang tới, KHÔNG có trong kho) → w.unit = null,
 *      vẫn tính được Lãi sửa vì cost & partsCost nằm thẳng trên phiếu.
 *    - Máy shop còn BH sửa free: cost=0, có thể ÂM nếu tốn linh kiện (shop chịu — đúng thực tế).
 *    → Bỏ hẳn cột "Lãi gộp" cũ (lãi bán máy) vì máy lạ thì rỗng, máy shop thì trùng báo cáo bán hàng.
 *
 * 🔒 Cột "Lãi sửa" CHỈ hiện với OWNER (bảo mật giá vốn linh kiện — Blueprint §3)
 */

// Dropdown lọc trạng thái
const STATUS_FILTER_OPTIONS = [
  { value: "", label: "Tất cả" },
  ...WARRANTY_STATUSES.map((s) => ({ value: s.key, label: s.label })),
]

// Nhãn + màu badge cho từng trạng thái
/* Nhãn + màu lấy từ nguồn duy nhất — xem lib/warranty-status.ts */
const STATUS_META: any = Object.fromEntries(
  WARRANTY_STATUSES.map((s) => [s.key, { label: s.label, className: s.cls }])
)

const VALID_STATUSES = VALID_WARRANTY_STATUSES as string[]

// 🔴 ĐÃ XOÁ hàm formatDateTime cục bộ ở đây.
//    Nó thiếu timeZone nên hiện sớm hơn giờ Việt Nam 7 tiếng (9h52 → 02:52),
//    và vì trùng tên nên nó CHE MẤT hàm dùng chung đã vá đúng trong lib/utils.
//    Giờ dùng thẳng hàm chung — sửa một chỗ, cả app đúng theo.

export default async function WarrantyPage({
  searchParams,
}: {
  searchParams?: {
    status?: string
    page?: string
    from?: string
    to?: string
    rtype?: string // 🆕 lọc theo phân loại phiếu
    rplace?: string // 🆕 lọc theo thợ / nơi sửa
  }
}) {
  const session = await auth()
  const role = (session?.user as any)?.role as string
  const isOwner = role === "OWNER"

  const statusParam = searchParams?.status ?? ""
  const statusFilter = VALID_STATUSES.includes(statusParam)
    ? (statusParam as any)
    : undefined

  const wWhere: any = {}
  if (statusFilter) wWhere.status = statusFilter
  // 🆕 Lọc theo nhóm việc (sửa khách lẻ · bảo hành máy shop · máy nhà...)
  const rtype = searchParams?.rtype || ""
  /** Giữ nguyên các bộ lọc khác khi đổi phân loại */
  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    const merged = { ...(searchParams ?? {}), ...patch, page: undefined }
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, String(v))
    const q = p.toString()
    return q ? `/warranty?${q}` : "/warranty"
  }
  if (rtype) wWhere.repairType = rtype
  // 🆕 Lọc theo THỢ / nơi sửa — để biết tháng này ai nhận bao nhiêu máy
  const rplace = searchParams?.rplace || ""
  // Bao nhiêu bộ lọc đang bật — hiện trên nút "Bộ lọc", và quyết định
  // khối lọc có tự mở sẵn hay không.
  const activeCount = [
    statusFilter,
    rtype,
    rplace,
    searchParams?.from || searchParams?.to,
  ].filter(Boolean).length

  if (rplace) wWhere.repairPlace = rplace
  if (searchParams?.from || searchParams?.to) {
    wWhere.receivedAt = {
      ...(searchParams.from ? { gte: new Date(searchParams.from + "T00:00:00") } : {}),
      ...(searchParams.to ? { lte: new Date(searchParams.to + "T23:59:59") } : {}),
    }
  }

  // 🆕 ĐANG GIỮ BAO NHIÊU MÁY CỦA KHÁCH — đếm trên TOÀN BỘ, không theo bộ lọc.
  //    Đây là con số phải nhìn thấy mỗi sáng: máy khách còn nằm ở shop.
  const holdingCount = await db.warranty.count({
    where: { status: { in: OPEN_WARRANTY_STATUSES as any } },
  })

  const warranties = await db.warranty.findMany({
    where: wWhere,
    // KHÔNG dùng `select` ở cấp ngoài → tự trả về mọi trường vô hướng của Warranty
    // (gồm cost + partsCost) để tính Lãi sửa. Chỉ `include` các quan hệ cần hiển thị.
    include: {
      customer: { select: { name: true, phone: true } },
      // ✅ unit là quan hệ TÙY CHỌN: máy lạ → null. Chỉ lấy field cần cho IMEI/Model.
      unit: {
        select: {
          imei: true,
          product: { select: { name: true } },
        },
      },
    },
    orderBy: { receivedAt: "desc" },
  })

  // ===== PHÂN TRANG 15 DÒNG/TRANG =====
  const PAGE_SIZE = 15
  const page = Math.max(1, Number(searchParams?.page) || 1)
  const totalPages = Math.max(1, Math.ceil(warranties.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const pagedWarranties = warranties.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  )
  const pageHref = (p: number) =>
    `/warranty?${statusParam ? `status=${statusParam}&` : ""}page=${p}`

  const totalColumns = isOwner ? 10 : 9 // 🆕 +2 cột Phân loại · Nơi sửa

  return (
    <div className="p-4 md:p-6">
      {/* Tiêu đề + hành động */}
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Wrench className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">{SHOP.careBrand}</h1>
            <p className="text-sm text-muted-foreground">
              Sửa chữa & Bảo hành — tra theo IMEI/Serial
            </p>
          </div>
        </div>

        {/* 📱 Điện thoại: nút chính chiếm cả hàng, 2 nút phụ chia đôi bên dưới */}
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
          <Button asChild size="lg" className="col-span-2 sm:order-3">
            <Link href="/warranty/new">
              <Plus className="mr-1 h-4 w-4" /> Tiếp nhận máy
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="sm:order-1">
            <Link href="/warranty/expiring">
              <Clock className="mr-1 h-4 w-4" /> Sắp hết BH
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="sm:order-2">
            <Link href="/warranty/exchange">
              <RefreshCw className="mr-1 h-4 w-4" />
              <span className="sm:hidden">Đổi BH</span>
              <span className="hidden sm:inline">Đổi BH phụ kiện</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* ═══ THANH TÓM TẮT + BỘ LỌC GỌN ═══
          Trước đây 4 dãy nút xổ thẳng ra màn hình, chiếm gần nửa trang và
          trên điện thoại phải cuộn mãi mới tới bảng. Giờ gom vào một khối
          đóng/mở được — mặc định ĐÓNG, tự MỞ khi đang có bộ lọc bật. */}

      {/* Đang giữ bao nhiêu máy — con số phải nhìn thấy mỗi sáng */}
      {holdingCount > 0 && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
          <Wrench className="h-4 w-4 shrink-0 text-amber-700" />
          <p className="text-sm leading-tight text-amber-900">
            Đang giữ <b>{holdingCount}</b> máy của khách
            <span className="hidden text-xs text-amber-700 sm:inline">
              {" "}· gồm cả máy sửa xong chờ lấy
            </span>
          </p>
        </div>
      )}

      {/* 💻 MÁY TÍNH — bộ lọc đóng/mở giữa trang */}
      <details open={activeCount > 0} className="group mb-4 hidden md:block">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg border bg-card px-3 py-2 transition hover:bg-secondary/50">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="text-sm font-medium">Bộ lọc</span>
          {activeCount > 0 ? (
            <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
              {activeCount} đang bật
            </span>
          ) : (
            <span className="truncate text-xs text-muted-foreground">
              thời gian · trạng thái · phân loại · nơi sửa
            </span>
          )}
          <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-muted-foreground transition group-open:rotate-180" />
        </summary>

        <div className="mt-2 space-y-3 rounded-lg border bg-card p-3">
          <DateRangeFilter defaultLabel="Tất cả thời gian" />

          <FilterRow label="Trạng thái">
            <Chip href={hrefWith({ status: undefined })} on={!statusFilter}>
              Tất cả
            </Chip>
            {WARRANTY_STATUSES.map((st) => (
              <Chip
                key={st.key}
                href={hrefWith({ status: st.key })}
                on={statusFilter === st.key}
                cls={st.cls}
                title={st.longLabel}
              >
                {st.label}
                {!st.closed && <span className="ml-1 opacity-70">●</span>}
              </Chip>
            ))}
          </FilterRow>

          <FilterRow label="Phân loại">
            <Chip href={hrefWith({ rtype: undefined })} on={!rtype}>
              Tất cả
            </Chip>
            {REPAIR_TYPES.map((t) => (
              <Chip
                key={t.key}
                href={hrefWith({ rtype: t.key })}
                on={rtype === t.key}
                cls={t.cls}
                title={t.hint}
              >
                {t.label}
              </Chip>
            ))}
          </FilterRow>

          <FilterRow label="Nơi sửa">
            <Chip href={hrefWith({ rplace: undefined })} on={!rplace}>
              Tất cả
            </Chip>
            {REPAIR_PLACES.map((x) => (
              <Chip
                key={x.name}
                href={hrefWith({ rplace: x.name })}
                on={rplace === x.name}
                cls={x.cls}
              >
                {x.name}
              </Chip>
            ))}
          </FilterRow>

          {activeCount > 0 && (
            <Link
              href="/warranty"
              className="inline-flex items-center gap-1 text-xs font-medium text-destructive hover:underline"
            >
              <X className="h-3 w-3" /> Xoá toàn bộ bộ lọc
            </Link>
          )}
        </div>
      </details>

      {/* 📱 ĐIỆN THOẠI — bộ lọc trượt từ đáy lên */}
      <div className="mb-3 md:hidden">
        <FilterSheet activeCount={activeCount} onClear="/warranty">
          <DateRangeFilter defaultLabel="Tất cả thời gian" />

          <SheetGroup label="Trạng thái">
            <SheetChip href={hrefWith({ status: undefined })} on={!statusFilter}>
              Tất cả
            </SheetChip>
            {WARRANTY_STATUSES.map((st) => (
              <SheetChip
                key={st.key}
                href={hrefWith({ status: st.key })}
                on={statusFilter === st.key}
                cls={st.cls}
              >
                {st.label}
              </SheetChip>
            ))}
          </SheetGroup>

          <SheetGroup label="Phân loại">
            <SheetChip href={hrefWith({ rtype: undefined })} on={!rtype}>
              Tất cả
            </SheetChip>
            {REPAIR_TYPES.map((t) => (
              <SheetChip
                key={t.key}
                href={hrefWith({ rtype: t.key })}
                on={rtype === t.key}
                cls={t.cls}
              >
                {t.label}
              </SheetChip>
            ))}
          </SheetGroup>

          <SheetGroup label="Nơi sửa">
            <SheetChip href={hrefWith({ rplace: undefined })} on={!rplace}>
              Tất cả
            </SheetChip>
            {REPAIR_PLACES.map((x) => (
              <SheetChip
                key={x.name}
                href={hrefWith({ rplace: x.name })}
                on={rplace === x.name}
                cls={x.cls}
              >
                {x.name}
              </SheetChip>
            ))}
          </SheetGroup>
        </FilterSheet>
      </div>

      {/* 📱 ĐIỆN THOẠI — danh sách THẺ, không có bảng, không cuộn ngang */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <Wrench className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa có phiếu nào</p>
            {activeCount > 0 && (
              <Link
                href="/warranty"
                className="mt-2 inline-block text-sm font-medium text-primary underline"
              >
                Xoá bộ lọc
              </Link>
            )}
          </div>
        }
      >
        {pagedWarranties.map((w) => {
          const st = warrantyStatusMeta(w.status)
          const rt = repairTypeMeta((w as any).repairType)
          const lai = (w.cost ?? 0) - ((w as any).partsCost ?? 0)
          return (
            <MobileCard
              key={w.id}
              href={`/warranty/${w.id}`}
              accent={st.closed ? "border-l-stone-300" : "border-l-primary"}
              title={
                w.unit?.product.name ?? w.deviceName ?? "Máy khách mang tới"
              }
              subtitle={
                w.unit ? formatIMEI(w.unit.imei) : w.externalImei ?? w.code
              }
              right={
                isOwner && w.cost > 0 ? (
                  <span
                    className={cn(
                      "text-sm font-bold tabular",
                      lai < 0 ? "text-red-600" : "text-primary"
                    )}
                  >
                    {formatVND(lai)}
                  </span>
                ) : null
              }
              badges={
                <>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                      st.cls
                    )}
                  >
                    {st.label}
                  </span>
                  {rt && (
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        rt.cls
                      )}
                    >
                      {rt.label}
                    </span>
                  )}
                  {(w as any).repairPlace && (
                    <span
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                        repairPlaceCls((w as any).repairPlace)
                      )}
                    >
                      {(w as any).repairPlace}
                    </span>
                  )}
                </>
              }
              meta={
                <>
                  {w.customer.name} · {w.customer.phone}
                  <span className="float-right">
                    {formatDateTime(w.receivedAt)}
                  </span>
                </>
              }
            />
          )
        })}
      </MobileList>

      {/* 💻 MÁY TÍNH — giữ nguyên bảng đầy đủ */}
      <div className="hidden md:block">
      <Card className="overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Mã BH</th>
              <th className="hidden md:table-cell px-4 py-3 font-medium">IMEI</th>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Khách</th>
              <th className="hidden md:table-cell px-4 py-3 font-medium">Phân loại</th>
              <th className="hidden md:table-cell px-4 py-3 font-medium">Nơi sửa</th>
              {isOwner && (
                <th className="hidden md:table-cell px-4 py-3 font-medium text-right">Lãi sửa</th>
              )}
              <th className="px-4 py-3 font-medium">Trạng thái</th>
              <th className="hidden md:table-cell px-4 py-3 font-medium">Ngày nhận</th>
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
                    Bấm nút &quot;Tiếp nhận máy&quot; ở góc trên để bắt đầu.
                  </p>
                </td>
              </tr>
            ) : (
              pagedWarranties.map((w, i) => {
                const meta = STATUS_META[w.status] ?? {
                  label: w.status,
                  className: "bg-gray-100 text-gray-700",
                }

                // 💰 Lãi sửa = tiền sửa thu khách − tiền linh kiện.
                // Áp cho MỌI phiếu, kể cả máy lạ (unit = null). Có thể âm (BH free tốn linh kiện).
                const laiSua = (w.cost ?? 0) - ((w as any).partsCost ?? 0)

                // 🔧 Máy lạ: không có unit trong kho → chặn null, gắn nhãn rõ ràng.
                const isExternal = !w.unit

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
                    <td className="hidden md:table-cell px-4 py-3 font-mono text-xs">
                      {w.unit
                        ? formatIMEI(w.unit.imei)
                        : (w.externalImei ?? "—")}
                    </td>
                    <td className="px-4 py-3">
                      {w.unit ? (
                        w.unit.product.name
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          {w.deviceName ?? "Máy khách mang tới"}
                          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium text-stone-600">
                            máy lạ
                          </span>
                        </span>
                      )}
                                          {/* 📱 Trên điện thoại các cột phụ bị ẩn — dồn vào đây
                          để không mất thông tin, mà bảng vẫn đọc được */}
                      <div className="mt-1 space-y-0.5 md:hidden">
                        {(w.unit?.imei || w.externalImei) && (
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {w.unit ? formatIMEI(w.unit.imei) : w.externalImei}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1">
                          {(() => {
                            const m = repairTypeMeta((w as any).repairType)
                            return m ? (
                              <span className={cn("rounded-full border px-1.5 py-0.5 text-[10px] font-bold", m.cls)}>
                                {m.label}
                              </span>
                            ) : null
                          })()}
                          {(w as any).repairPlace && (
                            <span className={cn("rounded-full border px-1.5 py-0.5 text-[10px] font-bold", repairPlaceCls((w as any).repairPlace))}>
                              {(w as any).repairPlace}
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          {formatDateTime(w.receivedAt)}
                        </p>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {w.customer.name}
                      <br />
                      <span className="text-xs text-muted-foreground">
                        {w.customer.phone}
                      </span>
                    </td>

                    {/* 🆕 PHÂN LOẠI */}
                    <td className="hidden md:table-cell px-4 py-3">
                      {(() => {
                        const m = repairTypeMeta((w as any).repairType)
                        return m ? (
                          <span
                            className={cn(
                              "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold",
                              m.cls
                            )}
                          >
                            {m.label}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )
                      })()}
                    </td>

                    {/* 🆕 NƠI SỬA */}
                    <td className="hidden md:table-cell px-4 py-3">
                      {(w as any).repairPlace ? (
                        <span
                          className={cn(
                            "inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-bold",
                            repairPlaceCls((w as any).repairPlace)
                          )}
                        >
                          {(w as any).repairPlace}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>

                    {isOwner && (
                      <td
                        className={cn(
                          "hidden md:table-cell px-4 py-3 text-right font-semibold",
                          laiSua < 0 ? "text-red-600" : "text-primary"
                        )}
                      >
                        {formatVND(laiSua)}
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
                    <td className="hidden md:table-cell px-4 py-3 text-xs text-muted-foreground">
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
        </table></div>
      </Card>
      </div>

      {/* 📱 Nút chính nổi góc dưới — tầm với ngón cái */}
      <Fab href="/warranty/new" label="Tiếp nhận máy" />

      {/* ===== PHÂN TRANG 15 DÒNG/TRANG ===== */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2">
          <Button asChild size="sm" variant="outline" disabled={safePage <= 1}>
            <Link href={pageHref(Math.max(1, safePage - 1))}>
              <ChevronLeft className="h-4 w-4" /> Trước
            </Link>
          </Button>

          {Array.from(
            new Set([1, safePage - 1, safePage, safePage + 1, totalPages])
          )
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

          <Button
            asChild
            size="sm"
            variant="outline"
            disabled={safePage >= totalPages}
          >
            <Link href={pageHref(Math.min(totalPages, safePage + 1))}>
              Sau <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      )}
    </div>
  )
}

/* ==========================================================================
 * 2 KHỐI NHỎ DÙNG CHUNG CHO BỘ LỌC
 * Tách ra để 3 dãy lọc trông giống hệt nhau và không lặp lớp CSS 3 lần.
 * ========================================================================== */
function FilterRow({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-2">
      <span className="shrink-0 pt-1 text-xs font-semibold text-muted-foreground sm:w-20">
        {label}
      </span>
      {/* Trên điện thoại: cuộn ngang thay vì xuống dòng lung tung */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {children}
      </div>
      {/* Chừa chỗ cho nút nổi, không để nó đè lên phân trang */}
      <div className="h-24 md:hidden" />
    </div>
  )
}

function Chip({
  href,
  on,
  cls,
  title,
  children,
}: {
  href: string
  on: boolean
  cls?: string
  title?: string
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      title={title}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-bold transition",
        on
          ? cls
            ? `${cls} ring-2 ring-primary/50`
            : "border-primary bg-primary text-primary-foreground"
          : cls
          ? `${cls} opacity-60 hover:opacity-100`
          : "border-gray-300 hover:bg-secondary"
      )}
    >
      {children}
    </Link>
  )
}
