import { getAuditLogs } from "@/actions/audit"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import {
  ScrollText,
  ShoppingCart,
  DollarSign,
  Package,
  UserCog,
  Trash2,
  Pencil,
} from "lucide-react"

export const dynamic = "force-dynamic"

/**
 * Trang nhật ký hoạt động (Audit Log)
 * - Xem ai làm gì, lúc nào
 * - Nổi bật thao tác nhạy cảm: sửa giá, xoá
 */

// Nhãn + màu + icon cho từng loại hành động
const ACTION_META: Record <
  string,
  { label: string; icon: any; color: string }
> = {
  CREATE_ORDER: {
    label: "Bán hàng",
    icon: ShoppingCart,
    color: "text-green-700 bg-green-100",
  },
  EDIT_PRICE: {
    label: "Sửa giá",
    icon: DollarSign,
    color: "text-amber-700 bg-amber-100",
  },
  CREATE_PRODUCT: {
    label: "Thêm hàng",
    icon: Package,
    color: "text-blue-700 bg-blue-100",
  },
  CREATE_USER: {
    label: "Thêm nhân viên",
    icon: UserCog,
    color: "text-purple-700 bg-purple-100",
  },
  UPDATE_USER: {
    label: "Sửa nhân viên",
    icon: Pencil,
    color: "text-purple-700 bg-purple-100",
  },
  DELETE: {
    label: "Xoá",
    icon: Trash2,
    color: "text-red-700 bg-red-100",
  },
}

const ROLE_LABEL: Record<string, string> = {
  OWNER: "Chủ shop",
  ADMIN: "Quản trị tổng",
  MANAGER: "Quản lý CN",
  SALES: "NV bán hàng",
  CSKH: "CSKH",
  ACCOUNTING: "Kế toán",
  WAREHOUSE: "NV kho",
  SYSTEM: "Hệ thống",
}

export default async function AuditLogPage() {
  const logs = await getAuditLogs({ limit: 200 })

  // Đếm số lần sửa giá — cảnh báo nếu nhiều
  const priceEdits = logs.filter((l) => l.action === "EDIT_PRICE").length

  return (
    <div className="p-6">
      {/* Header */}
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
          <ScrollText className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Nhật ký hoạt động</h1>
          <p className="text-sm text-muted-foreground">
            Truy vết ai làm gì · 200 hoạt động gần nhất
          </p>
        </div>
      </div>

      {/* KPI */}
      <div className="mb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-4">
          <p className="text-xs uppercase text-muted-foreground">
            Tổng hoạt động
          </p>
          <p className="mt-1 text-2xl font-bold tabular">{logs.length}</p>
        </Card>
        <Card
          className={cn(
            "p-4",
            priceEdits > 0 && "border-amber-300 bg-amber-50"
          )}
        >
          <p className="text-xs uppercase text-muted-foreground">
            Số lần sửa giá bán
          </p>
          <p
            className={cn(
              "mt-1 text-2xl font-bold tabular",
              priceEdits > 0 ? "text-amber-700" : ""
            )}
          >
            {priceEdits}
          </p>
        </Card>
      </div>

      {/* Bảng nhật ký */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Thời gian</th>
                <th className="px-4 py-3 font-medium">Người thực hiện</th>
                <th className="px-4 py-3 font-medium">Hành động</th>
                <th className="px-4 py-3 font-medium">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    <ScrollText className="mx-auto mb-2 h-8 w-8 opacity-40" />
                    <p>Chưa có hoạt động nào được ghi nhận.</p>
                    <p className="mt-1 text-xs">
                      Nhật ký sẽ tự động ghi khi có người bán hàng, sửa giá,
                      thêm nhân viên...
                    </p>
                  </td>
                </tr>
              ) : (
                logs.map((log, i) => {
                  const meta = ACTION_META[log.action] || {
                    label: log.action,
                    icon: ScrollText,
                    color: "text-gray-700 bg-gray-100",
                  }
                  const Icon = meta.icon
                  const isSensitive = log.action === "EDIT_PRICE"

                  return (
                    <tr
                      key={log.id}
                      className={cn(
                        "border-t transition-colors hover:bg-secondary/30",
                        isSensitive
                          ? "bg-amber-50/50"
                          : i % 2 === 0
                          ? "bg-background"
                          : "bg-secondary/10"
                      )}
                    >
                      <td className="px-4 py-3 text-xs text-muted-foreground tabular whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString("vi-VN", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium">{log.userName}</p>
                        <p className="text-xs text-muted-foreground">
                          {ROLE_LABEL[log.userRole] || log.userRole}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
                            meta.color
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {log.detail || "—"}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <p className="mt-4 text-xs text-muted-foreground">
        💡 Dòng nền vàng = thao tác sửa giá bán. Theo dõi để phát hiện bán phá
        giá bất thường.
      </p>
    </div>
  )
}