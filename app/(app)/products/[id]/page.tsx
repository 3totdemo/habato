import { notFound } from "next/navigation"
import {
  getProductDetail,
  getCategories,
  getSuppliers,
} from "@/actions/product"
import { ProductDetailClient } from "./product-detail-client"

export const dynamic = "force-dynamic"

/**
 * CHI TIẾT SẢN PHẨM — /products/[id]
 *
 * ⚠️ TRANG NÀY TRƯỚC ĐÂY KHÔNG TỒN TẠI.
 *    Trang Hàng hoá cũ có nút "Chi tiết" trỏ tới /products/p1 — bấm vào là 404.
 *    Đây chính là chỗ anh ghi: "chưa có bổ sung thêm hay xem lại".
 *
 * Trang này làm 2 việc:
 *   1. XEM LẠI — từng chiếc máy còn trong kho: IMEI · tình trạng · giá vốn
 *      · lãi dự kiến · số ngày nằm kho
 *   2. BỔ SUNG — sửa thông tin còn thiếu (mô tả, giá thị trường, NCC, ảnh)
 */
export default async function ProductDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const [data, categories, suppliers] = await Promise.all([
    getProductDetail(params.id),
    getCategories(),
    getSuppliers(),
  ])

  if (!data) notFound()

  return (
    <ProductDetailClient
      data={data as any}
      categories={categories}
      suppliers={suppliers as any}
    />
  )
}