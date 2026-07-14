"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { cancelOrder } from "@/actions/order"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Ban, AlertTriangle, X } from "lucide-react"

/**
 * Nút HUỶ HOÁ ĐƠN — chỉ hiện với OWNER / ADMIN
 * Có modal xác nhận 2 lớp: bắt ghi lý do + cảnh báo rõ hậu quả
 */
export function CancelOrderButton({
  orderId,
  orderCode,
  total,
}: {
  orderId: string
  orderCode: string
  total: number
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  const handleCancel = () => {
    setError("")

    if (!reason.trim()) {
      setError("Phải ghi lý do huỷ hoá đơn")
      return
    }
    if (reason.trim().length < 5) {
      setError("Lý do quá ngắn — hãy ghi rõ để truy vết sau này")
      return
    }

    startTransition(async () => {
      const res: any = await cancelOrder({ orderId, reason: reason.trim() })
      if (res.error) {
        setError(res.error)
        return
      }
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="border-red-300 text-red-600 hover:bg-red-50 hover:text-red-700"
      >
        <Ban className="mr-1 h-4 w-4" /> Huỷ hoá đơn
      </Button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div className="flex items-center gap-2 text-red-600">
                <AlertTriangle className="h-5 w-5" />
                <h2 className="text-lg font-bold">Huỷ hoá đơn</h2>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="space-y-4 px-5 py-4">
              <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <p className="font-semibold">
                  Bạn sắp huỷ hoá đơn{" "}
                  <span className="font-mono">{orderCode}</span> —{" "}
                  {total.toLocaleString("vi-VN")}đ
                </p>
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
                  <li>Máy / phụ kiện sẽ được trả lại kho</li>
                  <li>Doanh thu của đơn này về 0 trong mọi báo cáo</li>
                  <li>Hoá đơn KHÔNG bị xoá — vẫn lưu để truy vết</li>
                  <li>Hành động này KHÔNG thể hoàn tác</li>
                </ul>
              </div>

              <div className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">
                <b>Dùng đúng lúc:</b> chỉ huỷ khi hoá đơn <b>xuất sai / xuất nhầm</b>.
                Nếu khách thật sự trả máy, hãy dùng chức năng <b>Trả hàng</b> để
                giữ đúng lịch sử giao dịch.
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-gray-600">
                  Lý do huỷ (bắt buộc)
                </label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="VD: Nhân viên quét nhầm IMEI, xuất trùng đơn…"
                  className="mt-1"
                  autoFocus
                />
                <p className="mt-1 text-xs text-gray-500">
                  Lý do sẽ được ghi vào Nhật ký hoạt động cùng tên người huỷ.
                </p>
              </div>

              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <Button
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Không huỷ nữa
              </Button>
              <Button
                onClick={handleCancel}
                disabled={pending}
                className="bg-red-600 text-white hover:bg-red-700"
              >
                {pending ? "Đang huỷ…" : "Xác nhận HUỶ hoá đơn"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}