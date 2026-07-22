"use server"

import { db } from "@/lib/db"
import { auth } from "@/auth"
import bcrypt from "bcryptjs"
import { revalidatePath } from "next/cache"
import { logAction } from "@/actions/audit"

// Nhãn tiếng Việt cho vai trò (dùng trong log + hiển thị)
const ROLE_LABEL: Record<string, string> = {
  OWNER: "Chủ shop",
  ADMIN: "Quản trị tổng",
  MANAGER: "Quản lý CN",
  SALES: "Nhân viên bán",
  CSKH: "Chăm sóc KH",
  ACCOUNTING: "Kế toán",
  WAREHOUSE: "Nhân viên kho",
}

/**
 * Kiểm tra quyền: chỉ OWNER và ADMIN được quản lý nhân viên
 */
async function requireAdmin() {
  const session = await auth()
  const role = (session?.user as any)?.role
  if (!session?.user) return { error: "Chưa đăng nhập" }
  if (role !== "OWNER" && role !== "ADMIN") {
    return { error: "Chỉ Chủ shop và Quản trị tổng được quản lý nhân viên" }
  }
  return { ok: true, currentRole: role, currentId: (session.user as any).id }
}

/**
 * Danh sách nhân viên kèm chi nhánh được gán
 */
export async function getUsersList() {
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ danh sách nhân sự và vai trò.
  const _s = await auth()
  if (!_s?.user) return []

  const users = await db.user.findMany({
    include: {
      branches: {
        include: { branch: { select: { id: true, name: true } } },
      },
    },
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
  })

  return users.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role as string,
    roleLabel: ROLE_LABEL[u.role] || u.role,
    active: u.active,
    createdAt: u.createdAt,
    branches: u.branches.map((ub) => ({
      id: ub.branch.id,
      name: ub.branch.name,
    })),
  }))
}

/**
 * Danh sách chi nhánh (cho dropdown)
 */
export async function getBranchesList() {
  // 🔒 VÁ 21/07 — hàm export trong file 'use server' gọi được thẳng từ
  //    trình duyệt. Không chặn là lộ danh sách chi nhánh.
  const _s = await auth()
  if (!_s?.user) return []

  return await db.branch.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  })
}

/**
 * Tạo nhân viên mới
 */
export async function createUser(data: {
  email: string
  password: string
  name: string
  role: string
  branchIds: string[]
}) {
  const check = await requireAdmin()
  if (check.error) return { error: check.error }

  // Validate
  if (!data.email.trim()) return { error: "Vui lòng nhập email" }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return { error: "Email không hợp lệ" }
  }
  if (!data.password || data.password.length < 6) {
    return { error: "Mật khẩu phải từ 6 ký tự" }
  }
  if (!data.name.trim()) return { error: "Vui lòng nhập họ tên" }
  if (data.branchIds.length === 0) {
    return { error: "Chọn ít nhất 1 chi nhánh" }
  }

  // ADMIN không được tạo OWNER (chống leo thang quyền)
  if (check.currentRole === "ADMIN" && data.role === "OWNER") {
    return { error: "Quản trị tổng không được tạo tài khoản Chủ shop" }
  }

  // Check email trùng
  const existing = await db.user.findUnique({
    where: { email: data.email.toLowerCase() },
  })
  if (existing) return { error: `Email ${data.email} đã tồn tại` }

  try {
    const hash = await bcrypt.hash(data.password, 10)
    const user = await db.user.create({
      data: {
        email: data.email.trim().toLowerCase(),
        name: data.name.trim(),
        passwordHash: hash,
        role: data.role as any,
        active: true,
        branches: {
          create: data.branchIds.map((bId) => ({ branchId: bId })),
        },
      },
    })

    await logAction({
      action: "CREATE_USER",
      targetType: "User",
      targetId: user.id,
      detail: `Tạo nhân viên "${user.name}" (${user.email}) · Vai: ${ROLE_LABEL[data.role] || data.role} · ${data.branchIds.length} chi nhánh`,
    })

    revalidatePath("/settings/users")
    return { success: true, userId: user.id }
  } catch (e: any) {
    return { error: e.message }
  }
}

