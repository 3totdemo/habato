import Link from "next/link"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getStocktakes } from "@/actions/stocktake"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { MobileList, MobileCard, Fab } from "@/components/shared/mobile-ui"
import { formatVND, formatDateTime, cn } from "@/lib/utils"
import { ClipboardCheck, Plus, AlertTriangle } from "lucide-react"

export const dynamic = "force-dynamic"
const ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTING"]

export default async function KiemKhoPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!ROLES.includes(role)) redirect("/")
  const canCount = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"].includes(role)

  const rows = await getStocktakes()
  const dangMo = rows.filter((r: any) => r.status === "OPEN")

  const badge = (r: any) =>
    r.status === "OPEN" ? (
      <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
        ĐANG KIỂM
      </span>
    ) : r.status === "COMPLETED" ? (
      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
        Đã chốt
      </span>
    ) : (
      <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-700">
        Đã huỷ
      </span>
    )

  return (
    <div className="p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-2xl font-bold">Kiểm kho</h1>
            <p className="text-sm text-muted-foreground">
              Đếm lại máy trong kho bằng cách quét IMEI · phát hiện thất thoát
            </p>
          </div>
        </div>
        {canCount && (
          <Button asChild size="lg" className="hidden md:inline-flex">
            <Link href="/kiem-kho/new">
              <Plus className="mr-1 h-4 w-4" /> Mở phiếu kiểm
            </Link>
          </Button>
        )}
      </div>

      {dangMo.length > 0 && (
        <div className="mb-4 rounded-lg border-2 border-amber-400 bg-amber-50 p-3">
          <p className="text-sm font-bold text-amber-900">
            ⏳ Có {dangMo.length} phiếu đang kiểm dở
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {dangMo.map((r: any) => (
              <Link
                key={r.id}
                href={`/kiem-kho/${r.id}`}
                className="rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900"
              >
                {r.code} · {r.branchName} · {r.found}/{r.expectedCount}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 📱 Thẻ */}
      <MobileList
        empty={
          <div className="rounded-xl border p-8 text-center text-muted-foreground">
            <ClipboardCheck className="mx-auto mb-2 h-8 w-8 opacity-40" />
            <p className="text-sm">Chưa có đợt kiểm kho nào</p>
            <p className="mt-1 text-[11px]">
              Nên kiểm định kỳ mỗi tháng — càng lâu càng khó truy khi mất hàng
            </p>
          </div>
        }
      >
        {rows.map((r: any) => (
          <MobileCard
            key={r.id}
            href={`/kiem-kho/${r.id}`}
            accent={
              r.status === "OPEN"
                ? "border-l-amber-500"
                : r.missing > 0
                ? "border-l-red-500"
                : "border-l-emerald-500"
            }
            title={`${r.branchName} · ${r.expectedCount} máy`}
            subtitle={r.code}
            right={
              r.missing > 0 ? (
                <>
                  <span className="text-sm font-bold text-red-600">
                    thiếu {r.missing}
                  </span>
                  <p className="text-[10px] text-red-700">{formatVND(r.tienThieu)}</p>
                </>
              ) : r.status === "COMPLETED" ? (
                <span className="text-sm font-bold text-emerald-700">đủ ✓</span>
              ) : null
            }
            badges={
              <>
                {badge(r)}
                <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px]">
                  khớp {r.found}/{r.expectedCount}
                </span>
                {r.extra > 0 && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    thừa {r.extra}
                  </span>
                )}
              </>
            }
            meta={
              <>
                {r.staffName} · {formatDateTime(r.startedAt)}
              </>
            }
          />
        ))}
      </MobileList>

      {/* 💻 Bảng */}
      <Card className="hidden overflow-hidden md:block">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Mã phiếu</th>
                <th className="px-4 py-3 font-medium">Chi nhánh</th>
                <th className="px-4 py-3 text-right font-medium">Hệ thống</th>
                <th className="px-4 py-3 text-right font-medium">Khớp</th>
                <th className="px-4 py-3 text-right font-medium">Thiếu</th>
                <th className="px-4 py-3 text-right font-medium">Thừa</th>
                <th className="px-4 py-3 font-medium">Trạng thái</th>
                <th className="px-4 py-3 font-medium">Thời gian</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                    Chưa có đợt kiểm kho nào
                  </td>
                </tr>
              )}
              {rows.map((r: any) => (
                <tr key={r.id} className={cn("border-t hover:bg-secondary/30", r.missing > 0 && "bg-red-50/50")}>
                  <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                  <td className="px-4 py-3">{r.branchName}</td>
                  <td className="px-4 py-3 text-right tabular">{r.expectedCount}</td>
                  <td className="px-4 py-3 text-right font-semibold tabular text-emerald-700">
                    {r.found}
                  </td>
                  <td className="px-4 py-3 text-right tabular">
                    {r.missing > 0 ? (
                      <>
                        <b className="text-red-600">{r.missing}</b>
                        <p className="text-[10px] text-red-700">{formatVND(r.tienThieu)}</p>
                      </>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3 text-right tabular">
                    {r.extra > 0 ? <b className="text-amber-700">{r.extra}</b> : "—"}
                  </td>
                  <td className="px-4 py-3">{badge(r)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatDateTime(r.startedAt)}
                    <br />
                    {r.staffName}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/kiem-kho/${r.id}`} className="text-sm font-medium text-primary hover:underline">
                      {r.status === "OPEN" ? "Tiếp tục quét" : "Chi tiết"}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {canCount && <Fab href="/kiem-kho/new" label="Mở phiếu kiểm" />}
      <div className="h-24 md:hidden" />
    </div>
  )
}
