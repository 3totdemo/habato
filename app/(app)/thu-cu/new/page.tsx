import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { db } from "@/lib/db"
import { NewTradeInForm } from "./new-trade-in-form"

export const dynamic = "force-dynamic"

const ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES"]

export default async function NewTradeInPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!ROLES.includes((session.user as any).role as string)) redirect("/")

  const [branches, currentBranch, products] = await Promise.all([
    getMyBranches(),
    getCurrentBranch(),
    // Máy cũ chỉ xếp vào model CÓ IMEI — phụ kiện không thu cũ
    db.product.findMany({
      where: { active: true, hasImei: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, sku: true },
    }),
  ])
  if (!currentBranch) {
    return (
      <div className="p-4 md:p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Chưa được gán chi nhánh</p>
        </div>
      </div>
    )
  }

  return (
    <NewTradeInForm
      branches={branches}
      currentBranchId={currentBranch.id}
      products={products}
    />
  )
}
