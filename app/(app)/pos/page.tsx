import { getCurrentBranch } from "@/actions/branch"
import { db } from "@/lib/db"
import { POSClient } from "./pos-client"
import { Card } from "@/components/ui/card"
import { AlertTriangle } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Trang POS - Server Component
 * Lấy chi nhánh đang chọn rồi truyền xuống POSClient
 */
export default async function POSPage() {
  const branch = await getCurrentBranch()

  // 🆕 Model có IMEI — để xếp máy cũ vào danh mục khi thu cũ đổi mới
  const products = await db.product.findMany({
    where: { active: true, hasImei: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, sku: true, hasImei: true },
  })

  // Chưa được gán chi nhánh nào → không bán được
  if (!branch) {
    return (
      <div className="p-4 md:p-6">
        <Card className="p-6 border-destructive/30 bg-destructive/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
            <div>
              <p className="font-semibold text-destructive">
                Chưa được gán chi nhánh
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Tài khoản của bạn chưa được gán vào chi nhánh nào nên không thể
                bán hàng. Liên hệ chủ shop để được gán chi nhánh.
              </p>
            </div>
          </div>
        </Card>
      </div>
    )
  }

  return <POSClient branchId={branch.id} products={products} />
}