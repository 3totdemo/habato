import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getSupplierDebts, getPurchasesList } from "@/actions/purchase"
import SupplierClient from "./supplier-client"

export const dynamic = "force-dynamic"

/**
 * Trang Công nợ Nhà cung cấp — /suppliers
 * Quyền: OWNER · ADMIN · ACCOUNTING (tiền ra → chặt)
 */
export default async function SuppliersPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  // 🆕 Điều chỉnh công nợ = chỉnh tiền → chỉ Chủ shop / Quản trị / Kế toán
  const canAdjust = ["OWNER", "ADMIN", "ACCOUNTING"].includes(role)
  const ALLOWED = ["OWNER", "ADMIN", "ACCOUNTING"]
  if (!ALLOWED.includes(role)) redirect("/")

  const [debtData, purchases] = await Promise.all([
    getSupplierDebts(),
    getPurchasesList(),
  ])

  return (
    <SupplierClient
      suppliers={(debtData as any).suppliers || []}
      summary={(debtData as any).summary || null}
      purchases={purchases}
          canAdjust={canAdjust}
/>
  )
}