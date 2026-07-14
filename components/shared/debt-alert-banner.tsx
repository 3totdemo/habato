import Link from "next/link"
import { getDebtAlerts } from "@/actions/purchase"    
import { formatVND, formatDate } from "@/lib/utils"
import { AlertTriangle, Clock, ArrowRight } from "lucide-react"

/**
 * BANNER CẢNH BÁO CÔNG NỢ NCC
 *
 * - Hiện ở MỌI trang (đặt trong layout)
 * - CHỈ hiện với OWNER · ADMIN · ACCOUNTING (getDebtAlerts đã tự lọc quyền)
 * - CHỈ hiện khi CÓ nợ quá hạn hoặc sắp đến hạn (≤3 ngày)
 * - Không có nợ → không render gì, không chiếm chỗ
 */
export default async function DebtAlertBanner() {
  const alerts = await getDebtAlerts()

  if (!alerts || alerts.length === 0) return null

  const overdue = alerts.filter((a: any) => a.level === "OVERDUE")
  const dueSoon = alerts.filter((a: any) => a.level === "DUE_SOON")

  const overdueTotal = overdue.reduce((s: number, a: any) => s + a.debt, 0)
  const dueSoonTotal = dueSoon.reduce((s: number, a: any) => s + a.debt, 0)

  return (
    <div className="space-y-2 px-4 pt-4 md:px-6">
      {/* ===== NỢ QUÁ HẠN ===== */}
      {overdue.length > 0 && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-bold text-red-800">
              <AlertTriangle className="h-4 w-4" />
              CÔNG NỢ QUÁ HẠN — {formatVND(overdueTotal)} ({overdue.length}{" "}
              phiếu)
            </p>
            <Link
              href="/suppliers"
              className="flex items-center gap-1 text-sm font-semibold text-red-700 hover:underline"
            >
              Xử lý ngay <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-2 space-y-1">
            {overdue.slice(0, 3).map((a: any) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center gap-x-2 text-xs text-red-900"
              >
                <span className="font-mono font-semibold">{a.code}</span>
                <span>·</span>
                <span className="font-medium">{a.supplierName}</span>
                {a.supplierPhone && (
                  <>
                    <span>·</span>
                    <span>{a.supplierPhone}</span>
                  </>
                )}
                <span>·</span>
                <span className="font-bold">
                  quá hạn {Math.abs(a.daysLeft)} ngày
                </span>
                <span>·</span>
                <span className="font-bold">{formatVND(a.debt)}</span>
              </div>
            ))}
            {overdue.length > 3 && (
              <p className="text-xs text-red-700">
                … và {overdue.length - 3} phiếu quá hạn khác
              </p>
            )}
          </div>
        </div>
      )}

      {/* ===== SẮP ĐẾN HẠN (≤ 3 ngày) ===== */}
      {dueSoon.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 font-semibold text-amber-900">
              <Clock className="h-4 w-4" />
              Sắp đến hạn trả NCC — {formatVND(dueSoonTotal)} ({dueSoon.length}{" "}
              phiếu)
            </p>
            <Link
              href="/suppliers"
              className="flex items-center gap-1 text-sm font-semibold text-amber-800 hover:underline"
            >
              Xem <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-2 space-y-1">
            {dueSoon.slice(0, 3).map((a: any) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center gap-x-2 text-xs text-amber-900"
              >
                <span className="font-mono font-semibold">{a.code}</span>
                <span>·</span>
                <span className="font-medium">{a.supplierName}</span>
                <span>·</span>
                <span className="font-bold">
                  {a.daysLeft === 0
                    ? "đến hạn HÔM NAY"
                    : `còn ${a.daysLeft} ngày`}
                </span>
                <span>·</span>
                <span>hạn {formatDate(a.dueDate)}</span>
                <span>·</span>
                <span className="font-bold">{formatVND(a.debt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}