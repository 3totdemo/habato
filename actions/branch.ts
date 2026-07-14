"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"

const BRANCH_COOKIE = "selected_branch"

/**
 * Lấy danh sách chi nhánh mà user hiện tại được phép làm việc
 * - OWNER/ADMIN: tất cả chi nhánh
 * - Còn lại: chỉ CN được gán trong UserBranch
 */
export async function getMyBranches() {
  const session = await auth()
  const user = session?.user as any
  if (!user) return []

  // OWNER và ADMIN thấy mọi chi nhánh
  if (user.role === "OWNER" || user.role === "ADMIN") {
    return await db.branch.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, address: true },
    })
  }

  // Các vai khác: chỉ CN được gán
  const userBranches = await db.userBranch.findMany({
    where: { userId: user.id },
    include: {
      branch: { select: { id: true, name: true, address: true } },
    },
  })
  return userBranches.map((ub) => ub.branch)
}
/* ==========================================================================
 * 🔒 TẦNG GÁC CỔNG DỮ LIỆU (ABAC)
 * Middleware chỉ chặn ROUTE theo vai. Nó KHÔNG chặn được MANAGER Shop 1
 * đọc dữ liệu Shop 2. Hai hàm dưới là chốt chặn ở tầng dữ liệu.
 * ========================================================================== */

/**
 * Trả về danh sách branchId mà user được phép truy cập.
 *   null  = xem tất cả (OWNER / ADMIN)
 *   []    = không được xem gì
 *   [...] = chỉ các CN trong mảng
 */
export async function getScopedBranchIds() {
  const session = await auth()
  const user = session?.user as any
  if (!user) return []

  if (user.role === "OWNER" || user.role === "ADMIN") return null

  const ubs = await db.userBranch.findMany({
    where: { userId: user.id },
    select: { branchId: true },
  })
  return ubs.map((u) => u.branchId)
}

/**
 * Hỏi: user có được thao tác trên chi nhánh này không?
 */
export async function canAccessBranch(branchId: string) {
  const ids = await getScopedBranchIds()
  if (ids === null) return true
  return ids.includes(branchId)
}

/**
 * Lấy chi nhánh đang được chọn (từ cookie)
 * - Nếu chưa chọn → lấy CN đầu tiên user được phép
 * - Nếu CN trong cookie không hợp lệ → cũng lấy CN đầu tiên
 */
export async function getCurrentBranch() {
  const branches = await getMyBranches()
  if (branches.length === 0) return null

  const cookieStore = cookies()
  const savedId = cookieStore.get(BRANCH_COOKIE)?.value

  // Kiểm tra CN trong cookie có hợp lệ không
  const found = branches.find((b) => b.id === savedId)
  return found || branches[0]
}

/**
 * Đổi chi nhánh đang làm việc
 * - Kiểm tra user có quyền vào CN đó không
 */
export async function switchBranch(branchId: string) {
  const branches = await getMyBranches()
  const allowed = branches.some((b) => b.id === branchId)

  if (!allowed) {
    return { error: "Bạn không có quyền làm việc tại chi nhánh này" }
  }

  cookies().set(BRANCH_COOKIE, branchId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 30, // 30 ngày
    httpOnly: false,
    sameSite: "lax",
  })

  // Refresh mọi trang liên quan
  revalidatePath("/", "layout")
  return { success: true }
}