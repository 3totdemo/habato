import Link from "next/link"
import { getProductsList, getCategories } from "@/actions/product"
import { getCurrentBranch, getMyBranches } from "@/actions/branch"
import { ProductsClient } from "./products-client"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn, formatVND } from "@/lib/utils"
import { Package, Plus, PackageX, Boxes, Wallet } from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * TRANG HÀNG HOÁ — /products
 *
 * ⚠️ BẢN CŨ HIỂN THỊ DỮ LIỆU GIẢ.
 *    Nó có mảng DEMO_PRODUCTS viết cứng 5 sản phẩm (iPhone 15 Pro Max, Galaxy
 *    S24...) với tồn kho 8 / 12 / 5 — TOÀN BỘ LÀ SỐ BỊA. Trang chưa từng đọc
 *    database. Ô tìm kiếm không tìm được gì. Nút "Chi tiết" trỏ tới /products/p1
 *    → trang không tồn tại.
 *
 *    Trong file cũ có dòng: // DEMO data - production sẽ dùng: db.product...
 *    Lời hứa bị bỏ quên suốt từ đó.
 *
 * BẢN NÀY:
 *   • Đọc THẬT từ database
 *   • Tồn kho THẬT: máy IMEI đếm từng chiếc IN_STOCK, phụ kiện cộng BranchStock
 *   • Mặc định sắp xếp: HÀNG MỚI NHẬP LÊN ĐẦU
 *   • Lọc: đang KD · ngừng KD · HẾT HÀNG
 *   • Ngừng kinh doanh (không xoá — xoá thì vỡ hoá đơn cũ)
 *   • Nhắc sản phẩm còn THIẾU THÔNG TIN
 */

type SP = {
  q?: string
  cat?: string
  filter?: string
  sort?: string
  page?: string
  /** 🆕 id chi nhánh, hoặc "all" để gộp cả hệ thống */
  branch?: string
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: SP
}) {
  // 🆕 Mặc định xem tồn của CHI NHÁNH ĐANG ĐỨNG — khớp với POS và Kho.
  //    Bản cũ luôn gộp mọi chi nhánh nên hai nơi báo hai con số khác nhau.
  const [branches, currentBranch] = await Promise.all([
    getMyBranches(),
    getCurrentBranch(),
  ])

  const param = searchParams.branch
  const selectedBranchId =
    param === "all"
      ? "all"
      : param && branches.some((b) => b.id === param)
      ? param
      : currentBranch?.id ?? "all"

  const [data, categories] = await Promise.all([
    getProductsList({
      q: searchParams.q,
      categoryId: searchParams.cat,
      filter: searchParams.filter,
      sort: searchParams.sort,
      page: parseInt(searchParams.page || "1") || 1,
      branchId: selectedBranchId === "all" ? undefined : selectedBranchId,
    }),
    getCategories(),
  ])

  const st = data.stats
  const viewingName =
    selectedBranchId === "all"
      ? "tất cả chi nhánh"
      : branches.find((b) => b.id === selectedBranchId)?.name ?? "chi nhánh này"

  return (
    <div className="p-4 md:p-6">
      {/* ===== HEADER ===== */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
            <Package className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Hàng hoá</h1>
            <p className="text-sm text-muted-foreground">
              Tồn kho đang xem:{" "}
              <span className="font-semibold text-foreground">{viewingName}</span>
            </p>
          </div>
        </div>

        {data.canEdit && (
          <Button asChild size="lg">
            <Link href="/products/new">
              <Plus className="mr-1 h-4 w-4" /> Thêm sản phẩm
            </Link>
          </Button>
        )}
      </div>

      {/* ===== 4 CHỈ SỐ — tính trên TOÀN BỘ danh mục ===== */}
      {st && (
        <div className="mb-5 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Card className="p-4">
            <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
              <Boxes className="h-3 w-3" /> Đang kinh doanh
            </p>
            <p className="mt-1 text-2xl font-bold tabular">
              {st.selling.toLocaleString("vi-VN")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              trên tổng {st.total.toLocaleString("vi-VN")} mã hàng
            </p>
          </Card>

          <Card
            className={cn("p-4", st.zero > 0 && "border-amber-300 bg-amber-50/60")}
          >
            <p
              className={cn(
                "flex items-center gap-1 text-xs uppercase",
                st.zero > 0 ? "text-amber-800" : "text-muted-foreground"
              )}
            >
              <PackageX className="h-3 w-3" /> Hết hàng
            </p>
            <p
              className={cn(
                "mt-1 text-2xl font-bold tabular",
                st.zero > 0 && "text-amber-800"
              )}
            >
              {st.zero.toLocaleString("vi-VN")}
            </p>
            <p className="mt-0.5 text-xs text-amber-700">
              {st.zero > 0 ? "Nhập thêm, hoặc ngừng KD" : "Không có mã nào hết"}
            </p>
          </Card>

          <Card className="p-4">
            <p className="text-xs uppercase text-muted-foreground">Ngừng kinh doanh</p>
            <p className="mt-1 text-2xl font-bold tabular text-muted-foreground">
              {st.stopped.toLocaleString("vi-VN")}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Ẩn khỏi màn bán hàng</p>
          </Card>

          {data.canEdit && (
            <Card className="p-4">
              <p className="flex items-center gap-1 text-xs uppercase text-muted-foreground">
                <Wallet className="h-3 w-3" /> Vốn nằm trong kho
              </p>
              <p className="mt-1 text-2xl font-bold tabular text-primary">
                {formatVND(st.stockValue)}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tiền đang chôn ở hàng tồn
              </p>
            </Card>
          )}
        </div>
      )}

      <ProductsClient
        branches={branches}
        selectedBranchId={selectedBranchId}
        rows={data.rows as any}
        categories={categories}
        canEdit={data.canEdit ?? false}
        total={data.total}
        page={data.page}
        totalPages={data.totalPages}
        stats={st}
        searchParams={searchParams}
      />
    </div>
  )
}