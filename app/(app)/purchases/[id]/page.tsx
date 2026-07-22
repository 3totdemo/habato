import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { getPurchaseDetail, getSuppliersForSelect } from "@/actions/purchase"
import { PurchaseDetailClient } from "./purchase-detail-client"

export const dynamic = "force-dynamic"

/**
 * CHI TIẾT PHIẾU NHẬP — /purchases/[id]
 *
 * ⚠️ TRANG NÀY TRƯỚC ĐÂY KHÔNG TỒN TẠI.
 *    Màn Nhập hàng chỉ liệt kê phiếu. Mã phiếu NK-... là CHỮ CHẾT.
 *    Không xem được hôm đó nhập máy gì, giá bao nhiêu.
 *    Nhập sai thì không sửa được, không xoá được — sai là chịu.
 *
 *    Hàm getPurchaseDetail() đã có sẵn từ lâu nhưng chưa trang nào gọi tới.
 *
 * QUYỀN SỬA/XOÁ: OWNER · ADMIN · MANAGER
 *    (KHÔNG cho WAREHOUSE — sửa giá vốn = đổi công nợ = động vào tiền.
 *     Middleware khai /purchases cho cả WAREHOUSE nên phải chặn ở đây.)
 */
export default async function PurchaseDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const canEdit = ["OWNER", "ADMIN", "MANAGER"].includes(role)

  const [po, suppliers] = await Promise.all([
    getPurchaseDetail(params.id),
    getSuppliersForSelect(),
  ])

  if (!po) notFound()

  return (
    <PurchaseDetailClient
      po={po as any}
      suppliers={suppliers as any}
      canEdit={canEdit}
    />
  )
}