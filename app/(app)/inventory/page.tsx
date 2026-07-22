import { auth } from "@/auth"
import { redirect } from "next/navigation"
import {
  getInventoryByBranch,
  getSlowMovingUnits,
} from "@/actions/inventory"
import { getMyBranches } from "@/actions/branch"
import InventoryClient from "./inventory-client"

/**
 * Trang Kho — /inventory
 * - Server Component: chỉ lấy dữ liệu + kiểm tra quyền
 * - Lấy TOÀN BỘ tồn kho (không lọc CN) → client tự lọc theo CN đang chọn
 *   (nhanh hơn, không phải reload trang khi đổi chi nhánh)
 * - Ẩn giá vốn với SALES / WAREHOUSE / CSKH (chống rò rỉ margin)
 */
export default async function InventoryPage() {
  const session = await auth()
  if (!session?.user) redirect("/login")

  const role = (session.user as any).role as string
  const ALLOWED = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"]
  if (!ALLOWED.includes(role)) redirect("/")

  // Ai được xem giá vốn / giá trị tồn kho
  const canSeeCost = ["OWNER", "ADMIN", "MANAGER", "ACCOUNTING"].includes(role)
  // Ai được điều chuyển kho
  const canTransfer = ["OWNER", "ADMIN", "MANAGER", "WAREHOUSE"].includes(role)
  // 🆕 Huỷ máy nhập nhầm — xoá hẳn dòng máy, nên chặt hơn chuyển kho
  const canVoid = ["OWNER", "ADMIN", "MANAGER"].includes(role)

  const [inventory, branches, slowMoving] = await Promise.all([
    getInventoryByBranch(),      // không truyền branchId = lấy tất cả CN
    getMyBranches(),
    getSlowMovingUnits(90),      // máy tồn > 90 ngày
  ])

  return (
    <InventoryClient
      inventory={inventory}
      branches={branches}
      slowMoving={slowMoving}
      canSeeCost={canSeeCost}
      canTransfer={canTransfer}
      canVoid={canVoid}
    />
  )
}