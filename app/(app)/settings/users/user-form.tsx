"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { createUser, updateUser } from "@/actions/user"
import {
  User,
  Mail,
  Lock,
  ShieldCheck,
  Store,
  Info,
} from "lucide-react"

// 7 vai trò + mô tả ngắn để người dùng dễ chọn
const ROLES = [
  { value: "OWNER", label: "Chủ shop", desc: "Toàn quyền tuyệt đối" },
  { value: "ADMIN", label: "Quản trị tổng", desc: "Như chủ shop, nhưng KHÔNG xem báo cáo lợi nhuận" },
  { value: "MANAGER", label: "Quản lý chi nhánh", desc: "Toàn quyền trong chi nhánh mình quản" },
  { value: "SALES", label: "Nhân viên bán hàng", desc: "Bán hàng, khách, bảo hành · KHÔNG thấy giá vốn" },
  { value: "CSKH", label: "Chăm sóc khách hàng", desc: "Khách + bảo hành · KHÔNG bán hàng" },
  { value: "ACCOUNTING", label: "Kế toán", desc: "Báo cáo, tài chính · KHÔNG sửa đơn" },
  { value: "WAREHOUSE", label: "Nhân viên kho", desc: "Nhập/xuất kho · KHÔNG thấy giá vốn" },
]

type Props = {
  branches: { id: string; name: string }[]
  currentUserRole: string
  // Nếu có = chế độ SỬA, không có = chế độ THÊM
  editUser?: {
    id: string
    name: string
    email: string
    role: string
    branchIds: string[]
  }
}

export function UserForm({ branches, currentUserRole, editUser }: Props) {
  const router = useRouter()
  const isEdit = !!editUser

  const [name, setName] = useState(editUser?.name || "")
  const [email, setEmail] = useState(editUser?.email || "")
  const [password, setPassword] = useState("")
  const [role, setRole] = useState(editUser?.role || "SALES")
  const [branchIds, setBranchIds] = useState<string[]>(
    editUser?.branchIds || (branches[0] ? [branches[0].id] : [])
  )

  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [pending, startTransition] = useTransition()

  // ADMIN không được tạo/sửa thành OWNER
  const availableRoles =
    currentUserRole === "ADMIN"
      ? ROLES.filter((r) => r.value !== "OWNER")
      : ROLES

  const selectedRoleDesc = ROLES.find((r) => r.value === role)?.desc

  function toggleBranch(bId: string) {
    setBranchIds((prev) =>
      prev.includes(bId) ? prev.filter((x) => x !== bId) : [...prev, bId]
    )
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setSuccess("")

    if (!name.trim()) return setError("Vui lòng nhập họ tên")
    if (!isEdit && !email.trim()) return setError("Vui lòng nhập email")
    if (!isEdit && password.length < 6)
      return setError("Mật khẩu phải từ 6 ký tự")
    if (branchIds.length === 0)
      return setError("Chọn ít nhất 1 chi nhánh")

    startTransition(async () => {
      const result = isEdit
        ? await updateUser(editUser!.id, {
            name,
            role,
            branchIds,
            newPassword: password || undefined,
          })
        : await createUser({ email, password, name, role, branchIds })

      if (result.error) {
        setError(result.error)
      } else {
        setSuccess(
          isEdit
            ? `✓ Đã cập nhật "${name}"`
            : `✓ Đã tạo nhân viên "${name}"`
        )
        setTimeout(() => router.push("/settings/users"), 1200)
      }
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Thông tin cơ bản */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <User className="h-4 w-4" /> Thông tin nhân viên
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="text-sm font-medium">
              Họ và tên <span className="text-destructive">*</span>
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nguyễn Văn B"
              autoFocus
            />
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Mail className="h-3 w-3" /> Email đăng nhập{" "}
              {!isEdit && <span className="text-destructive">*</span>}
            </label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nhanvien@3totmobile.vn"
              disabled={isEdit}
            />
            {isEdit && (
              <p className="mt-1 text-xs text-muted-foreground">
                Email không đổi được
              </p>
            )}
          </div>

          <div>
            <label className="text-sm font-medium flex items-center gap-1">
              <Lock className="h-3 w-3" />{" "}
              {isEdit ? "Đặt lại mật khẩu" : "Mật khẩu"}{" "}
              {!isEdit && <span className="text-destructive">*</span>}
            </label>
            <Input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEdit ? "Để trống nếu không đổi" : "Ít nhất 6 ký tự"}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {isEdit
                ? "Chỉ điền khi muốn đổi mật khẩu"
                : "Nhân viên dùng để đăng nhập"}
            </p>
          </div>
        </div>
      </div>

      {/* Vai trò */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <ShieldCheck className="h-4 w-4" /> Vai trò
        </p>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
        >
          {availableRoles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        {selectedRoleDesc && (
          <div className="mt-2 rounded-md bg-secondary/40 p-3 flex items-start gap-2 text-sm">
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-muted-foreground" />
            <p className="text-muted-foreground">{selectedRoleDesc}</p>
          </div>
        )}
      </div>

      {/* Chi nhánh */}
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase text-muted-foreground">
          <Store className="h-4 w-4" /> Chi nhánh được làm việc
        </p>
        <div className="grid grid-cols-2 gap-3">
          {branches.map((b) => {
            const checked = branchIds.includes(b.id)
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => toggleBranch(b.id)}
                className={`rounded-md border-2 p-3 text-left text-sm transition ${
                  checked
                    ? "border-primary bg-primary/5 font-semibold"
                    : "border-input hover:border-primary/50"
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`grid h-4 w-4 place-items-center rounded border ${
                      checked
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-input"
                    }`}
                  >
                    {checked && "✓"}
                  </span>
                  {b.name}
                </div>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Có thể chọn nhiều chi nhánh
        </p>
      </div>

      {/* Error + Success */}
      {error && (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm font-semibold text-green-700">
          {success}
        </div>
      )}

      {/* Buttons */}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/settings/users")}
        >
          Huỷ
        </Button>
        <Button type="submit" size="lg" disabled={pending} className="flex-1">
          {pending
            ? "Đang lưu..."
            : isEdit
            ? "Lưu thay đổi"
            : "Tạo nhân viên"}
        </Button>
      </div>
    </form>
  )
}