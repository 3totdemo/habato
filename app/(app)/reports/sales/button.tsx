"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Download } from "lucide-react"
import { getSalesDetail } from "@/actions/reports"
import { SHOP } from "@/lib/shop-config"

type Props = {
  fromISO: string
  toISO: string
  label: string
}

export function ExportButton({ fromISO, toISO, label }: Props) {
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState("")

  function handleExport() {
    setMessage("")
    startTransition(async () => {
      const rows = await getSalesDetail(new Date(fromISO), new Date(toISO))

      if (rows.length === 0) {
        setMessage("Không có dữ liệu để xuất")
        return
      }

      // Headers CSV tiếng Việt
      const headers = [
        "Mã HĐ",
        "Ngày giờ",
        "Chi nhánh",
        "Nhân viên",
        "Khách",
        "SĐT",
        "SKU",
        "Model",
        "IMEI",
        "SL",
        "Giá bán",
        "Giá vốn",
        "Lãi gộp",
      ]

      // Chuyển sang CSV, escape dấu phẩy trong tên
      const escape = (v: any) => {
        const s = String(v ?? "")
        return s.includes(",") || s.includes('"') || s.includes("\n")
          ? `"${s.replace(/"/g, '""')}"`
          : s
      }

      const csvRows = rows.map((r) =>
        [
          r.orderCode,
          new Date(r.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
          r.branchName,
          r.staffName,
          r.customerName,
          r.customerPhone,
          r.productSku,
          r.productName,
          r.imei,
          r.qty,
          r.price,
          r.costPrice,
          r.profit,
        ]
          .map(escape)
          .join(",")
      )

      const csv = [headers.join(","), ...csvRows].join("\n")

      // BOM UTF-8 để Excel đọc tiếng Việt đúng
      const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;",
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${SHOP.filePrefix}-baocao-${label.replace(/\s/g, "-")}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

      setMessage(`✓ Đã xuất ${rows.length} dòng`)
    })
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        onClick={handleExport}
        variant="outline"
        size="sm"
        disabled={pending}
      >
        <Download className="mr-1 h-3 w-3" />
        {pending ? "Đang xuất..." : "Xuất CSV"}
      </Button>
      {message && (
        <span
          className={`text-xs ${
            message.startsWith("✓") ? "text-green-700" : "text-destructive"
          }`}
        >
          {message}
        </span>
      )}
    </div>
  )
}