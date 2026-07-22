import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { Card } from "@/components/ui/card"
import { ReservationActions } from "./reservation-actions"
import { resStatusMeta } from "@/lib/reservation-meta"
import { formatVND, formatDateTime, cn } from "@/lib/utils"
import { ArrowLeft, CalendarClock, Wallet, Undo2, User } from "lucide-react"

export const dynamic = "force-dynamic"

const PAY_LABEL: Record<string, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
  CARD: "Quẹt thẻ",
  MIXED: "Hỗn hợp",
}

export default async function ReservationDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"].includes(role)) redirect("/")
  const canRefund = ["OWNER", "ADMIN", "MANAGER"].includes(role)

  const r: any = await db.reservation.findUnique({
    where: { id: params.id },
    include: {
      customer: true,
      staff: { select: { name: true } },
      branch: { select: { name: true } },
      product: { select: { name: true } },
      payments: { orderBy: { paidAt: "desc" } },
    },
  })
  if (!r) return notFound()

  const st = resStatusMeta(r.status)
  const depositLeft = r.depositTotal - r.refundTotal
  const conLai = r.quotedPrice > 0 ? Math.max(0, r.quotedPrice - depositLeft) : 0
  const overdue =
    r.holdUntil && new Date(r.holdUntil) < new Date() && st.open

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      {/* Đầu trang */}
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href="/reservations"
          className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <CalendarClock className="h-5 w-5 text-primary" />
        <h1 className="font-mono text-lg font-bold">{r.code}</h1>
        <span className={cn("rounded-full border px-2 py-0.5 text-xs font-bold", st.cls)}>
          {st.label}
        </span>
        {overdue && (
          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
            QUÁ HẠN GIỮ
          </span>
        )}
      </div>

      {/* Tiền — thứ nhìn đầu tiên */}
      <Card className="border-violet-300 bg-violet-50/50 p-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <p className="text-[11px] uppercase text-muted-foreground">Giá đã báo</p>
            <p className="mt-0.5 text-lg font-bold tabular">
              {r.quotedPrice > 0
                ? formatVND(r.quotedPrice)
                : (r as any).quotedNote
                ? null
                : "—"}
            </p>
            {/* 🆕 Giá báo dạng chữ — khi chưa chốt được số chính xác */}
            {r.quotedPrice === 0 && (r as any).quotedNote && (
              <p className="mt-0.5 text-base font-semibold leading-tight">
                {(r as any).quotedNote}
              </p>
            )}
          </div>
          <div>
            <p className="text-[11px] uppercase text-violet-800">Đang giữ cọc</p>
            <p className="mt-0.5 text-lg font-bold tabular text-violet-900">
              {formatVND(depositLeft)}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase text-muted-foreground">
              Còn phải thu
            </p>
            <p className="mt-0.5 text-lg font-bold tabular text-primary">
              {r.quotedPrice > 0 ? formatVND(conLai) : "—"}
            </p>
            {r.quotedPrice === 0 && (r as any).quotedNote && (
              <p className="text-[10px] text-muted-foreground">
                chưa chốt giá
              </p>
            )}
          </div>
        </div>
        <p className="mt-2 text-[11px] text-violet-800">
          ⓘ Tiền cọc là tiền shop <b>giữ hộ khách</b> — chưa phải doanh thu.
        </p>
      </Card>

      {/* Hành động */}
      <ReservationActions
        id={r.id}
        status={r.status}
        depositLeft={depositLeft}
        canRefund={canRefund}
      />

      {/* Thông tin */}
      <Card className="p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <User className="h-4 w-4" /> Khách &amp; nội dung đặt
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Info label="Khách" value={r.customer?.name || "—"} />
          <Info label="SĐT" value={r.customer?.phone ?? "—"} mono />
          <Info label="Khách muốn mua" value={r.wantNote} full />
          {r.productName && <Info label="Sản phẩm" value={r.product?.name} />}
          {r.unitId && <Info label="Máy đang giữ" value="🔒 Đã gắn IMEI" />}
          <Info
            label="Hẹn có hàng"
            value={
              r.expectedDate
                ? new Date(r.expectedDate).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })
                : "—"
            }
          />
          <Info
            label="Giữ tới"
            value={
              r.holdUntil
                ? new Date(r.holdUntil).toLocaleDateString("vi-VN", {
                    timeZone: "Asia/Ho_Chi_Minh",
                  })
                : "—"
            }
            danger={!!overdue}
          />
          <Info label="Chi nhánh" value={r.branch?.name ?? "—"} />
          <Info label="NV tạo" value={r.staff?.name ?? "—"} />
          <Info label="Tạo lúc" value={formatDateTime(r.createdAt)} />
          {r.note && <Info label="Ghi chú" value={r.note} full />}
          {r.cancelReason && (
            <Info label="Lý do huỷ" value={r.cancelReason} full danger />
          )}
        </div>
      </Card>

      {/* Sổ cọc */}
      <Card className="p-4">
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
          <Wallet className="h-4 w-4" /> Sổ tiền cọc
        </p>
        {r.payments.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            Khách chưa cọc đồng nào
          </p>
        ) : (
          <div className="space-y-2">
            {r.payments.map((p: any) => (
              <div
                key={p.id}
                className={cn(
                  "flex items-start justify-between gap-2 rounded-lg border p-2.5",
                  p.type === "REFUND" && "border-red-200 bg-red-50/50"
                )}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {p.type === "DEPOSIT" ? (
                      <span className="text-violet-700">Khách cọc</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-red-700">
                        <Undo2 className="h-3 w-3" /> Hoàn cọc
                      </span>
                    )}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {PAY_LABEL[p.method] ?? p.method}
                    </span>
                  </p>
                  {p.note && (
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {p.note}
                    </p>
                  )}
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {formatDateTime(p.paidAt)}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 text-base font-bold tabular",
                    p.type === "DEPOSIT" ? "text-violet-700" : "text-red-600"
                  )}
                >
                  {p.type === "DEPOSIT" ? "+" : "−"}
                  {formatVND(p.amount)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <div className="h-8" />
    </div>
  )
}

function Info({
  label,
  value,
  mono,
  full,
  danger,
}: {
  label: string
  value: any
  mono?: boolean
  full?: boolean
  danger?: boolean
}) {
  return (
    <div className={full ? "sm:col-span-2" : ""}>
      <p className="text-[11px] uppercase text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5 text-sm font-medium",
          mono && "font-mono",
          danger && "text-red-600"
        )}
      >
        {value}
      </p>
    </div>
  )
}
