import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getMyBranches, getCurrentBranch } from "@/actions/branch"
import { NewReservationForm } from "./new-reservation-form"

export const dynamic = "force-dynamic"

export default async function NewReservationPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")
  const role = (session.user as any).role as string
  if (!["OWNER", "ADMIN", "MANAGER", "SALES", "CSKH"].includes(role)) redirect("/")

  const [branches, currentBranch] = await Promise.all([
    getMyBranches(),
    getCurrentBranch(),
  ])
  if (!currentBranch) {
    return (
      <div className="p-4 md:p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Chưa được gán chi nhánh</p>
          <p className="mt-1 text-sm">Liên hệ chủ shop để được gán chi nhánh.</p>
        </div>
      </div>
    )
  }

  return (
    <NewReservationForm branches={branches} currentBranchId={currentBranch.id} />
  )
}
