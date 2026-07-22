import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { BillReceipt80mm } from "@/components/shared/bill-receipt-80mm"
import { PrintButton } from "@/app/(app)/warranty/[id]/print/print-button"
import { ArrowLeft } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * PHIẾU THU HỘ — bằng chứng cho khách giữ.
 *
 * Đây là thứ chống thất thoát mạnh nhất: khách cầm phiếu về, nhân viên biết
 * có phiếu thì không dám giữ tiền riêng. Phiếu ghi rõ số hợp đồng và tên
 * người thu — cần đối chiếu là có ngay.
 */
export default async function BillReceiptPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const r = await db.billCollection.findUnique({
    where: { id: params.id },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true, address: true, phone: true } },
    },
  })
  if (!r) return notFound()

  return (
    <div className="min-h-screen bg-secondary/30 p-4">
      <div className="mx-auto max-w-md space-y-3">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href="/thu-ho"
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Về danh sách thu hộ
          </Link>
          <PrintButton />
        </div>

        <div className="rounded-lg bg-white shadow print:shadow-none">
          <BillReceipt80mm
            bill={{
              code: r.code,
              collectedAt: r.collectedAt,
              financeCompany: r.financeCompany,
              contractNumber: r.contractNumber,
              amount: r.amount,
              method: r.method,
              note: r.note,
            }}
            customer={r.customer}
            branch={r.branch}
            staff={r.staff}
          />
        </div>
      </div>
    </div>
  )
}
