import { auth } from "@/auth"
import { redirect } from "next/navigation"
import {
  findUnitsForSupplierReturn,
  getSupplierReturnHistory,
} from "@/actions/supplier-return"
import SupplierReturnClient from "./supplier-return-client"

export const dynamic = "force-dynamic"

/**
 * TRẢ HÀNG VỀ NHÀ CUNG CẤP — /purchases/tra-hang
 *
 * Quyền: OWNER · ADMIN · MANAGER
 *   (KHÔNG cho WAREHOUSE: việc này GIẢM CÔNG NỢ = động thẳng vào tiền)
 *
 * ⚠️ Middleware chỉ khai luật cho tiền tố "/purchases" (OWNER·ADMIN·MANAGER·
 *    WAREHOUSE). Nên WAREHOUSE VÀO ĐƯỢC ĐƯỜNG DẪN NÀY.
 *    → Phải chặn ngay tại đây. Đừng tin mỗi middleware.
 */
export default async function SupplierReturnPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const ALLOWED = ["OWNER", "ADMIN", "MANAGER"]
  if (!ALLOWED.includes(role)) redirect("/purchases")

  const [res, history] = await Promise.all([
    findUnitsForSupplierReturn(),
    getSupplierReturnHistory(),
  ])

  return (
    <SupplierReturnClient
      initialUnits={res.units ?? []}
      history={history}
    />
  )
}
