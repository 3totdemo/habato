// components/shared/customer-debt-banner.tsx
//
// Banner cảnh báo KHÁCH NỢ MÌNH — hiện trên Dashboard.
// Dữ liệu lấy từ getCustomerDebtAlerts() (actions/debt.ts) — đã lọc bỏ FINANCE.
// Không có nợ nào tới hạn → không render gì.

import Link from "next/link"
import { getCustomerDebtAlerts } from "@/actions/debt"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { formatVND } from "@/lib/utils"
import { AlertTriangle, Clock, ArrowRight } from "lucide-react"

export default async function CustomerDebtBanner() {
  const alerts = await getCustomerDebtAlerts()
  if (!alerts.length) return null

  const overdue = alerts.filter((a) => a.level === "OVERDUE")
  const dueSoon = alerts.filter((a) => a.level === "DUE_SOON")

  const overdueAmount = overdue.reduce((s, a) => s + a.debt, 0)
  const dueSoonAmount = dueSoon.reduce((s, a) => s + a.debt, 0)

  const worst = overdue[0] // đơn quá hạn lâu nhất (đã sort theo dueDate asc)

  return (
    <Card
      className={
        overdue.length > 0
          ? "mb-5 border-2 border-red-500 bg-red-50 p-4"
          : "mb-5 border-amber-300 bg-amber-50 p-4"
      }
    >
      <div className="flex items-start gap-3">
        {overdue.length > 0 ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
        ) : (
          <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        )}

        <div className="flex-1">
          {overdue.length > 0 ? (
            <>
              <p className="font-bold text-red-800">
                ⛔ KHÁCH NỢ QUÁ HẠN: {formatVND(overdueAmount)} · {overdue.length} đơn
              </p>
              <p className="mt-0.5 text-sm text-red-700">
                Tiền này đang ở ngoài đường — không ai nhắc hộ anh. Gọi giục ngay, nợ
                càng lâu càng khó đòi.
              </p>
              {worst && (
                <p className="mt-1 text-xs text-red-600">
                  Nặng nhất: <b>{worst.customerName}</b> {worst.customerPhone} ·{" "}
                  {formatVND(worst.debt)} · quá hạn {Math.abs(worst.daysLeft)} ngày ·{" "}
                  {worst.code}
                </p>
              )}
              {dueSoon.length > 0 && (
                <p className="mt-1 text-xs text-red-600">
                  Ngoài ra {dueSoon.length} đơn sắp tới hạn ({formatVND(dueSoonAmount)}).
                </p>
              )}
            </>
          ) : (
            <>
              <p className="font-bold text-amber-900">
                ⏰ SẮP TỚI HẠN THU: {formatVND(dueSoonAmount)} · {dueSoon.length} đơn
              </p>
              <p className="mt-0.5 text-sm text-amber-800">
                Gọi TRƯỚC khi quá hạn — nhắc sớm thu dễ hơn đòi muộn.
              </p>
            </>
          )}
        </div>

        <Button
          asChild
          size="sm"
          variant={overdue.length > 0 ? "destructive" : "outline"}
        >
          <Link href={overdue.length > 0 ? "/debts?filter=overdue" : "/debts?filter=duesoon"}>
            Xem sổ nợ <ArrowRight className="ml-1 h-3 w-3" />
          </Link>
        </Button>
      </div>
    </Card>
  )
}