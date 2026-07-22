import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { CollectBillForm } from "./collect-bill-form"

export const dynamic = "force-dynamic"

const ROLES = ["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH", "ACCOUNTING"]

export default async function NewBillPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!ROLES.includes((session.user as any).role as string)) redirect("/")

  const [branches, currentBranch] = await Promise.all([
    getMyBranches(),
    getCurrentBranch(),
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

  return <CollectBillForm branches={branches} currentBranchId={currentBranch.id} />
}
