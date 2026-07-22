"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { getScopedBranchIds } from "@/actions/branch"

/**
 * Ghi nhật ký hoạt động (audit log)
 * - Tự lấy user đang đăng nhập từ session
 * - Gọi ở mọi thao tác quan trọng: tạo đơn, sửa giá, thêm user, xoá hàng...
 * - Không throw lỗi nếu ghi log thất bại (tránh làm hỏng nghiệp vụ chính)
 */
export async function logAction(params: {
  action: string          // VD: "CREATE_ORDER", "EDIT_PRICE", "CREATE_USER"
  targetType?: string     // VD: "Order", "Product", "User"
  targetId?: string       // ID đối tượng bị tác động
  branchId?: string       // Chi nhánh liên quan
  detail?: string         // Mô tả dễ đọc, VD: "Bán iPhone 15, giảm giá 500.000đ"
}) {
  try {
    const session = await auth()
    const user = session?.user as any

    await db.auditLog.create({
      data: {
        userId: user?.id || null,
        userName: user?.name || "Hệ thống",
        userRole: user?.role || "SYSTEM",
        action: params.action,
        targetType: params.targetType || null,
        targetId: params.targetId || null,
        branchId: params.branchId || null,
        detail: params.detail || null,
      },
    })
  } catch (e) {
    // Ghi log thất bại KHÔNG được làm hỏng nghiệp vụ chính
    console.error("Lỗi ghi audit log:", e)
  }
}

/**
 * Lấy danh sách nhật ký (có lọc)
 */
/**
 * Lấy danh sách nhật ký (có lọc)
 * 🔒 ABAC: MANAGER/nhân viên chỉ xem được nhật ký của chi nhánh mình
 *          OWNER/ADMIN xem tất cả (kể cả log hệ thống không gắn chi nhánh)
 */
export async function getAuditLogs(params?: {
  action?: string
  userId?: string
  limit?: number
  from?: string
  to?: string
}) {
  const session = await auth()
  if (!session?.user) return []

  const scoped = await getScopedBranchIds()
  if (scoped !== null && scoped.length === 0) return []

  // scoped === null → OWNER/ADMIN, không lọc chi nhánh
  const branchFilter: any =
    scoped !== null ? { branchId: { in: scoped } } : {}

  const dateFilter: any =
    params?.from || params?.to
      ? {
          createdAt: {
            ...(params.from ? { gte: new Date(params.from + "T00:00:00") } : {}),
            ...(params.to ? { lte: new Date(params.to + "T23:59:59") } : {}),
          },
        }
      : {}

  const logs = await db.auditLog.findMany({
    where: {
      ...branchFilter,
      ...dateFilter,
      ...(params?.action ? { action: params.action } : {}),
      ...(params?.userId ? { userId: params.userId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: params?.limit || 200,
  })
  return logs
}