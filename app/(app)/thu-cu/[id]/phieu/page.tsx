import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { db } from "@/lib/db"
import { TradeInReceipt80mm } from "@/components/shared/trade-in-receipt-80mm"
import { PrintButton } from "@/app/(app)/warranty/[id]/print/print-button"
import { ArrowLeft } from "lucide-react"

export const dynamic = "force-dynamic"

export default async function TradeInReceiptPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const t = await db.tradeIn.findUnique({
    where: { id: params.id },
    include: {
      customer: { select: { name: true, phone: true } },
      staff: { select: { name: true } },
      branch: { select: { name: true, address: true, phone: true } },
    },
  })
  if (!t) return notFound()

  return (
    <div className="min-h-screen bg-secondary/30 p-4">
      <div className="mx-auto max-w-md space-y-3">
        <div className="flex items-center justify-between print:hidden">
          <Link href="/thu-cu" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
            <ArrowLeft className="h-4 w-4" /> Về danh sách thu cũ
          </Link>
          <PrintButton />
        </div>
        <div className="rounded-lg bg-white shadow print:shadow-none">
          <TradeInReceipt80mm
            t={{
              code: t.code,
              createdAt: t.createdAt,
              deviceName: t.deviceName,
              imei: t.imei,
              condition: t.condition,
              quotedPrice: t.quotedPrice,
              payMethod: t.payMethod,
              customerIdCard: t.customerIdCard,
              note: t.note,
            }}
            customer={t.customer}
            branch={t.branch}
            staff={t.staff}
          />
        </div>
      </div>
    </div>
  )
}
