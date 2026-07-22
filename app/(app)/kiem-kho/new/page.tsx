import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { NewStocktakeForm } from "./new-stocktake-form"

export const dynamic = "force-dynamic"
const ROLES = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]

export default async function NewStocktakePage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  if (!ROLES.includes((session.user as any).role as string)) redirect("/")

  const [branches, current] = await Promise.all([getMyBranches(), getCurrentBranch()])
  if (!current) {
    return (
      <div className="p-4 md:p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Chưa được gán chi nhánh</p>
        </div>
      </div>
    )
  }
  return <NewStocktakeForm branches={branches} currentBranchId={current.id} />
}