/**
 * Cập nhật nhân viên (vai trò, chi nhánh, tên, mật khẩu)
 */
export async function updateUser(
  userId: string,
  data: {
    name?: string
    role?: string
    branchIds?: string[]
    newPassword?: string
  }
) {
  const check = await requireAdmin()
  if (check.error) return { error: check.error }

  const target = await db.user.findUnique({ where: { id: userId } })
  if (!target) return { error: "Không tìm thấy nhân viên" }

  // ADMIN không được sửa OWNER, và không được nâng ai lên OWNER
  if (check.currentRole === "ADMIN") {
    if (target.role === "OWNER") {
      return { error: "Quản trị tổng không được sửa tài khoản Chủ shop" }
    }
    if (data.role === "OWNER") {
      return { error: "Quản trị tổng không được cấp quyền Chủ shop" }
    }
  }

  try {
    const changes: string[] = []

    // Đổi tên
    if (data.name && data.name !== target.name) {
      changes.push(`tên: "${target.name}" → "${data.name}"`)
    }
    // Đổi vai
    if (data.role && data.role !== target.role) {
      changes.push(
        `vai: ${ROLE_LABEL[target.role] || target.role} → ${ROLE_LABEL[data.role] || data.role}`
      )
    }
    // Đổi mật khẩu
    if (data.newPassword) {
      if (data.newPassword.length < 6) {
        return { error: "Mật khẩu mới phải từ 6 ký tự" }
      }
      changes.push("đặt lại mật khẩu")
    }

    const updateData: any = {}
    if (data.name) updateData.name = data.name.trim()
    if (data.role) updateData.role = data.role as any
    if (data.newPassword) {
      updateData.passwordHash = await bcrypt.hash(data.newPassword, 10)
    }

    await db.user.update({ where: { id: userId }, data: updateData })

    // Cập nhật chi nhánh (xoá hết rồi gán lại)
    if (data.branchIds && data.branchIds.length > 0) {
      await db.userBranch.deleteMany({ where: { userId } })
      await db.userBranch.createMany({
        data: data.branchIds.map((bId) => ({ userId, branchId: bId })),
      })
      changes.push(`chi nhánh: ${data.branchIds.length} CN`)
    }

    await logAction({
      action: "UPDATE_USER",
      targetType: "User",
      targetId: userId,
      detail: `Sửa nhân viên "${target.name}": ${changes.join(" · ") || "không đổi gì"}`,
    })

    revalidatePath("/settings/users")
    return { success: true }
  } catch (e: any) {
    return { error: e.message }
  }
}

/**
 * Khóa / mở khóa tài khoản (KHÔNG xoá — giữ lịch sử giao dịch)
 */
export async function toggleUserActive(userId: string) {
  const check = await requireAdmin()
  if (check.error) return { error: check.error }

  const target = await db.user.findUnique({ where: { id: userId } })
  if (!target) return { error: "Không tìm thấy nhân viên" }

  // Không tự khóa chính mình
  if (userId === check.currentId) {
    return { error: "Không thể khóa tài khoản của chính bạn" }
  }
  // ADMIN không khóa được OWNER
  if (check.currentRole === "ADMIN" && target.role === "OWNER") {
    return { error: "Quản trị tổng không được khóa tài khoản Chủ shop" }
  }

  try {
    const newActive = !target.active
    await db.user.update({
      where: { id: userId },
      data: { active: newActive },
    })

    await logAction({
      action: "UPDATE_USER",
      targetType: "User",
      targetId: userId,
      detail: `${newActive ? "MỞ KHÓA" : "KHÓA"} tài khoản "${target.name}" (${target.email})`,
    })

    revalidatePath("/settings/users")
    return { success: true, active: newActive }
  } catch (e: any) {
    return { error: e.message }
  }
}