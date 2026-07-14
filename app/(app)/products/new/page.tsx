import Link from "next/link"
import { db } from "@/lib/db"
import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Package } from "lucide-react"
import { NewProductForm } from "./new-product-form"

export const dynamic = "force-dynamic"

/**
 * Trang thêm sản phẩm mới
 * Chỉ OWNER truy cập - CASHIER bị redirect
 * Load sẵn Categories + Suppliers + Branches cho dropdown
 */
export default async function NewProductPage() {
  const session = await auth()
  if (!session?.user || session.user.role !== "OWNER") {
    redirect("/products")
  }

  // Load dữ liệu tuần tự để tránh timeout serverless pool
  const categories = await db.category.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
  const suppliers = await db.supplier.findMany({
    where: { active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
  const branches = await db.branch.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <Button asChild variant="ghost" size="icon">
          <Link href="/products">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex items-center gap-3 flex-1">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Package className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Thêm sản phẩm mới</h1>
            <p className="text-sm text-muted-foreground">
              Tạo model sản phẩm + nhập lô đầu tiên vào kho
            </p>
          </div>
        </div>
      </div>

      <Card className="p-6">
        <NewProductForm
          categories={categories}
          suppliers={suppliers}
          branches={branches}
        />
      </Card>
    </div>
  )
}