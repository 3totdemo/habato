import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getPurchasesList, getSuppliersForSelect } from "@/actions/purchase"
import { getCurrentBranch, getMyBranches } from "@/actions/branch"
import { db } from "@/lib/db"
import PurchaseClient from "./purchase-client"

export const dynamic = "force-dynamic"

/**
 * Trang Nhập hàng — /purchases
 * Quyền: OWNER · ADMIN · MANAGER · WAREHOUSE
 *
 * 🆕 LỌC THEO CHI NHÁNH (tránh nhìn lẫn phiếu 2 shop):
 *    - Mặc định hiện phiếu của SHOP ĐANG ĐỨNG (currentBranch).
 *    - ?branch=<id> → phiếu của 1 shop cụ thể.
 *    - ?branch=all  → tất cả chi nhánh.
 */
export default async function PurchasesPage({
  searchParams,
}: {
  searchParams?: {
    branch?: string
    from?: string
    to?: string
    sup?: string // 🆕 lọc theo nhà cung cấp
  }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const ALLOWED = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
  if (!ALLOWED.includes(role)) redirect("/")

  const canSeeDebt = ["OWNER", "ADMIN", "ACCOUNTING"].includes(role)

  const currentBranch = await getCurrentBranch()

  if (!currentBranch) {
    return (
      <div className="p-4 md:p-6">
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

  const branches = await getMyBranches()

  // 🆕 Chi nhánh đang xem: mặc định = shop đang đứng; "all" = tất cả; hoặc 1 CN cụ thể
  const param = searchParams?.branch
  const selectedBranchId =
    param === "all"
      ? "all"
      : param && branches.some((b) => b.id === param)
      ? param
      : currentBranch.id

  const [purchases, suppliers, products] = await Promise.all([
    getPurchasesList({
      branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
      from: searchParams?.from,
      to: searchParams?.to,
      supplierId: searchParams?.sup || undefined, // 🆕
    }),
    getSuppliersForSelect(),
    db.product.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        hasImei: true,
        idType: true,
        salePrice: true,
      },
    }),
  ])

  return (
    <PurchaseClient
      purchases={purchases}
      suppliers={suppliers}
      products={products}
      currentBranch={currentBranch}
      canSeeDebt={canSeeDebt}
      branches={branches}
      selectedBranchId={selectedBranchId}
      selectedSupplierId={searchParams?.sup ?? ""}
    />
  )
}