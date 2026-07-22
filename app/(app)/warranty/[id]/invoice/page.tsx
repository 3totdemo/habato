import { db } from "@/lib/db"
import { notFound } from "next/navigation"
import Link from "next/link"
import { RepairInvoice80mm } from "@/components/shared/repair-invoice-80mm"
import { PrintButton } from "../print/print-button"
import { ArrowLeft } from "lucide-react"
import { SHOP } from "@/lib/shop-config"

export const dynamic = "force-dynamic"

/**
 * TRANG IN HOÁ ĐƠN SỬA CHỮA — /warranty/[id]/invoice
 * Chỉ mở được sau khi phiếu ĐÃ THU TIỀN (có paidOrderId).
 */
export default async function RepairInvoicePage({
  params,
}: {
  params: { id: string }
}) {
  const w: any = await db.warranty.findUnique({
    where: { id: params.id },
    include: {
      unit: { include: { product: { select: { name: true } }, branch: true } },
      customer: true,
      staff: true,
    },
  })
  if (!w) return notFound()

  if (!w.paidOrderId) {
    return (
      <div className="mx-auto max-w-md p-6">
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Phiếu này chưa thu tiền</p>
          <p className="mt-1">
            Hãy bấm <b>Thu tiền &amp; In hoá đơn</b> ở trang chi tiết phiếu trước.
          </p>
        </div>
        <Link
          href={`/warranty/${params.id}`}
          className="mt-3 inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Quay lại phiếu
        </Link>
      </div>
    )
  }

  const order: any = await db.order.findUnique({
    where: { id: w.paidOrderId },
    include: {
      staff: { select: { name: true } },
      // 🆕 lấy số dư điểm SAU giao dịch để in lên hoá đơn
      customer: { select: { points: true } as any },
    },
  })
  if (!order) return notFound()

  let branch: any = w.unit?.branch ?? null
  if (!branch) branch = await db.branch.findUnique({ where: { id: order.branchId } })

  return (
    <div className="min-h-screen bg-secondary/30 p-4">
      <div className="mx-auto max-w-md space-y-3">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href={`/warranty/${params.id}`}
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Quay lại phiếu
          </Link>
          <PrintButton />
        </div>

        <div className="rounded-lg bg-white shadow print:shadow-none">
          <RepairInvoice80mm
            invoice={{
              orderCode: order.code,
              warrantyCode: w.code,
              paidAt: order.createdAt,
              total: order.total,
              paidAmount: order.paidAmount,
              method: order.paymentMethod,
              postWarranty: w.postWarranty ?? null,
              solution: w.solution ?? null,
              issue: w.issue,
              deviceLabel:
                w.unit?.product?.name ?? w.deviceName ?? "Máy khách mang tới",
              imei: w.unit?.imei ?? w.externalImei ?? null,
              pointsEarned: order.pointsEarned ?? 0, // 🆕
              pointsBalance: (order.customer as any)?.points ?? 0, // 🆕
            }}
            customer={
              w.customer
                ? { name: w.customer.name ?? "Khách lẻ", phone: w.customer.phone }
                : null
            }
            branch={{
              name: branch?.name ?? SHOP.name,
              address: branch?.address ?? null,
              phone: branch?.phone ?? null,
            }}
            staff={{ name: order.staff?.name ?? "—" }}
          />
        </div>
      </div>
    </div>
  )
}
