import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getReturnsList } from "@/actions/return"
import { getCurrentBranch, getMyBranches } from "@/actions/branch"
import ReturnClient from "./return-client"

export const dynamic = "force-dynamic"

/**
 * Trang Trả hàng & Đổi máy — /returns
 * Quyền: OWNER · ADMIN · MANAGER · SALES
 */
export default async function ReturnsPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const ALLOWED = ["OWNER", "ADMIN", "MANAGER", "SALES"]
  if (!ALLOWED.includes(role)) redirect("/")

  const [returns, currentBranch, branches] = await Promise.all([
    getReturnsList(),
    getCurrentBranch(),
    getMyBranches(),
  ])

  if (!currentBranch) {
    return (
      <div className="p-4 md:p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Chưa được gán chi nhánh</p>
          <p className="mt-1 text-sm">
            Tài khoản của bạn chưa được gán chi nhánh nào. Liên hệ chủ shop để
            được gán trong mục Cài đặt → Nhân viên.
          </p>
        </div>
      </div>
    )
  }

  return (
    <ReturnClient
      returns={returns}
      currentBranch={currentBranch}
      branchCount={branches.length}
    />
  )
}