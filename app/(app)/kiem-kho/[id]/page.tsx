import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { getStocktakeDetail } from "@/actions/stocktake"
import { Card } from "@/components/ui/card"
import { ScanClient } from "./scan-client"
import { formatVND, formatDateTime, cn } from "@/lib/utils"
import { ArrowLeft, ClipboardCheck, AlertTriangle } from "lucide-react"

export const dynamic = "force-dynamic"

const ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE", "ACCOUNTING"]

export default async function StocktakeDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!ROLES.includes((session.user as any).role as string)) redirect("/")

  const st = await getStocktakeDetail(params.id)
  if (!st) return notFound()

  const dangMo = st.status === "OPEN"

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/kiem-kho" className="grid h-9 w-9 place-items-center rounded-full hover:bg-secondary">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <ClipboardCheck className="h-5 w-5 text-primary" />
        <h1 className="font-mono text-lg font-bold">{st.code}</h1>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-xs font-bold",
            dangMo
              ? "border-amber-400 bg-amber-100 text-amber-900"
              : st.status === "COMPLETED"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-gray-400 bg-gray-200 text-gray-700"
          )}
        >
          {dangMo ? "Đang kiểm" : st.status === "COMPLETED" ? "Đã chốt" : "Đã huỷ"}
        </span>
      </div>

      <p className="text-sm text-muted-foreground">
        {st.branchName} · NV {st.staffName} · mở {formatDateTime(st.startedAt)}
        {st.completedAt && ` · chốt ${formatDateTime(st.completedAt)}`}
      </p>

      {dangMo ? (
        <ScanClient
          id={st.id}
          code={st.code}
          branchName={st.branchName}
          expectedCount={st.expectedCount}
          initialFound={st.found}
          initialMissing={st.missing}
          initialExtra={st.extra}
        />
      ) : (
        <>
          {/* Kết quả sau khi chốt */}
          <div className="grid grid-cols-3 gap-2">
            <Card className="border-emerald-300 bg-emerald-50 p-3 text-center">
              <p className="text-[11px] uppercase text-emerald-800">Khớp</p>
              <p className="text-2xl font-bold text-emerald-700">{st.found.length}</p>
            </Card>
            <Card className={cn("p-3 text-center", st.missing.length > 0 && "border-red-400 bg-red-50")}>
              <p className="text-[11px] uppercase text-muted-foreground">Thiếu</p>
              <p className={cn("text-2xl font-bold", st.missing.length > 0 && "text-red-600")}>
                {st.missing.length}
              </p>
            </Card>
            <Card className={cn("p-3 text-center", st.extra.length > 0 && "border-amber-400 bg-amber-50")}>
              <p className="text-[11px] uppercase text-muted-foreground">Thừa</p>
              <p className={cn("text-2xl font-bold", st.extra.length > 0 && "text-amber-700")}>
                {st.extra.length}
              </p>
            </Card>
          </div>

          {st.missing.length > 0 && (
            <Card className="border-red-300 p-4">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-bold text-red-800">
                <AlertTriangle className="h-4 w-4" />
                {st.missing.length} máy KHÔNG tìm thấy · {formatVND(st.tienThieu)}
              </p>
              <p className="mb-3 text-[11px] text-red-700">
                Kho <b>chưa bị sửa</b>. Kiểm lại thực tế trước khi kết luận mất —
                có thể máy đang ở quầy, đang cho khách xem, hoặc quét sót.
              </p>
              <div className="space-y-1.5">
                {st.missing.map((m: any) => (
                  <div key={m.id} className="rounded-md border border-red-200 bg-red-50/50 p-2.5">
                    <p className="text-sm font-medium">{m.deviceName ?? "—"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{m.imei}</p>
                    <p className="text-[11px] font-semibold text-red-700">
                      Giá vốn {formatVND(m.costPrice)}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {st.extra.length > 0 && (
            <Card className="border-amber-300 p-4">
              <p className="mb-2 text-sm font-bold text-amber-900">
                {st.extra.length} máy lạ — quét thấy nhưng hệ thống không ghi ở kho này
              </p>
              <div className="space-y-1.5">
                {st.extra.map((e: any) => (
                  <div key={e.id} className="rounded-md border border-amber-200 bg-amber-50/50 p-2.5">
                    <p className="text-sm font-medium">{e.deviceName ?? "Không rõ máy gì"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{e.imei}</p>
                    {e.note && <p className="text-[11px] text-amber-800">{e.note}</p>}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {st.found.length > 0 && (
            <details className="rounded-lg border bg-card">
              <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium">
                Xem {st.found.length} máy đã khớp
              </summary>
              <div className="max-h-80 space-y-1 overflow-y-auto border-t p-3">
                {st.found.map((f: any) => (
                  <div key={f.id} className="rounded-md border p-2 text-xs">
                    <p className="font-medium">{f.deviceName ?? "—"}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{f.imei}</p>
                  </div>
                ))}
              </div>
            </details>
          )}
        </>
      )}
      <div className="h-8" />
    </div>
  )
}
