import Link from "next/link"
import { auth } from "@/auth"
import {
  getCareTasks,
  getCareStats,
  getCareTaskCounts,
  getCareReport,
  findCustomerCare,
} from "@/actions/care"
import { Card } from "@/components/ui/card"
import { CareClient } from "./care-client"
import { CARE_META } from "@/lib/care-script"
import { getCustomerStats } from "@/actions/customer"
import { DateRangeFilter } from "@/components/shared/date-range-filter"
import {
  MobileList,
  MobileCard,
  FilterSheet,
  SheetGroup,
  SheetChip,
} from "@/components/shared/mobile-ui"
import { CareScanButton } from "./care-scan-button"
import CareTodayProgress from "./care-today-progress"
import { cn, formatVND } from "@/lib/utils"
import {
  PhoneCall,
  CheckCircle2,
  TrendingUp,
  Target,
  Wallet,
  Search,
  BarChart3,
  MessageSquareWarning,
  Trophy,
  User,
  Users,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * TRANG CSKH — /care
 *
 * 🔄 BỔ SUNG 14/07/2026:
 *   • BỘ LỌC theo loại việc (sinh nhật · 3 ngày · 3 tháng · 9 tháng · ...)
 *     → getCareTasks({ type }) ĐÃ hỗ trợ từ lâu, chỉ là chưa ai truyền tham số
 *   • TÌM KHÁCH THEO SĐT ngay tại đây
 *   • BÁO CÁO công việc: loại việc nào chốt cao nhất · KHÁCH ĐANG PHÀN NÀN GÌ
 */

const OUTCOME_VI: Record<string, { label: string; color: string }> = {
  NO_ANSWER: { label: "Không nghe máy", color: "text-slate-500" },
  INTERESTED: { label: "Quan tâm", color: "text-blue-700" },
  NOT_NOW: { label: "Chưa cần", color: "text-amber-700" },
  REFUSED: { label: "Từ chối", color: "text-red-700" },
  CONVERTED: { label: "CHỐT ĐƠN", color: "text-emerald-700 font-bold" },
}

const SEGMENT_VI: Record<string, string> = {
  NEW: "Mới",
  ACTIVE: "Đang hoạt động",
  LOYAL: "Trung thành",
  VIP: "VIP",
  AT_RISK: "Nguy cơ rời bỏ",
  CHURNED: "Đã rời bỏ",
}

type SP = {
  type?: string
  phone?: string
  tab?: string
  kind?: string
  from?: string // 🆕 lọc thời gian cho tab Báo cáo
  to?: string
}

export default async function CarePage({ searchParams }: { searchParams: SP }) {
  const session = await auth()
  const role = (session?.user as any)?.role as string | undefined
  const canScan = ["OWNER", "ADMIN", "MANAGER"].includes(role ?? "")
  const canReport = ["OWNER", "ADMIN", "MANAGER"].includes(role ?? "")

  const tab = searchParams.tab === "report" && canReport ? "report" : "work"
  const activeType = searchParams.type
  const activeKind = searchParams.kind
  const phone = (searchParams.phone || "").trim()

  const [tasks, stats, counts, report, found, cusStats] = await Promise.all([
    tab === "work"
      ? getCareTasks({
          ...(activeType ? { type: activeType } : {}),
          ...(activeKind ? { kind: activeKind } : {}),
        })
      : Promise.resolve([]),
    getCareStats(30),
    getCareTaskCounts(),
    // 🆕 Báo cáo bám theo khoảng thời gian người dùng chọn
    tab === "report"
      ? getCareReport({ from: searchParams.from, to: searchParams.to })
      : Promise.resolve(null),
    phone ? findCustomerCare(phone) : Promise.resolve(null),
    // 🆕 Bức tranh tệp khách — để CSKH biết mình đang chăm ai
    getCustomerStats(),
  ])

  const totalOpen = Object.values(counts).reduce((s, n) => s + n, 0)

  // Tách rõ 2 trường hợp — để TypeScript thu hẹp được kiểu,
  // và để người đọc thấy ngay: hoặc tìm thấy khách, hoặc không.
  // findCustomerCare() trả 3 kiểu: null · không thấy · thấy khách.
  // Đi qua Server Action thì TypeScript không thu hẹp kiểu bằng `in` được nữa,
  // nên khai báo thẳng. Đây là code HIỂN THỊ, dữ liệu do chính hàm mình viết ra.
  const f = found as any
  const cust = f && f.customer ? f : null
  const notFound = f && f.notFound ? f : null

  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams()
    const m = { ...searchParams, ...patch }
    for (const [k, v] of Object.entries(m)) if (v) p.set(k, String(v))
    const s = p.toString()
    return s ? `/care?${s}` : "/care"
  }

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <PhoneCall className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Chăm sóc khách hàng</h1>
          <p className="text-sm text-muted-foreground">
            Việc hôm nay · Hệ thống tự đẩy ra, bạn chỉ việc gọi
          </p>
        </div>

        {canScan && (
          <div className="ml-auto">
            <CareScanButton />
          </div>
        )}
      </div>

      <CareTodayProgress />

      {/* ═══ 🆕 TỆP KHÁCH ĐANG CHĂM — cho CSKH nắm bức tranh tổng ═══
          ⚠️ CỐ Ý KHÔNG hiện doanh thu. CSKH cần biết CHĂM AI, không cần
             biết shop thu bao nhiêu tiền. */}
      {cusStats && (
        <Card className="mb-5 p-4">
          <div className="mb-3 flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold">Tệp khách đang chăm</h2>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border p-3">
              <p className="text-[11px] uppercase text-muted-foreground">Tổng khách</p>
              <p className="mt-0.5 text-2xl font-bold tabular">
                {cusStats.total.toLocaleString("vi-VN")}
              </p>
            </div>

            <div className="rounded-lg border border-amber-300 bg-amber-50/60 p-3">
              <p className="text-[11px] uppercase text-amber-800">👑 Khách VIP</p>
              <p className="mt-0.5 text-2xl font-bold tabular text-amber-800">
                {cusStats.vipCount.toLocaleString("vi-VN")}
              </p>
              <p className="text-[10px] text-amber-700">Ưu tiên gọi trước</p>
            </div>

            <div className="rounded-lg border border-orange-300 bg-orange-50/60 p-3">
              <p className="text-[11px] uppercase text-orange-800">⚠ Nguy cơ rời bỏ</p>
              <p className="mt-0.5 text-2xl font-bold tabular text-orange-800">
                {cusStats.atRiskCount.toLocaleString("vi-VN")}
              </p>
              <p className="text-[10px] text-orange-700">GỌI NGAY — còn cứu được</p>
            </div>

            <div className="rounded-lg border p-3">
              <p className="text-[11px] uppercase text-muted-foreground">
                Hồ sơ đầy đủ
              </p>
              <p
                className={cn(
                  "mt-0.5 text-2xl font-bold tabular",
                  cusStats.goodRate < 75 ? "text-red-600" : "text-green-700"
                )}
              >
                {cusStats.goodRate}%
              </p>
              <p className="text-[10px] text-muted-foreground">
                {cusStats.goodProfiles.toLocaleString("vi-VN")}/
                {cusStats.total.toLocaleString("vi-VN")} khách đủ thông tin
              </p>
            </div>
          </div>

          {/* Phân khúc — bấm vào mở thẳng danh sách khách nhóm đó */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[
              { k: "VIP", label: "👑 VIP" },
              { k: "LOYAL", label: "💚 Trung thành" },
              { k: "ACTIVE", label: "🔵 Đang hoạt động" },
              { k: "NEW", label: "⚪ Mới" },
              { k: "AT_RISK", label: "🟠 Nguy cơ rời bỏ" },
              { k: "CHURNED", label: "⚫ Đã rời bỏ" },
            ].map((x) => (
              <Link
                key={x.k}
                href={`/customers?segment=${x.k}`}
                className="rounded-full border px-3 py-1 text-xs font-medium transition hover:bg-secondary"
              >
                {x.label} ({(cusStats.bySegment[x.k] ?? 0).toLocaleString("vi-VN")})
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* ===== TÌM KHÁCH THEO SĐT ===== */}
      <form method="GET" className="mb-4 flex gap-2">
        {activeType && <input type="hidden" name="type" value={activeType} />}
        {tab === "report" && <input type="hidden" name="tab" value="report" />}
        <div className="relative max-w-md flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            name="phone"
            defaultValue={phone}
            placeholder="Khách gọi vào? Gõ SĐT để xem ngay họ là ai..."
            className="h-10 w-full rounded-md border border-gray-300 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>
        <button
          type="submit"
          className="h-10 rounded-md border px-4 text-sm font-medium hover:bg-secondary"
        >
          Tìm
        </button>
        {phone && (
          <Link
            href={href({ phone: undefined })}
            className="inline-flex h-10 items-center rounded-md border px-3 text-sm hover:bg-secondary"
          >
            Xoá
          </Link>
        )}
      </form>

      {/* ===== KẾT QUẢ TÌM SĐT ===== */}
      {notFound && (
        <Card className="mb-5 p-4">
          <p className="text-sm">
            Không tìm thấy khách nào có SĐT chứa <b>{notFound.phone}</b>.
          </p>
        </Card>
      )}

      {cust && (
        <Card className="mb-5 border-primary/40 bg-primary/5 p-5">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <User className="h-5 w-5 text-primary" />
            <div>
              <Link
                href={`/customers/${cust.customer.id}`}
                className="text-lg font-bold hover:underline"
              >
                {cust.customer.name || "(chưa có tên)"}
              </Link>
              <p className="font-mono text-sm text-muted-foreground">
                {cust.customer.phone} ·{" "}
                {SEGMENT_VI[cust.customer.segment as string] ?? cust.customer.segment}
              </p>
            </div>

            <div className="ml-auto flex flex-wrap gap-4 text-sm">
              <div className="text-right">
                <p className="text-xs uppercase text-muted-foreground">Đã mua</p>
                <p className="font-bold tabular">
                  {cust.customer.orderCount} đơn · {formatVND(cust.customer.totalSpent)}
                </p>
              </div>

              {cust.customer.totalDebt > 0 && (
                <div className="text-right">
                  <p className="text-xs uppercase text-red-700">Đang nợ</p>
                  <p className="font-bold tabular text-red-700">
                    {formatVND(cust.customer.totalDebt)}
                    {cust.customer.overdueDebt > 0 && " (QUÁ HẠN)"}
                  </p>
                </div>
              )}

              <div className="text-right">
                <p className="text-xs uppercase text-muted-foreground">Hồ sơ</p>
                <p
                  className={cn(
                    "font-bold tabular",
                    cust.customer.profileScore < 80 && "text-red-600"
                  )}
                >
                  {cust.customer.profileScore}%
                </p>
              </div>
            </div>
          </div>

          {cust.openTasks.length > 0 && (
            <div className="mb-3 rounded-md bg-white p-3">
              <p className="mb-1.5 text-xs font-bold uppercase text-muted-foreground">
                Việc đang chờ gọi ({cust.openTasks.length})
              </p>
              {cust.openTasks.map((t: any) => {
                const m = (CARE_META as any)[t.type] ?? { label: t.type, icon: "•" }
                return (
                  <p key={t.id} className="text-sm">
                    {m.icon} <b>{m.label}</b> — {t.context}
                  </p>
                )
              })}
            </div>
          )}

          {cust.history.length > 0 && (
            <div className="rounded-md bg-white p-3">
              <p className="mb-1.5 text-xs font-bold uppercase text-muted-foreground">
                Lần trước ai gọi, nói gì
              </p>
              <div className="space-y-1.5">
                {cust.history.slice(0, 5).map((h: any) => {
                  const o = OUTCOME_VI[h.outcome] ?? { label: h.outcome, color: "" }
                  return (
                    <p key={h.id} className="text-xs">
                      <span className="text-muted-foreground">
                        {new Date(h.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {h.staffName} ·{" "}
                      </span>
                      <span className={o.color}>{o.label}</span>
                      <span className="text-muted-foreground"> — {h.content}</span>
                    </p>
                  )
                })}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* ===== TAB ===== */}
      {canReport && (
        <div className="mb-4 flex gap-1.5">
          <Link
            href={href({ tab: undefined })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              tab === "work"
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:bg-secondary"
            )}
          >
            Việc hôm nay ({totalOpen})
          </Link>
          <Link
            href={href({ tab: "report" })}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium transition",
              tab === "report"
                ? "border-primary bg-primary text-primary-foreground"
                : "hover:bg-secondary"
            )}
          >
            <BarChart3 className="mr-1 inline h-3 w-3" />
            Báo cáo công việc
          </Link>
        </div>
      )}

      {/* ================= TAB: VIỆC HÔM NAY ================= */}
      {tab === "work" && (
        <>
          {/* ===== CHỈ SỐ ===== */}
          {stats && (
            <div className="mb-5 grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-5">
              <Card className={totalOpen > 0 ? "border-primary/40 bg-primary/5 p-4" : "p-4"}>
                <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
                  <Target className="h-3 w-3" /> Việc cần gọi
                </p>
                <p className="mt-1 text-3xl font-bold tabular text-primary">{totalOpen}</p>
              </Card>

              <Card className="p-4">
                <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
                  <PhoneCall className="h-3 w-3" /> Đã gọi (30 ngày)
                </p>
                <p className="mt-1 text-3xl font-bold tabular">{stats.totalCalls}</p>
              </Card>

              <Card className="border-green-300 bg-green-50/60 p-4">
                <p className="flex items-center gap-1 text-xs uppercase text-green-800">
                  <CheckCircle2 className="h-3 w-3" /> Chốt đơn
                </p>
                <p className="mt-1 text-3xl font-bold tabular text-green-800">
                  {stats.converted}
                </p>
              </Card>

              <Card className="p-4">
                <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
                  <TrendingUp className="h-3 w-3" /> Tỷ lệ chốt
                </p>
                <p
                  className={cn(
                    "mt-1 text-3xl font-bold tabular",
                    stats.conversionRate >= 10
                      ? "text-green-700"
                      : stats.totalCalls > 10
                      ? "text-amber-700"
                      : ""
                  )}
                >
                  {stats.conversionRate}%
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">Lành mạnh: 10–20%</p>
              </Card>

              <Card
                className={
                  stats.debtCalls > 0 && stats.debtRate < 50
                    ? "border-red-300 bg-red-50/60 p-4"
                    : "p-4"
                }
              >
                <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
                  <Wallet className="h-3 w-3" /> Đòi nợ thu được
                </p>
                <p
                  className={cn(
                    "mt-1 text-3xl font-bold tabular",
                    stats.debtCalls > 0 && stats.debtRate < 50 && "text-red-700"
                  )}
                >
                  {stats.debtRate}%
                </p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  {stats.debtCollected}/{stats.debtCalls} cuộc gọi thu được tiền
                </p>
              </Card>
            </div>
          )}

          {/* 📱 ĐIỆN THOẠI — gom 2 dãy lọc vào tấm trượt từ đáy */}
          <div className="mb-3 md:hidden">
            <FilterSheet
              activeCount={[activeKind, activeType].filter(Boolean).length}
              onClear="/care"
            >
              <SheetGroup label="Loại hoá đơn">
                <SheetChip href={href({ kind: undefined })} on={!activeKind}>
                  Tất cả
                </SheetChip>
                {[
                  { k: "NEW_SALE", label: "🛍️ Mua hàng mới" },
                  { k: "REPAIR", label: "🔧 Sửa chữa" },
                  { k: "WARRANTY", label: "🛡️ Bảo hành" },
                ].map((x) => (
                  <SheetChip
                    key={x.k}
                    href={href({ kind: x.k })}
                    on={activeKind === x.k}
                  >
                    {x.label} ({counts["KIND_" + x.k] ?? 0})
                  </SheetChip>
                ))}
              </SheetGroup>

              <SheetGroup label="Loại việc">
                <SheetChip href={href({ type: undefined })} on={!activeType}>
                  Tất cả ({totalOpen})
                </SheetChip>
                {Object.entries(CARE_META).map(([k, m]: any) => (
                  <SheetChip
                    key={k}
                    href={href({ type: k })}
                    on={activeType === k}
                  >
                    {m.icon} {m.label} ({counts[k] ?? 0})
                  </SheetChip>
                ))}
              </SheetGroup>
            </FilterSheet>
          </div>

          {/* 💻 MÁY TÍNH — giữ nguyên 2 dãy nút */}
          {/* ===== LỌC THEO LOẠI HOÁ ĐƠN ===== */}
          <div className="mb-2 hidden flex-wrap items-center gap-1.5 md:flex">
            <span className="text-xs font-semibold text-muted-foreground">
              Loại hoá đơn:
            </span>
            <Link
              href={href({ kind: undefined })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                !activeKind
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-secondary"
              )}
            >
              Tất cả
            </Link>
            {[
              { k: "NEW_SALE", icon: "🛍️", label: "Mua hàng mới" },
              { k: "REPAIR", icon: "🔧", label: "Sửa chữa · Kỹ thuật" },
              { k: "WARRANTY", icon: "🛡️", label: "Bảo hành" },
            ].map((x) => {
              const n = counts["KIND_" + x.k] ?? 0
              return (
                <Link
                  key={x.k}
                  href={href({ kind: x.k })}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    activeKind === x.k
                      ? "border-primary bg-primary text-primary-foreground"
                      : n === 0
                      ? "opacity-40 hover:opacity-70"
                      : "hover:bg-secondary"
                  )}
                >
                  {x.icon} {x.label} ({n})
                </Link>
              )
            })}
          </div>

          {/* ===== LỌC THEO LOẠI VIỆC — LUÔN HIỆN ĐỦ NÚT ===== */}
          {/* Bản cũ ẩn nút khi số việc = 0. Sai: chủ shop không biết tính năng
              có tồn tại hay không. Giờ hiện đủ, số 0 thì làm mờ. */}
          <div className="mb-4 hidden flex-wrap gap-1.5 md:flex">
            <Link
              href={href({ type: undefined })}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition",
                !activeType
                  ? "border-primary bg-primary text-primary-foreground"
                  : "hover:bg-secondary"
              )}
            >
              Tất cả ({totalOpen})
            </Link>

            {Object.entries(CARE_META).map(([k, m]: any) => {
              const n = counts[k] ?? 0
              return (
                <Link
                  key={k}
                  href={href({ type: k })}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition",
                    activeType === k
                      ? "border-primary bg-primary text-primary-foreground"
                      : n === 0
                      ? "border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600"
                      : `${m.bg} ${m.color} border ${m.border} hover:opacity-80`
                  )}
                >
                  {m.icon} {m.label} ({n})
                </Link>
              )
            })}
          </div>

          <CareClient tasks={tasks as any} />

          {/* ===== BẢNG XẾP HẠNG NHÂN VIÊN ===== */}
          {stats && stats.staff.length > 0 && (
            <Card className="mt-6 p-5">
              <h2 className="mb-3 text-sm font-semibold">Nhân viên CSKH · 30 ngày qua</h2>

              {/* 📱 ĐIỆN THOẠI — thẻ, có thanh tỷ lệ chốt */}
              <div className="space-y-2 md:hidden">
                {stats.staff.map((sv, i) => (
                  <div key={sv.staffId} className="rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {i === 0 && stats.staff.length > 1 && "🏆 "}
                        {sv.name}
                      </span>
                      <span className="text-lg font-bold tabular text-green-700">
                        {sv.converted}
                        <span className="ml-1 text-xs font-normal text-muted-foreground">
                          chốt
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-green-600"
                          style={{ width: `${Math.min(100, sv.rate)}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold">{sv.rate}%</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      Gọi {sv.calls} cuộc · Quan tâm {sv.interested}
                    </p>
                  </div>
                ))}
              </div>

              {/* 💻 MÁY TÍNH */}
              <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Nhân viên</th>
                    <th className="py-2 text-right">Cuộc gọi</th>
                    <th className="py-2 text-right">Quan tâm</th>
                    <th className="py-2 text-right">Chốt đơn</th>
                    <th className="py-2 text-right">Tỷ lệ</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.staff.map((s, i) => (
                    <tr key={s.staffId} className="border-t">
                      <td className="py-2.5 font-medium">
                        {i === 0 && stats.staff.length > 1 && "🏆 "}
                        {s.name}
                      </td>
                      <td className="py-2.5 text-right tabular">{s.calls}</td>
                      <td className="py-2.5 text-right tabular text-blue-700">
                        {s.interested}
                      </td>
                      <td className="py-2.5 text-right font-bold tabular text-green-700">
                        {s.converted}
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular">{s.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </Card>
          )}
        </>
      )}

      {/* ================= TAB: BÁO CÁO ================= */}
      {tab === "report" && report && (
        <>
          {/* 🆕 BỘ LỌC THỜI GIAN — hôm nay · hôm qua · tuần · tháng · năm · tuỳ chỉnh */}
          <DateRangeFilter defaultLabel="30 ngày qua" />

          <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs uppercase text-muted-foreground">
                Cuộc gọi · {report.rangeLabel}
              </p>
              <p className="mt-1 text-3xl font-bold tabular">{report.total}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs uppercase text-muted-foreground">Bắt máy</p>
              <p className="mt-1 text-3xl font-bold tabular">{report.answerRate}%</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {report.noAnswer} cuộc không ai nghe
              </p>
            </Card>
            <Card className="border-green-300 bg-green-50/60 p-4">
              <p className="text-xs uppercase text-green-800">Chốt đơn</p>
              <p className="mt-1 text-3xl font-bold tabular text-green-800">
                {report.converted}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs uppercase text-muted-foreground">Tỷ lệ chốt</p>
              <p className="mt-1 text-3xl font-bold tabular">{report.conversionRate}%</p>
            </Card>
          </div>

          {/* ===== LOẠI VIỆC NÀO HIỆU QUẢ NHẤT ===== */}
          <Card className="mb-5 p-5">
            <h2 className="mb-1 text-sm font-bold">Loại việc nào đáng gọi nhất?</h2>
            <p className="mb-3 text-xs text-muted-foreground">
              Biết loại nào chốt cao → dồn thời gian nhân viên vào đó, bỏ loại vô ích.
            </p>
            {/* 📱 ĐIỆN THOẠI — thẻ */}
            <div className="space-y-2 md:hidden">
              {report.typeRows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Chưa có cuộc gọi nào trong khoảng {report.rangeLabel}.
                </p>
              ) : (
                report.typeRows.map((r) => {
                  const m = (CARE_META as any)[r.type] ?? { label: r.type, icon: "•" }
                  return (
                    <div key={r.type} className="rounded-lg border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-medium">
                          {m.icon} {m.label}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-lg font-bold tabular",
                            r.rate >= 15
                              ? "text-green-700"
                              : r.rate < 5 && r.calls >= 10
                              ? "text-red-600"
                              : ""
                          )}
                        >
                          {r.rate}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.min(100, r.rate)}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted-foreground">
                        Gọi {r.calls} · Bắt máy {r.answerRate}% · Quan tâm{" "}
                        {r.interested} · Chốt <b className="text-green-700">{r.converted}</b>
                      </p>
                    </div>
                  )
                })
              )}
            </div>

            {/* 💻 MÁY TÍNH */}
            <div className="hidden overflow-x-auto md:block"><table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2">Loại việc</th>
                  <th className="py-2 text-right">Đã gọi</th>
                  <th className="py-2 text-right">Bắt máy</th>
                  <th className="py-2 text-right">Quan tâm</th>
                  <th className="py-2 text-right">Chốt</th>
                  <th className="py-2 text-right">Tỷ lệ chốt</th>
                </tr>
              </thead>
              <tbody>
                {report.typeRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      Chưa có cuộc gọi nào trong khoảng {report.rangeLabel}.
                    </td>
                  </tr>
                ) : (
                  report.typeRows.map((r) => {
                    const m = (CARE_META as any)[r.type] ?? { label: r.type, icon: "•", color: "" }
                    return (
                      <tr key={r.type} className="border-t">
                        <td className="py-2.5 font-medium">
                          {m.icon} {m.label}
                        </td>
                        <td className="py-2.5 text-right tabular">{r.calls}</td>
                        <td className="py-2.5 text-right tabular text-muted-foreground">
                          {r.answerRate}%
                        </td>
                        <td className="py-2.5 text-right tabular text-blue-700">
                          {r.interested}
                        </td>
                        <td className="py-2.5 text-right font-bold tabular text-green-700">
                          {r.converted}
                        </td>
                        <td
                          className={cn(
                            "py-2.5 text-right font-bold tabular",
                            r.rate >= 15
                              ? "text-green-700"
                              : r.rate < 5 && r.calls >= 10
                              ? "text-red-600"
                              : ""
                          )}
                        >
                          {r.rate}%
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table></div>
          </Card>

          {/* ===== 🆕 THEO NHÂN VIÊN — ai gọi nhiều, ai chốt giỏi ===== */}
          <Card className="mb-5 p-5">
            <h2 className="mb-1 text-sm font-bold">Nhân viên làm được gì?</h2>
            <p className="mb-3 text-xs text-muted-foreground">
              Số liệu trong khoảng <b>{report.rangeLabel}</b>. Cột Chốt là thứ đáng
              thưởng — gọi nhiều mà không chốt thì cần kèm lại cách nói.
            </p>
            {/* 📱 ĐIỆN THOẠI — thẻ */}
            <div className="space-y-2 md:hidden">
              {report.staffRows.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Chưa có cuộc gọi nào trong khoảng này.
                </p>
              ) : (
                report.staffRows.map((r, i) => (
                  <div key={r.staffId} className="rounded-lg border p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {i === 0 && report.staffRows.length > 1 && "🏆 "}
                        {r.name}
                      </span>
                      <span className="text-lg font-bold tabular text-green-700">
                        {r.converted}
                        <span className="ml-1 text-xs font-normal text-muted-foreground">
                          chốt
                        </span>
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                        <div
                          className="h-full rounded-full bg-green-600"
                          style={{ width: `${Math.min(100, r.rate)}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold">{r.rate}%</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      Gọi {r.calls} · Bắt máy {r.answerRate}% · Quan tâm {r.interested}
                    </p>
                  </div>
                ))
              )}
            </div>

            {/* 💻 MÁY TÍNH */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2">Nhân viên</th>
                    <th className="py-2 text-right">Đã gọi</th>
                    <th className="py-2 text-right">Bắt máy</th>
                    <th className="py-2 text-right">Quan tâm</th>
                    <th className="py-2 text-right">Chốt</th>
                    <th className="py-2 text-right">Tỷ lệ chốt</th>
                  </tr>
                </thead>
                <tbody>
                  {report.staffRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        Chưa có cuộc gọi nào trong khoảng này.
                      </td>
                    </tr>
                  ) : (
                    report.staffRows.map((r, i) => (
                      <tr key={r.staffId} className="border-t">
                        <td className="py-2.5 font-medium">
                          {i === 0 && report.staffRows.length > 1 && "🏆 "}
                          {r.name}
                        </td>
                        <td className="py-2.5 text-right tabular">{r.calls}</td>
                        <td className="py-2.5 text-right tabular text-muted-foreground">
                          {r.answerRate}%
                        </td>
                        <td className="py-2.5 text-right tabular text-blue-700">
                          {r.interested}
                        </td>
                        <td className="py-2.5 text-right font-bold tabular text-green-700">
                          {r.converted}
                        </td>
                        <td
                          className={cn(
                            "py-2.5 text-right font-bold tabular",
                            r.rate >= 15
                              ? "text-green-700"
                              : r.rate < 5 && r.calls >= 10
                              ? "text-red-600"
                              : ""
                          )}
                        >
                          {r.rate}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {/* ===== 🔴 VẤN ĐỀ GẶP PHẢI — tiếng nói khách hàng ===== */}
          <Card className="mb-5 border-amber-300 bg-amber-50/40 p-5">
            <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-amber-900">
              <MessageSquareWarning className="h-4 w-4" />
              Vấn đề gặp phải — khách từ chối vì cái gì?
            </h2>
            <p className="mb-3 text-xs text-amber-800">
              Nhân viên gõ nội dung cuộc gọi mỗi ngày. Đây là chỗ khách nói thật.
              <b> Chưa ai từng đọc lại chúng.</b>
            </p>

            {report.problems.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Chưa có cuộc gọi nào bị từ chối kèm ghi chú.
              </p>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto">
                {report.problems.map((p) => {
                  const m = (CARE_META as any)[p.purpose] ?? { label: p.purpose, icon: "•" }
                  const o = OUTCOME_VI[p.outcome] ?? { label: p.outcome, color: "" }
                  return (
                    <div key={p.id} className="rounded-md border bg-white p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                        <Link
                          href={`/customers/${p.customerId}`}
                          className="font-semibold hover:underline"
                        >
                          {p.customerName}
                        </Link>
                        <span className="font-mono text-muted-foreground">{p.phone}</span>
                        <span className="text-muted-foreground">
                          · {m.icon} {m.label}
                        </span>
                        <span className={cn("font-semibold", o.color)}>· {o.label}</span>
                        <span className="ml-auto text-muted-foreground">
                          {p.staffName} · {new Date(p.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                        </span>
                      </div>
                      <p className="text-sm">“{p.content}”</p>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>

          {/* ===== 🟢 CHỐT ĐƠN — nói gì mà chốt được? ===== */}
          {report.wins.length > 0 && (
            <Card className="border-emerald-300 bg-emerald-50/40 p-5">
              <h2 className="mb-1 flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                <Trophy className="h-4 w-4" />
                Chốt đơn — nhân viên đã nói gì?
              </h2>
              <p className="mb-3 text-xs text-emerald-800">
                Đọc để biết câu nào ăn tiền. Rồi dạy lại cho cả team.
              </p>
              <div className="max-h-[300px] space-y-2 overflow-y-auto">
                {report.wins.map((w) => {
                  const m = (CARE_META as any)[w.purpose] ?? { label: w.purpose, icon: "•" }
                  return (
                    <div key={w.id} className="rounded-md border bg-white p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold">{w.customerName}</span>
                        <span className="font-mono text-muted-foreground">{w.phone}</span>
                        <span className="text-muted-foreground">
                          · {m.icon} {m.label}
                        </span>
                        <span className="ml-auto text-muted-foreground">
                          🏆 {w.staffName} ·{" "}
                          {new Date(w.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}
                        </span>
                      </div>
                      <p className="text-sm">“{w.content}”</p>
                    </div>
                  )
                })}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}