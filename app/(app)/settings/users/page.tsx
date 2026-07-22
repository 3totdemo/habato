import Link from "next/link"
import { getUsersList } from "@/actions/user"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { UserToggleButton } from "./user-toggle-button"
import {
  UsersRound,
  UserPlus,
  Store,
  Mail,
  ShieldCheck,
  Ban,
} from "lucide-react"

export const dynamic = "force-dynamic"

// Màu badge theo vai trò
const ROLE_COLOR: any = {
  OWNER: "bg-red-100 text-red-700",
  ADMIN: "bg-purple-100 text-purple-700",
  MANAGER: "bg-blue-100 text-blue-700",
  SALES: "bg-green-100 text-green-700",
  CSKH: "bg-pink-100 text-pink-700",
  ACCOUNTING: "bg-amber-100 text-amber-700",
  WAREHOUSE: "bg-cyan-100 text-cyan-700",
}

export default async function UsersPage() {
  const users = await getUsersList()

  const activeCount = users.filter((u) => u.active).length
  const lockedCount = users.length - activeCount

  return (
    <div className="p-4 md:p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <UsersRound className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">Quản lý nhân viên</h1>
          <p className="text-sm text-muted-foreground">
            Thêm, sửa vai trò, gán chi nhánh, khóa tài khoản
          </p>
        </div>
        <Button asChild>
          <Link href="/settings/users/new">
            <UserPlus className="mr-1 h-4 w-4" /> Thêm nhân viên
          </Link>
        </Button>
      </div>

      {/* KPI */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">
            Tổng nhân viên
          </p>
          <p className="mt-1 text-2xl font-bold tabular">{users.length}</p>
        </Card>
        <Card className="p-4 border-green-200 bg-green-50">
          <p className="text-xs uppercase text-muted-foreground">
            Đang hoạt động
          </p>
          <p className="mt-1 text-2xl font-bold tabular text-green-700">
            {activeCount}
          </p>
        </Card>
        <Card
          className={cn(
            "p-4",
            lockedCount > 0 && "border-red-200 bg-red-50"
          )}
        >
          <p className="text-xs uppercase text-muted-foreground">Đã khóa</p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              lockedCount > 0 && "text-red-700"
            )}
          >
            {lockedCount}
          </p>
        </Card>
      </div>

      {/* Bảng nhân viên */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Nhân viên</th>
                <th className="px-4 py-3 font-medium">Vai trò</th>
                <th className="px-4 py-3 font-medium">Chi nhánh</th>
                <th className="px-4 py-3 font-medium text-center">
                  Trạng thái
                </th>
                <th className="px-4 py-3 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u, i) => (
                <tr
                  key={u.id}
                  className={cn(
                    "border-t transition-colors hover:bg-secondary/30",
                    !u.active && "opacity-60 bg-red-50/40",
                    u.active && i % 2 === 0 ? "bg-background" : ""
                  )}
                >
                  <td className="px-4 py-3">
                    <p className="font-medium">{u.name}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Mail className="h-3 w-3" /> {u.email}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                        ROLE_COLOR[u.role] || "bg-gray-100 text-gray-700"
                      )}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {u.roleLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {u.branches.length === 0 ? (
                        <span className="text-xs text-muted-foreground">
                          Chưa gán
                        </span>
                      ) : (
                        u.branches.map((b) => (
                          <span
                            key={b.id}
                            className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-xs"
                          >
                            <Store className="h-3 w-3" />
                            {b.name}
                          </span>
                        ))
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {u.active ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                        Hoạt động
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                        <Ban className="h-3 w-3" /> Đã khóa
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/settings/users/${u.id}`}>Sửa</Link>
                      </Button>
                      <UserToggleButton
                        userId={u.id}
                        userName={u.name}
                        active={u.active}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="mt-4 text-xs text-muted-foreground">
        💡 Nhân viên nghỉ việc → <b>Khóa</b> tài khoản (không xóa) để giữ lịch
        sử đơn hàng và nhật ký.
      </p>
    </div>
  )
}