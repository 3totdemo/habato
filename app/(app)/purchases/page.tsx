import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getPurchasesList, getSuppliersForSelect } from "@/actions/purchase"
import { getCurrentBranch } from "@/actions/branch"
import { getCategories } from "@/actions/product"
import { db } from "@/lib/db"
import PurchaseClient from "./purchase-client"

export const dynamic = "force-dynamic"

/**
 * Trang Nhập hàng — /purchases
 * Quyền: OWNER · ADMIN · MANAGER · WAREHOUSE
 *
 * ⚠️ Đây là trang nhập hàng CHÍNH THỨC (thay trang /inventory/import cũ).
 *    Chỉ nhập qua đây thì công nợ NCC mới được ghi.
 */
export default async function PurchasesPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const ALLOWED = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
  if (!ALLOWED.includes(role)) redirect("/")

  const canSeeDebt = ["OWNER", "ADMIN", "ACCOUNTING"].includes(role)

  const [purchases, suppliers, currentBranch, products] = await Promise.all([
    getPurchasesList(),
    getSuppliersForSelect(),
    getCurrentBranch(),
    db.product.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        hasImei: true,
        salePrice: true,
      },
    }),
  ])

  if (!currentBranch) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">Chưa được gán chi nhánh</p>
          <p className="mt-1 text-sm">
            Tài khoản của bạn chưa được gán chi nhánh nào. Liên hệ chủ shop để
            được gán trong Cài đặt → Nhân viên.
          </p>
        </div>
      </div>
    )
  }

  return (
    <PurchaseClient
      purchases={purchases}
      suppliers={suppliers}
      products={products}
      currentBranch={currentBranch}
      canSeeDebt={canSeeDebt}
    />
  )
}