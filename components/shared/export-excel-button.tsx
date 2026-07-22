"use client"

import { useState } from "react"
import { useSession } from "next-auth/react"
import { FileSpreadsheet, Loader2 } from "lucide-react"
import { SHOP } from "@/lib/shop-config"

/**
 * NÚT XUẤT EXCEL — chỉ hiện với OWNER
 *
 * Cách dùng:
 *   <ExportExcelButton type="customers" />   → trang Khách hàng
 *   <ExportExcelButton type="orders" />      → trang Đơn hàng
 *   <ExportExcelButton type="inventory" />   → trang Kho
 *
 * 🔒 Nút tự ẩn nếu không phải OWNER — nhưng ĐÓ CHỈ LÀ LỚP GIAO DIỆN.
 *    Quyền thật được chặn ở server (app/api/export/[type]/route.ts).
 *    Ẩn nút không phải là khoá cửa — người biết đường dẫn vẫn gõ thẳng được,
 *    và server sẽ trả 403.
 */

const LABEL: Record<string, string> = {
  customers: "khách hàng",
  orders: "đơn hàng",
  inventory: "kho / IMEI",
}

export function ExportExcelButton({
  type,
  className,
}: {
  type: "customers" | "orders" | "inventory"
  className?: string
}) {
  const { data: session } = useSession()
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState("")

  // Không phải chủ shop → không thấy nút
  if ((session?.user as any)?.role !== "OWNER") return null

  async function handleExport() {
    setErr("")
    setLoading(true)
    try {
      const res = await fetch(`/api/export/${type}`)

      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setErr(j.error || "Không xuất được file")
        return
      }

      // Tải file về máy
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url

      // Lấy tên file server đặt; không có thì tự đặt
      const cd = res.headers.get("Content-Disposition") || ""
      const m = cd.match(/filename="(.+?)"/)
      a.download =
        m?.[1] || `${SHOP.filePrefix}_${type}_${new Date().toISOString().slice(0, 10)}.xlsx`

      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setErr("Lỗi kết nối. Thử lại.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={handleExport}
        disabled={loading}
        title={`Tải danh sách ${LABEL[type]} về máy dưới dạng Excel`}
        className="inline-flex h-10 items-center gap-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FileSpreadsheet className="h-4 w-4" />
        )}
        {loading ? "Đang tạo file…" : "Xuất Excel"}
      </button>

      {err && <p className="mt-1 text-xs font-medium text-red-600">{err}</p>}
    </div>
  )
}
